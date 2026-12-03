// BLOCKED ROOMS. Two things leave a booking unresolved after its day, and until it is resolved that whole room is blocked: nothing new can be
// booked, moved, assigned or checked in to it. The booking itself keeps working (that is where it gets resolved).
//
//   1. OVERDUE CHECK-OUT: a guest is still CHECKED IN although the check-out day has passed (the hotel day turns at 6 AM). Resolved by checking
//      them out (or extending the stay). Applies to every property.
//   2. MISSED ARRIVAL: a reservation (not a pencil booking) whose arrival day has passed and that was never checked in. While the stay still
//      runs it is a late arrival, after the stay it is a no-show. Resolved by checking the guest in or cancelling the reservation. Only for the
//      properties in MISSED_ARRIVAL_PROPERTY_CODES (Clark Central Hotel for now).
const db = require('../config/database');

const HOTEL_DAY = 'DATE(DATE_SUB(NOW(), INTERVAL 6 HOUR))';

// THE SWITCH. OFF for now: a room with a guest past the check-out day, or a reservation that never arrived, is NOT blocked any more:
// no blackout lines on the calendar, new bookings / moves / assigns / check-ins / check-outs / payments are all allowed, the booking window shows no
// block notice and keeps its buttons. (The lists, the bell, the labels, the legend and the check-out notice are not part of this switch.)
// Turn it back on with the environment variable ROOM_RESTRICTIONS=1, or by setting this to true.
const RESTRICTIONS_ENABLED = process.env.ROOM_RESTRICTIONS ? process.env.ROOM_RESTRICTIONS === '1' : false;

// property.CODE of the properties that get the missed-arrival restriction and the notifications (bell + warning window)
const MISSED_ARRIVAL_PROPERTY_CODES = ['clark_central'];
const NOTIFY_PROPERTY_CODES = MISSED_ARRIVAL_PROPERTY_CODES;
const CODES_SQL = MISSED_ARRIVAL_PROPERTY_CODES.map((c) => `'${c}'`).join(', ');

async function notifiesProperty(propertyId) {
  if (!propertyId) return false;
  const rows = await db.queryDatabasePromise('SELECT CODE FROM property WHERE IDNo = ? LIMIT 1', [propertyId]);
  return !!rows[0] && NOTIFY_PROPERTY_CODES.includes(String(rows[0].CODE));
}

// a reservation whose arrival day has passed without a check-in (b = the booking table's alias)
const missedWhere = (b) => `${b}.BOOKING_STATUS = 'pending' AND COALESCE(${b}.HOLD_PENDING, 0) = 0 AND DATE(${b}.CHECK_IN_DATE) < ${HOTEL_DAY}`;

// SQL: "no guest of this room is overdue" (still checked in past the check-out day) - only the guests, not the missed arrivals
// (the Dashboard's "need to check out" uses this one)
function notOverdueGuestSql(alias = 'r') {
  return `NOT EXISTS (SELECT 1 FROM booking od WHERE od.ROOM_ID = ${alias}.IDNo AND od.ACTIVE = 1 AND COALESCE(od.IS_CANCELLED, 0) = 0
            AND od.BOOKING_STATUS = 'check-In' AND DATE(od.CHECK_OUT_DATE) < ${HOTEL_DAY})`;
}

// SQL for an availability list: "this room has no blocking booking" (alias = the room table's alias in that query)
function notOverdueSql(alias = 'r') {
  if (!RESTRICTIONS_ENABLED) return '1 = 1';   // availability lists: every room that is not Out of order / Tenant is offered
  return `(${notOverdueGuestSql(alias)}
          AND NOT EXISTS (SELECT 1 FROM booking ma JOIN room mr ON mr.IDNo = ma.ROOM_ID JOIN property mp ON mp.IDNo = mr.PROPERTY_ID
            WHERE ma.ROOM_ID = ${alias}.IDNo AND ma.ACTIVE = 1 AND COALESCE(ma.IS_CANCELLED, 0) = 0 AND ${missedWhere('ma')} AND mp.CODE IN (${CODES_SQL})))`;
}

const checkoutMessage = (no, guest, due) => `Room ${no} is blocked: ${guest || 'A guest'} is still checked in (check-out day was ${due}). Check them out first, then the room can be used again.`;
const missedMessage = (no, guest, due, stayOver) => (stayOver
  ? `Room ${no} is blocked: the reservation of ${guest || 'a guest'} (arrival ${due}) was never checked in and the stay is over. Cancel it as a no-show first, then the room can be used again.`
  : `Room ${no} is blocked: ${guest || 'A guest'} was due to arrive on ${due} and is not checked in yet. Check them in or cancel the reservation first, then the room can be used again.`);

