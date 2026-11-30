// "Reduce stay": a pending or checked-in booking leaves earlier than booked.
// The staff chooses what happens to the money:
//   'refund' - the removed nights come off the charges; what was paid above the new total is returned
//   'keep'   - the dates are shortened but the guest still pays the same: the removed amount stays as its own bill line
const { pool, queryDatabasePromise } = require('../config/database');
const BookingModel = require('./bookingModel');
const { syncPerNightServices } = require('../utils/perNightServices');
const { bookedNightRates, dateOf, addDays } = require('../utils/bookedNightRates');
const { syncMasterRoomCharge } = require('../utils/cancelledRooms');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const money = (v) => parseFloat(v) || 0;

// A message for the staff, not a server fault.
function refuse(message) {
  const error = new Error(message);
  error.refused = true;
  return error;
}

// Money received on one booking (the same rule as the group bill: no discount / deposit rows, no unsettled credit).
async function paidOn(bookingId) {
  const rows = await queryDatabasePromise(
    'SELECT AMOUNT_PAID, PAYMENT_TYPE, PAYMENT_METHOD, SETTLED_DATE FROM payments WHERE BOOKING_ID = ?', [bookingId]);
  return rows.reduce((sum, p) => {
    if (['reservation_fee', 'discount', 'security_deposit', 'security_deposit_refund'].includes(p.PAYMENT_TYPE)) return sum;
    if (['credit', 'marker'].includes(String(p.PAYMENT_METHOD || '').toLowerCase()) && !p.SETTLED_DATE) return sum;
    return sum + money(p.AMOUNT_PAID);
  }, 0);
}

