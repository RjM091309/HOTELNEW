// Cancelled rooms of a group, and bringing a cancelled booking back.
//   - a cancelled room of a group that still has other rooms is not charged (only its cancellation fee, if any);
//   - the main booking of a one-bill group keeps ROOM_CHARGE in step with the rooms it carries;
//   - reopening undoes everything the cancellation wrote.
const { queryDatabasePromise, pool } = require('../config/database');
const { MAIN_OF, MAIN_FIRST } = require('../helpers/groupMain');

// SQL condition: the room of booking `alias` counts in its group's money. (When every room of a group is cancelled
// they all still count, so a fully cancelled group keeps showing what it was.)
const countedRoom = (alias) => `(COALESCE(${alias}.IS_CANCELLED, 0) = 0 OR NOT EXISTS (SELECT 1 FROM booking bl
    WHERE bl.GROUP_BOOKING_ID = ${alias}.GROUP_BOOKING_ID AND bl.ACTIVE = 1 AND COALESCE(bl.IS_CANCELLED, 0) = 0))`;

// One-bill group: main ROOM_CHARGE x main nights = the room money of the rooms the main booking carries (itself and the
// rooms saved with ROOM_CHARGE 0). Calendar, lists and payment screens read that column.
// connection (optional): run inside the caller's transaction (check-out changes the nights first, then this follows them).
async function syncMasterRoomCharge(bookingId, connection = null) {
  const [info] = await queryDatabasePromise(
    `SELECT b.GROUP_BOOKING_ID AS g, gb.BILLING_TYPE AS bt FROM booking b JOIN group_booking gb ON gb.IDNo = b.GROUP_BOOKING_ID WHERE b.IDNo = ?`, [bookingId], connection);
  if (!info || Number(info.bt) !== 1) return false;
  const rooms = await queryDatabasePromise(
    `SELECT b.IDNo AS id, bill.IDNo AS billId, bill.ROOM_CHARGE AS charge, bill.ROOM_PRICE AS price, bill.QTY AS qty, ${countedRoom('b')} AS counted,
            COALESCE(b.IS_CANCELLED, 0) AS cancelled
       FROM booking b JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
      WHERE b.GROUP_BOOKING_ID = ? AND b.ACTIVE = 1 ORDER BY ${MAIN_FIRST('b')}`, [info.g], connection);   // the main room first
  if (!rooms.length || rooms.every((r) => Number(r.cancelled) === 1)) return false;   // a fully cancelled group keeps its figures
  const main = rooms[0];
  const carried = rooms.filter((r) => r === main || Number(r.charge) === 0);
  const total = carried.filter((r) => Number(r.counted) === 1).reduce((sum, r) => sum + (Number(r.price) || 0) * (Number(r.qty) || 1), 0);
  // a group without per-room prices (saved by an old version) is left as it is
  if (!carried.every((r) => Number(r.price) > 0)) return false;
  const charge = Math.round((total / (Number(main.qty) || 1)) * 100) / 100;
  await queryDatabasePromise('UPDATE billing SET ROOM_CHARGE = ? WHERE IDNo = ?', [charge, main.billId], connection);
  return true;
}