function targetRooms(roomIds, roomNumbers) {
  const ids = (roomIds || []).map((x) => parseInt(x, 10)).filter((x) => Number.isInteger(x));
  const nums = (roomNumbers || []).map((x) => String(x == null ? '' : x).trim()).filter(Boolean);
  const conds = [];
  const params = [];
  if (ids.length) { conds.push('r.IDNo IN (?)'); params.push(ids); }
  if (nums.length) { conds.push('r.ROOM_NUMBER IN (?)'); params.push(nums); }
  return { conds, params };
}

// The first of these rooms that is blocked (an overdue guest, then a missed arrival), or null.
// excludeBookingId = a booking that may keep using its own room. ignoreMissed = do not look at missed arrivals (checking in a missed arrival).
async function findOverdueRoom({ roomIds = [], roomNumbers = [], propertyId = null, excludeBookingId = null, excludeGroupId = null, ignoreMissed = false } = {}) {
  if (!RESTRICTIONS_ENABLED) return null;
  const { conds, params: roomParams } = targetRooms(roomIds, roomNumbers);
  if (!conds.length) return null;

  // the placeholders are filled in the order they appear in the SQL: the join first (exclusions), then the where
  const build = (extraJoin, bookingCondition) => {
    const joinParams = [];
    let sql = `JOIN booking b ON b.ROOM_ID = r.IDNo AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND ${bookingCondition}`;
    if (excludeBookingId) { sql += ' AND b.IDNo <> ?'; joinParams.push(excludeBookingId); }
    if (excludeGroupId) { sql += ' AND (b.GROUP_BOOKING_ID IS NULL OR b.GROUP_BOOKING_ID <> ?)'; joinParams.push(excludeGroupId); }
    sql += ` LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID WHERE (${conds.join(' OR ')}) AND r.ACTIVE = 1`;
    const whereParams = roomParams.slice();
    if (propertyId) { sql += ' AND r.PROPERTY_ID = ?'; whereParams.push(propertyId); }
    return { sql: extraJoin + sql, params: joinParams.concat(whereParams) };
  };

  const checkedIn = build('', `b.BOOKING_STATUS = 'check-In' AND DATE(b.CHECK_OUT_DATE) < ${HOTEL_DAY}`);
  const rows = await db.queryDatabasePromise(
    `SELECT r.IDNo AS roomId, r.ROOM_NUMBER AS roomNumber, b.IDNo AS bookingId, COALESCE(c.NAME, 'A guest') AS guest, DATE_FORMAT(b.CHECK_OUT_DATE, '%b %e') AS due
       FROM room r ${checkedIn.sql} LIMIT 1`, checkedIn.params);
  if (rows.length) {
    const r = rows[0];
    return { roomId: r.roomId, roomNumber: r.roomNumber, bookingId: r.bookingId, guest: r.guest, due: r.due, kind: 'checkout', label: 'Overdue check-out', message: checkoutMessage(r.roomNumber, r.guest, r.due) };
  }
  if (ignoreMissed) return null;

  const missed = build(`JOIN property p ON p.IDNo = r.PROPERTY_ID AND p.CODE IN (${CODES_SQL}) `, missedWhere('b'));
  const late = await db.queryDatabasePromise(
    `SELECT r.IDNo AS roomId, r.ROOM_NUMBER AS roomNumber, b.IDNo AS bookingId, COALESCE(c.NAME, 'A guest') AS guest, DATE_FORMAT(b.CHECK_IN_DATE, '%b %e') AS due,
            (DATE(b.CHECK_OUT_DATE) < ${HOTEL_DAY}) AS stayOver
       FROM room r ${missed.sql} LIMIT 1`, missed.params);
  if (!late.length) return null;
  const m = late[0];
  const stayOver = Number(m.stayOver) === 1;
  return { roomId: m.roomId, roomNumber: m.roomNumber, bookingId: m.bookingId, guest: m.guest, due: m.due, kind: stayOver ? 'noshow' : 'late_arrival',
    label: stayOver ? 'No-show' : 'Arrival missed', message: missedMessage(m.roomNumber, m.guest, m.due, stayOver) };
}