class ReduceStayModel {
  // Everything the change would do, without changing anything. newCheckOut = 'YYYY-MM-DD' (optional: one night less).
  static async plan(bookingId, newCheckOut, propertyId) {
    const [b] = await queryDatabasePromise(
      `SELECT b.IDNo, b.BOOKING_STATUS, b.IS_CANCELLED, b.GROUP_BOOKING_ID, r.ROOM_NUMBER, c.NAME AS GUEST,
              DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d') AS CHECK_IN, DATE_FORMAT(b.CHECK_OUT_DATE, '%Y-%m-%d') AS CHECK_OUT,
              DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS TODAY, DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS NIGHTS,
              DATE_FORMAT(DATE_ADD(DATE(b.CHECK_IN_DATE), INTERVAL 1 DAY), '%Y-%m-%d') AS FIRST_CHECK_OUT,
              DATE_FORMAT(DATE_SUB(DATE(b.CHECK_OUT_DATE), INTERVAL 1 DAY), '%Y-%m-%d') AS LAST_CHECK_OUT
         FROM booking b
         LEFT JOIN room r ON r.IDNo = b.ROOM_ID
         LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
        WHERE b.IDNo = ? AND b.ACTIVE = 1 ${propertyId ? 'AND b.PROPERTY_ID = ?' : ''}`,
      propertyId ? [bookingId, propertyId] : [bookingId]);
    if (!b) throw refuse('Booking not found.');
    const status = String(b.BOOKING_STATUS || '').toLowerCase();
    if (Number(b.IS_CANCELLED) === 1 || !['pending', 'check-in'].includes(status)) {
      throw refuse('Only a pending or checked-in booking can be shortened.');
    }

    // a checked-in guest keeps the nights already passed: the earliest new check-out is today
    const min = status === 'check-in' && b.TODAY > b.FIRST_CHECK_OUT ? b.TODAY : b.FIRST_CHECK_OUT;
    const max = b.LAST_CHECK_OUT;
    if (!min || !max || min > max) {
      throw refuse(status === 'check-in'
        ? 'This stay cannot be shortened: there is no night left to remove.'
        : 'This is a one-night booking: it cannot be shortened (cancel it instead).');
    }
    const checkOut = newCheckOut ? String(newCheckOut).slice(0, 10) : max;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkOut) || checkOut < min || checkOut > max) {
      throw refuse(`Pick a check-out date from ${min} to ${max}.`);
    }
    const [{ NEW_NIGHTS: newNights }] = await queryDatabasePromise('SELECT DATEDIFF(?, ?) AS NEW_NIGHTS', [checkOut, b.CHECK_IN]);

    const [bill] = await queryDatabasePromise('SELECT * FROM billing WHERE BOOKING_ID = ? AND ACTIVE = 1 ORDER BY IDNo LIMIT 1', [bookingId]);
    if (!bill) throw refuse('This booking has no bill yet.');

    // one bill for the whole group: the money is on the main booking
    const master = b.GROUP_BOOKING_ID ? await BookingModel.getMasterGroupSummary(bookingId, propertyId) : { isMaster: false };
    const rate = money(master.isMaster ? bill.ROOM_PRICE : bill.ROOM_CHARGE);

    // the nights come off the latest extension first, then the booked nights
    const extensions = await queryDatabasePromise(
      'SELECT IDNo, QTY, COST FROM booking_extension WHERE BOOKING_ID = ? AND ACTIVE = 1 AND QTY > 0 ORDER BY EXTEND_DATE DESC, IDNo DESC', [bookingId]);   // latest first
    const qty = parseInt(bill.QTY, 10) || 1;
    const extNights = extensions.reduce((n, e) => n + Number(e.QTY), 0);
    let remove = Math.max(0, qty + extNights - newNights);
    let extensionAmount = 0;
    const extensionChanges = [];
    for (const e of extensions) {
      const take = Math.min(remove, Number(e.QTY));
      if (!take) continue;
      remove -= take;
      extensionAmount += take * money(e.COST);
      extensionChanges.push({ id: e.IDNo, qty: Number(e.QTY) - take });
    }
    const newExtNights = extNights - extensionChanges.reduce((n, c) => n + (Number(extensions.find((e) => e.IDNo === c.id).QTY) - c.qty), 0);
    const newQty = Math.max(1, qty - remove);

    // the removed booked nights at their own price (weekday / weekend / season); the saved price when Room Rates cannot tell
    const cut = qty - newQty;
    const prices = cut > 0
      ? await bookedNightRates({ bookingId, propertyId, checkIn: b.CHECK_IN, nights: qty, rate }).catch((error) => { console.error('Night rates not read:', error.message); return null; })
      : null;
    const nightDate = (index) => addDays(dateOf(b.CHECK_IN), index);
    const nightEntry = (index, amount, extended) => {
      const date = nightDate(index);
      return {
        date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
        weekend: [0, 5, 6].includes(date.getDay()),   // Friday to Sunday nights
        amount: round2(amount), extended
      };
    };
    const removedList = Array.from({ length: cut }, (_, i) => nightEntry(newQty + i, prices ? prices[newQty + i] : rate, false));
    const extensionPrices = [...extensions].reverse().flatMap((e) => Array(Number(e.QTY)).fill(money(e.COST)));   // oldest night first
    for (let i = newExtNights; i < extNights; i++) removedList.push(nightEntry(qty + i, extensionPrices[i], true));
    const cutSum = removedList.filter((night) => !night.extended).reduce((sum, night) => sum + night.amount, 0);
    // the bill keeps one price per night: what is left of the booked nights, shared over them
    const newRate = cut > 0 && prices ? round2((qty * rate - cutSum) / newQty) : rate;
    const billDrop = qty * rate - newQty * newRate;
    const roomAmount = Math.abs(billDrop - cutSum) < 0.5 ? cutSum : billDrop;

    // extra bed / extra breakfast follow the nights
    const perNight = await queryDatabasePromise(
      'SELECT QTY, TOTAL_COST, PER_NIGHT_PRICE, NIGHTS_OFFSET FROM booking_service WHERE BOOKING_ID = ? AND ACTIVE = 1 AND PER_NIGHT_PRICE IS NOT NULL', [bookingId]);
    const servicesAmount = perNight.reduce((sum, line) => {
      const nights = Math.max(1, newQty + newExtNights - (Number(line.NIGHTS_OFFSET) || 0));
      return sum + Math.max(0, money(line.TOTAL_COST) - Number(line.QTY) * money(line.PER_NIGHT_PRICE) * nights);
    }, 0);

    const charges = round2(roomAmount + extensionAmount + servicesAmount);
    // a senior / PWD discount was a share of the booked room nights
    const percent = money(bill.SENIOR_PWD_DISCOUNT_PERCENT);
    const discountDrop = percent > 0 ? round2(Math.min(money(bill.DISCOUNT_AMOUNT), roomAmount * percent / 100)) : 0;
    const netChange = round2(Math.max(0, charges - discountDrop));

    let net; let paid; let billBookingId = Number(bookingId);
    if (master.isMaster) {
      ({ net, paid } = master);
      billBookingId = master.mainBookingId;
    } else {
      const receipt = await BookingModel.getBilling(bookingId, propertyId);
      net = money(receipt.subTotal) - (receipt.reservationFee || 0) - (receipt.discountAmount || 0);
      paid = await paidOn(bookingId);
    }
    const newNet = round2(Math.max(0, net - netChange));
    // only what this change makes too much is returned
    const refundable = round2(Math.max(0, Math.min(paid - newNet, netChange)));

    return {
      bookingId: Number(bookingId), status, room: b.ROOM_NUMBER, guest: b.GUEST, isGroup: !!b.GROUP_BOOKING_ID,
      checkIn: b.CHECK_IN, checkOut: b.CHECK_OUT, newCheckOut: checkOut, minCheckOut: min, maxCheckOut: max,
      nights: Number(b.NIGHTS), newNights: Number(newNights), removedNights: Number(b.NIGHTS) - Number(newNights),
      roomAmount: round2(roomAmount), extensionAmount: round2(extensionAmount), servicesAmount: round2(servicesAmount),
      charges, discountDrop, netChange, total: round2(net), newTotal: newNet, paid: round2(paid), refundable,
      removedList, exactRates: !!prices || cut === 0,
      // used when the change is saved
      billId: bill.IDNo, billBookingId, newQty, newExtNights, extensionChanges,
      rate, newRate, groupBill: !!master.isMaster
    };
  }

  static async apply({ bookingId, newCheckOut, mode, userId = null, propertyId }) {
    if (!['refund', 'keep'].includes(mode)) throw refuse('Choose what happens to the charges: refund or no refund.');
    if (!newCheckOut) throw refuse('Pick the new check-out date.');

    const connection = await new Promise((resolve, reject) => pool.getConnection((err, c) => (err ? reject(err) : resolve(c))));
    const run = (sql, params = []) => new Promise((resolve, reject) => connection.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows))));
    try {
      await new Promise((resolve, reject) => connection.beginTransaction((err) => (err ? reject(err) : resolve())));
      // one change at a time: the second person waits, then sees the new dates
      await run('SELECT IDNo FROM booking WHERE IDNo = ? FOR UPDATE', [bookingId]);
      const plan = await ReduceStayModel.plan(bookingId, newCheckOut, propertyId);

      await run(
        `UPDATE booking SET CHECK_OUT_DATE = CONCAT(?, ' ', TIME(CHECK_OUT_DATE)), EXTENDED_DAYS = ?,
                EXTENDED = IF(? > 0, 1, 0), EDITED_BY = ?, EDITED_DT = NOW() WHERE IDNo = ?`,
        [plan.newCheckOut, plan.newExtNights, plan.newExtNights, userId, bookingId]);

      for (const change of plan.extensionChanges) {
        if (change.qty > 0) await run('UPDATE booking_extension SET QTY = ?, EDITED_BY = ?, EDITED_DT = NOW() WHERE IDNo = ?', [change.qty, userId, change.id]);
        else await run("UPDATE booking_extension SET ACTIVE = 0, REMARKS = 'Stay reduced', EDITED_BY = ?, EDITED_DT = NOW() WHERE IDNo = ?", [userId, change.id]);
      }

      await run(
        `UPDATE billing SET QTY = ?, ORIGINAL_QTY = IF(ORIGINAL_QTY IS NULL, NULL, ?),
                DISCOUNT_AMOUNT = GREATEST(COALESCE(DISCOUNT_AMOUNT, 0) - ?, 0) WHERE IDNo = ?`,
        [plan.newQty, plan.newQty, mode === 'refund' ? plan.discountDrop : 0, plan.billId]);
      if (plan.newRate !== plan.rate) {
        // the nights left have their own average (a one-bill group reads ROOM_PRICE, a single bill ROOM_CHARGE)
        await run(`UPDATE billing SET ${plan.groupBill ? '' : 'ROOM_CHARGE = ?, '}ROOM_PRICE = ? WHERE IDNo = ?`,
          plan.groupBill ? [plan.newRate, plan.billId] : [plan.newRate, plan.newRate, plan.billId]);
      }
      await syncPerNightServices([bookingId], connection);   // extra bed / breakfast without the removed nights

      let refunded = 0;
      if (mode === 'keep' && plan.charges > 0) {
        const nights = plan.removedNights;
        const settled = plan.total - plan.paid < 1;
        await run(
          `INSERT INTO booking_service (BOOKING_ID, SERVICE_ID, QTY, TOTAL_COST, STATUS, ENCODED_BY, ENCODED_DT, ACTIVE, CUSTOM_NAME)
           VALUES (?, -1, 1, ?, ?, ?, NOW(), 1, ?)`,
          [bookingId, plan.charges, settled ? 'paid' : 'unpaid', userId, `Reduced stay fee (${nights} night${nights === 1 ? '' : 's'} not refunded)`]);
        await run('UPDATE billing SET SERVICES_CHARGE = COALESCE(SERVICES_CHARGE, 0) + ? WHERE IDNo = ?', [plan.charges, plan.billId]);
      }
      if (mode === 'refund' && plan.refundable > 0) {
        refunded = plan.refundable;
        const [target] = await run('SELECT IDNo FROM billing WHERE BOOKING_ID = ? AND ACTIVE = 1 ORDER BY IDNo LIMIT 1', [plan.billBookingId]);
        await run('UPDATE billing SET CHECKOUT_REFUND = COALESCE(CHECKOUT_REFUND, 0) + ? WHERE IDNo = ?', [refunded, target.IDNo]);
        await run(
          `INSERT INTO payments (BOOKING_ID, BILLING_ID, AMOUNT_PAID, PAYMENT_METHOD, PAYMENT_TYPE, PAYMENT_DATE, ENCODED_BY, REMARKS)
           VALUES (?, ?, ?, 'cash', 'refund', NOW(), ?, 'Reduced stay refund')`,
          [plan.billBookingId, target.IDNo, -refunded, userId]);
      }
      // nothing left to pay after the nights came off
      const newTotal = mode === 'refund' ? plan.newTotal : plan.total;
      if (mode === 'refund' && plan.paid > 0 && newTotal - (plan.paid - refunded) < 1) {
        await run("UPDATE billing SET PAYMENT_STATUS = 'paid' WHERE BOOKING_ID = ? AND ACTIVE = 1", [bookingId]);
        // the money held now covers everything, so no line of this booking stays "unpaid"
        await run("UPDATE booking_service SET STATUS = 'paid' WHERE BOOKING_ID = ? AND ACTIVE = 1 AND COALESCE(STATUS, 'unpaid') <> 'paid'", [bookingId]);
        await run("UPDATE booking_extension SET PAYMENT_STATUS = 'paid' WHERE BOOKING_ID = ? AND ACTIVE = 1 AND PAYMENT_STATUS <> 'paid'", [bookingId]);
      }

      await new Promise((resolve, reject) => connection.commit((err) => (err ? reject(err) : resolve())));
      if (plan.groupBill) await syncMasterRoomCharge(bookingId).catch((error) => console.error('Group room charge not updated:', error.message));
      return { ...plan, mode, refunded, newTotal };
    } catch (error) {
      await new Promise((resolve) => connection.rollback(() => resolve()));
      throw error;
    } finally {
      connection.release();
    }
  }
}

module.exports = ReduceStayModel;