// Undo a cancellation on one booking (the caller sets the booking status).
async function restoreCancelledBooking(bookingId) {
  const connection = await new Promise((resolve, reject) => pool.getConnection((err, c) => (err ? reject(err) : resolve(c))));
  const run = (sql, params) => new Promise((resolve, reject) => connection.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));
  try {
    await new Promise((resolve, reject) => connection.beginTransaction((err) => (err ? reject(err) : resolve())));
    await run('UPDATE booking SET IS_CANCELLED = 0, CANCELLED_AT = NULL, PENALTY_NIGHTS = 0, EDITED_DT = NOW() WHERE IDNo = ?', [bookingId]);
    // the money the cancellation paid back, and its figures on the bill
    // (a refund on the main booking that is marked for another room belongs to that room, not to this one)
    await run("DELETE FROM payments WHERE (ROOM_BOOKING_ID = ? OR (BOOKING_ID = ? AND ROOM_BOOKING_ID IS NULL)) AND PAYMENT_TYPE = 'refund' AND AMOUNT_PAID < 0 AND REMARKS LIKE 'Cancellation refund%'", [bookingId, bookingId]);
    await run("UPDATE billing SET CANCELLATION_PENALTY = 0, REFUNDABLE_AMOUNT = 0, PAYMENT_STATUS = IF(PAYMENT_STATUS = 'cancelled', 'unpaid', PAYMENT_STATUS) WHERE BOOKING_ID = ?", [bookingId]);
    // services and extended nights were marked cancelled: paid again where a payment of that line covers it
    // (a line with no price: late check-out and an unpriced extra bed are settled, as when they were added)
    await run(
      `UPDATE booking_service bs SET bs.STATUS = CASE
          WHEN bs.TOTAL_COST <= 0 THEN IF(bs.SERVICE_ID = 72 OR COALESCE(bs.CUSTOM_NAME, '') LIKE 'Extra Bed%', 'paid', 'unpaid')
          WHEN (SELECT COALESCE(SUM(p.AMOUNT_PAID), 0) FROM payments p WHERE p.BOOKING_SERVICE_ID = bs.IDNo AND p.PAYMENT_TYPE = 'service') >= bs.TOTAL_COST - 0.5 THEN 'paid'
          ELSE 'unpaid' END
        WHERE bs.BOOKING_ID = ? AND bs.ACTIVE = 1 AND bs.STATUS = 'cancelled'`, [bookingId]);
    await run(
      `UPDATE booking_extension be SET be.PAYMENT_STATUS = IF(
          (SELECT COALESCE(SUM(p.AMOUNT_PAID), 0) FROM payments p WHERE p.BOOKING_EXTENSION_ID = be.IDNo AND p.PAYMENT_TYPE = 'extended') >= be.COST * be.QTY - 0.5
          AND be.COST > 0, 'paid', 'unpaid')
        WHERE be.BOOKING_ID = ? AND be.ACTIVE = 1 AND COALESCE(be.PAYMENT_STATUS, '') NOT IN ('paid', 'unpaid', 'partial')`, [bookingId]);
    await new Promise((resolve, reject) => connection.commit((err) => (err ? reject(err) : resolve())));
  } catch (error) {
    await new Promise((resolve) => connection.rollback(() => resolve()));
    throw error;
  } finally {
    connection.release();
  }
  await syncMasterRoomCharge(bookingId);
  await refreshPaymentStatus(bookingId);
}

async function refreshPaymentStatus(bookingId) {
  const BookingModel = require('../models/bookingModel');   // loaded here: the model also uses this file
  let paid; let balance; let mainId = null;
  const group = await BookingModel.getMasterGroupSummary(bookingId);
  if (group.isMaster) {
    ({ paid, balance } = group);
    mainId = group.mainBookingId;
  } else {
    const bill = await BookingModel.getBilling(bookingId);
    if (!bill) return;
    const rows = await queryDatabasePromise('SELECT AMOUNT_PAID, PAYMENT_TYPE, PAYMENT_METHOD, SETTLED_DATE FROM payments WHERE BOOKING_ID = ?', [bookingId]);
    paid = rows.reduce((sum, p) => {
      if (['reservation_fee', 'discount', 'security_deposit', 'security_deposit_refund'].includes(p.PAYMENT_TYPE)) return sum;
      if (['credit', 'marker'].includes(String(p.PAYMENT_METHOD || '').toLowerCase()) && !p.SETTLED_DATE) return sum;
      return sum + (parseFloat(p.AMOUNT_PAID) || 0);
    }, 0);
    balance = (Number(bill.subTotal) || 0) - (bill.reservationFee || 0) - (bill.discountAmount || 0) - paid;
  }
  const status = paid > 0.009 ? (balance < 1 ? 'paid' : 'partial_paid') : 'unpaid';
  await queryDatabasePromise('UPDATE billing SET PAYMENT_STATUS = ? WHERE BOOKING_ID = ? AND ACTIVE = 1', [status, bookingId]);
  // the group's main bill is no longer fully paid once the room is back on it
  if (mainId && balance >= 1) {
    await queryDatabasePromise("UPDATE billing SET PAYMENT_STATUS = 'partial_paid' WHERE BOOKING_ID = ? AND ACTIVE = 1 AND PAYMENT_STATUS = 'paid'", [mainId]);
  }
}

module.exports = { countedRoom, syncMasterRoomCharge, restoreCancelledBooking, refreshPaymentStatus };