// Every overdue guest of a property (the notification and the calendar's blocked rooms), oldest first.
async function listOverdue(propertyId) {
  return db.queryDatabasePromise(
    `SELECT b.IDNo AS bookingId, r.IDNo AS roomId, r.ROOM_NUMBER AS roomNumber, COALESCE(c.NAME, 'Guest') AS guest,
            DATE_FORMAT(b.CHECK_OUT_DATE, '%Y-%m-%d') AS dueDate, DATE_FORMAT(b.CHECK_OUT_DATE, '%b %e') AS due,
            DATEDIFF(${HOTEL_DAY}, DATE(b.CHECK_OUT_DATE)) AS daysOver
       FROM booking b
       JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
      WHERE b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.BOOKING_STATUS = 'check-In'
        AND DATE(b.CHECK_OUT_DATE) < ${HOTEL_DAY} AND r.ACTIVE = 1 ${propertyId ? 'AND b.PROPERTY_ID = ?' : ''}
      ORDER BY b.CHECK_OUT_DATE ASC, r.ROOM_NUMBER ASC`, propertyId ? [propertyId] : []);
}

// Every reservation of a property whose arrival day has passed without a check-in (only for the properties that have this restriction).
async function listMissed(propertyId) {
  if (!(await notifiesProperty(propertyId))) return [];
  return db.queryDatabasePromise(
    `SELECT b.IDNo AS bookingId, r.IDNo AS roomId, r.ROOM_NUMBER AS roomNumber, COALESCE(c.NAME, 'Guest') AS guest,
            DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d') AS arriveDate, DATE_FORMAT(b.CHECK_IN_DATE, '%b %e') AS arrive,
            (DATE(b.CHECK_OUT_DATE) < ${HOTEL_DAY}) AS stayOver, DATEDIFF(${HOTEL_DAY}, DATE(b.CHECK_IN_DATE)) AS daysLate
       FROM booking b
       JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
      WHERE b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND ${missedWhere('b')}
        AND r.ACTIVE = 1 AND b.PROPERTY_ID = ?
      ORDER BY b.CHECK_IN_DATE ASC, r.ROOM_NUMBER ASC`, [propertyId]);
}

// Checking a booking in: refused while ANOTHER booking of that room blocks it (an overdue guest, or a missed arrival - unless this booking
// is itself a missed arrival: checking it in is how it gets resolved). Returns the message, or null when it is fine.
async function checkInBlockedBy(bookingId) {
  const rows = await db.queryDatabasePromise(
    `SELECT ROOM_ID, (${missedWhere('booking')}) AS missed FROM booking WHERE IDNo = ? LIMIT 1`, [bookingId]);
  const roomId = rows[0] && rows[0].ROOM_ID;
  if (!roomId) return null;
  const hit = await findOverdueRoom({ roomIds: [roomId], excludeBookingId: bookingId, ignoreMissed: Number(rows[0].missed) === 1 });
  return hit ? hit.message : null;
}

// The booking ITSELF is waiting to be settled: a guest still checked in past the check-out day (overdue), or a reservation that never
// arrived (missed, only for the properties that have it). Such a booking can only be settled: check the guest out (or Extend Stay), or check
// the guest in / cancel the reservation. Its dates, room and pencil status are NOT to be edited around the restriction.
// Returns { kind, current: {roomId, checkIn, checkOut}, message } or null.
async function settleLock(bookingId) {
  if (!RESTRICTIONS_ENABLED) return null;
  if (!bookingId) return null;
  const rows = await db.queryDatabasePromise(
    `SELECT b.ROOM_ID AS roomId, DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d') AS checkIn, DATE_FORMAT(b.CHECK_OUT_DATE, '%Y-%m-%d') AS checkOut,
            DATE_FORMAT(b.CHECK_IN_DATE, '%b %e') AS arrive, DATE_FORMAT(b.CHECK_OUT_DATE, '%b %e') AS due,
            (b.BOOKING_STATUS = 'check-In' AND DATE(b.CHECK_OUT_DATE) < ${HOTEL_DAY}) AS overdue,
            (${missedWhere('b')} AND p.CODE IN (${CODES_SQL})) AS missed
       FROM booking b LEFT JOIN property p ON p.IDNo = b.PROPERTY_ID
      WHERE b.IDNo = ? AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 LIMIT 1`, [bookingId]);
  const r = rows[0];
  if (!r) return null;
  const current = { roomId: r.roomId, checkIn: r.checkIn, checkOut: r.checkOut };
  if (Number(r.overdue) === 1) return { kind: 'checkout', current, message: `This guest is still checked in and the check-out day (${r.due}) has passed. Check them out first (or use Extend Stay if they are really staying). Its dates cannot be changed any other way.` };
  if (Number(r.missed) === 1) return { kind: 'missed', current, message: `This reservation was never checked in (arrival ${r.arrive}). Check the guest in or cancel the reservation first. Its dates, room and pencil status cannot be changed until then.` };
  return null;
}

