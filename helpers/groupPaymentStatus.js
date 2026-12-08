// Master Billing groups (group_booking.BILLING_TYPE = 1): the group is ONE bill, kept on its main room. Every room's
// billing.PAYMENT_STATUS shows that bill's status, so the database reads the same as the screens:
//   paid    - the group's money covers everything (rooms, services, extensions, penalties, less fee / discount)
//   partial - some of it is paid
//   unpaid  - nothing is paid yet
// A cancelled room (or one whose billing says 'cancelled') keeps its own status. Individual-billing groups are left alone:
// each of their rooms is its own bill.
// The figures are the booking list's (BookingModel.getUnpaidBalance): payments other than reservation fee, discount and
// deposits, without unsettled credit / marker.
const { queryDatabasePromise } = require('../config/database');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function syncGroupPaymentStatus(groupId) {
  const id = Number(groupId);
  if (!id) return null;
  const [group] = await queryDatabasePromise('SELECT IDNo, BILLING_TYPE FROM group_booking WHERE IDNo = ? LIMIT 1', [id]);
  if (!group || Number(group.BILLING_TYPE) !== 1) return null;

  const rooms = await queryDatabasePromise(`
    SELECT b.IDNo, COALESCE(b.IS_CANCELLED, 0) AS cancelled, bl.IDNo AS billId, bl.PAYMENT_STATUS AS status,
           COALESCE(bl.ROOM_CHARGE * bl.QTY, 0) + COALESCE(bl.CANCELLATION_PENALTY, 0)
             - COALESCE(bl.RESERVATION_FEE, 0) - COALESCE(bl.DISCOUNT_AMOUNT, 0)
             + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
             + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
             AS due,
           COALESCE((SELECT SUM(p.AMOUNT_PAID) FROM payments p
                      WHERE p.BOOKING_ID = b.IDNo
                        AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'security_deposit_refund')
                        AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)), 0) AS paid
      FROM booking b
      JOIN billing bl ON bl.BOOKING_ID = b.IDNo AND bl.ACTIVE = 1
     WHERE b.GROUP_BOOKING_ID = ? AND b.ACTIVE = 1`, [id]);
  if (!rooms.length) return null;

  const due = round2(rooms.reduce((t, r) => t + Number(r.due), 0));
  const paid = round2(rooms.reduce((t, r) => t + Number(r.paid), 0));
  const status = due > 0.009 && paid >= due - 0.009 ? 'paid' : paid > 0.009 ? 'partial' : (due <= 0.009 ? 'paid' : 'unpaid');

  const ids = rooms
    .filter((r) => Number(r.cancelled) !== 1 && String(r.status || '').toLowerCase() !== 'cancelled' && r.status !== status)
    .map((r) => r.billId);
  if (ids.length) await queryDatabasePromise('UPDATE billing SET PAYMENT_STATUS = ? WHERE IDNo IN (?)', [status, ids]);
  return { groupId: id, status, due, paid, changed: ids.length };
}

// The Master Billing groups of these bookings / services, each synced once. Never throws: a failure is only logged (the
// money change it follows is already saved).
async function syncGroupsOf({ bookingIds = [], groupIds = [], bookingServiceIds = [] } = {}) {
  try {
    const groups = new Set(groupIds.map(Number).filter(Boolean));
    const bIds = bookingIds.map(Number).filter(Boolean);
    const sIds = bookingServiceIds.map(Number).filter(Boolean);
    if (sIds.length) {
      const rows = await queryDatabasePromise('SELECT DISTINCT BOOKING_ID FROM booking_service WHERE IDNo IN (?)', [sIds]);
      for (const r of rows) bIds.push(Number(r.BOOKING_ID));
    }
    if (bIds.length) {
      const rows = await queryDatabasePromise(
        'SELECT DISTINCT GROUP_BOOKING_ID FROM booking WHERE IDNo IN (?) AND GROUP_BOOKING_ID IS NOT NULL', [bIds]);
      for (const r of rows) groups.add(Number(r.GROUP_BOOKING_ID));
    }
    const results = [];
    for (const g of groups) results.push(await syncGroupPaymentStatus(g));
    return results.filter(Boolean);
  } catch (error) {
    console.error('Group payment status not synced:', error.message);
    return [];
  }
}

// Every Master Billing group (startup): groups saved before this keep the same status on all their rooms.
async function syncAllGroups() {
  const rows = await queryDatabasePromise('SELECT IDNo FROM group_booking WHERE BILLING_TYPE = 1');
  let changed = 0;
  for (const r of rows) {
    const res = await syncGroupPaymentStatus(r.IDNo).catch((e) => { console.error('Group', r.IDNo, e.message); return null; });
    if (res) changed += res.changed;
  }
  if (changed) console.log(`✅ Group payment status: ${changed} room bill(s) now follow their group's bill`);
}

module.exports = { syncGroupPaymentStatus, syncGroupsOf, syncAllGroups };