// A booking that sits in a BLOCKED room (another booking there has to be settled first) cannot be moved out of it either: the whole room waits
// until that other booking is checked out / checked in / cancelled. Returns the message, or null when the room is not blocked by another booking.
const settleFirst = (lock) => 'This booking has to be settled first, so it cannot be moved to another room. '
  + (lock.kind === 'checkout' ? 'Check the guest out (or use Extend Stay if they are really staying).' : 'Check the guest in or cancel the reservation.');
async function leaveBlockedBy(bookingId) {
  if (!RESTRICTIONS_ENABLED) return null;
  if (!bookingId) return null;
  const own = await settleLock(bookingId);
  if (own) return settleFirst(own);
  const rows = await db.queryDatabasePromise('SELECT ROOM_ID FROM booking WHERE IDNo = ? LIMIT 1', [bookingId]);
  const roomId = rows[0] && rows[0].ROOM_ID;
  if (!roomId) return null;
  const hit = await findOverdueRoom({ roomIds: [roomId], excludeBookingId: bookingId });
  return hit ? leaveMessage(hit) : null;
}
const leaveMessage = (hit) => `Room ${hit.roomNumber} is blocked: ${hit.kind === 'checkout' ? hit.guest + ' is still checked in past the check-out day (' + hit.due + ')' : 'the reservation of ' + hit.guest + ' (arrival ' + hit.due + ') was never checked in'}. `
  + `Settle that booking first (${hit.kind === 'checkout' ? 'check them out' : 'check them in or cancel it'}). Nothing can be moved out of this room until then.`;

async function frozenBy(bookingIds) {
  if (!RESTRICTIONS_ENABLED) return null;
  const ids = [].concat(bookingIds || []).map((x) => parseInt(x, 10)).filter(Number.isInteger);
  for (const id of ids) {
    const rows = await db.queryDatabasePromise('SELECT ROOM_ID FROM booking WHERE IDNo = ? LIMIT 1', [id]);
    const roomId = rows[0] && rows[0].ROOM_ID;
    if (!roomId) continue;
    const hit = await findOverdueRoom({ roomIds: [roomId], excludeBookingId: id });
    if (hit) return `${hit.message} Check-out and payments of this booking wait until that is settled.`;
  }
  return null;
}

// Guests still CHECKED IN 12 hours after their own check-out time (12:00 PM -> 12:00 AM, a late check-out of 11:00 PM -> 11:00 AM next day):
// the ones the "what do we do with this guest" notice is about (Check out / Extend / Pending). Oldest first.
const PAST_CHECKOUT_HOURS = 12;
async function listPastCheckoutTime(propertyId) {
  return db.queryDatabasePromise(
    `SELECT b.IDNo AS bookingId, r.IDNo AS roomId, r.ROOM_NUMBER AS roomNumber, COALESCE(c.NAME, 'Guest') AS guest,
            DATE_FORMAT(b.CHECK_OUT_DATE, '%b %e, %l:%i %p') AS dueAt, TIMESTAMPDIFF(HOUR, b.CHECK_OUT_DATE, NOW()) AS hoursOver
       FROM booking b
       JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
      WHERE b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.BOOKING_STATUS = 'check-In'
        AND NOW() >= DATE_ADD(b.CHECK_OUT_DATE, INTERVAL ${PAST_CHECKOUT_HOURS} HOUR) AND r.ACTIVE = 1 ${propertyId ? 'AND b.PROPERTY_ID = ?' : ''}
      ORDER BY b.CHECK_OUT_DATE ASC, r.ROOM_NUMBER ASC`, propertyId ? [propertyId] : []);
}

module.exports = { RESTRICTIONS_ENABLED, listPastCheckoutTime, PAST_CHECKOUT_HOURS, frozenBy, settleFirst, leaveBlockedBy, leaveMessage, settleLock, notOverdueSql, notOverdueGuestSql, findOverdueRoom, listOverdue, listMissed, checkInBlockedBy, notifiesProperty, missedWhere, HOTEL_DAY };
