// READ-ONLY. Rooms that show "Occupied" in the Rooms menu / Dashboard while no guest is checked in to them, and what is
// known about each: its latest bookings and the newest activity-log lines about those bookings or the room.
//
//   node scripts/check_occupied_rooms.js            all properties
//   node scripts/check_occupied_rooms.js 4          one property id
//
// It changes nothing. The Dashboard / Rooms menu "Occupied" is the room's own status (room.ROOM_STATUS = 2), not a count of
// check-in bookings, so a room stays Occupied if something set it that way without a check-in (or a booking was ended some way
// that did not free the room). The "what happened" lines below show which action did it.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { queryDatabasePromise: q } = require('../config/database');

const propertyId = process.argv[2] ? Number(process.argv[2]) : null;
const text = (value, max) => String(value ?? '').slice(0, max);

(async () => {
  const filter = propertyId ? 'AND r.PROPERTY_ID = ?' : '';
  const params = propertyId ? [propertyId] : [];
  const stuck = await q(
    `SELECT r.IDNo, r.PROPERTY_ID, r.ROOM_NUMBER, DATE_FORMAT(r.EDITED_DT, '%Y-%m-%d %H:%i') AS room_edited
       FROM room r
      WHERE r.ACTIVE = 1 AND r.ROOM_STATUS = 2 ${filter}
        AND NOT EXISTS (SELECT 1 FROM booking b WHERE b.ROOM_ID = r.IDNo AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.BOOKING_STATUS = 'check-In')
      ORDER BY r.PROPERTY_ID, r.ROOM_NUMBER`, params);
  const [{ total }] = await q(`SELECT COUNT(*) AS total FROM room r WHERE r.ACTIVE = 1 AND r.ROOM_STATUS = 2 ${filter}`, params);
  console.log(`\nOccupied rooms: ${total}. With nobody checked in: ${stuck.length}\n`);
  if (!stuck.length) return;

  const summary = {};
  for (const room of stuck) {
    const latest = await q(
      `SELECT b.IDNo, c.NAME AS guest, b.BOOKING_STATUS AS status, b.ACTIVE AS active, COALESCE(b.IS_CANCELLED, 0) AS cancelled,
              DATE_FORMAT(b.CHECK_IN_DATE, '%m-%d %H:%i') AS ci, DATE_FORMAT(b.CHECK_OUT_DATE, '%m-%d %H:%i') AS co,
              DATE_FORMAT(b.ACTUAL_CHECK_OUT_DT, '%m-%d %H:%i') AS left_at, DATE_FORMAT(b.EDITED_DT, '%m-%d %H:%i') AS edited
         FROM booking b LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
        WHERE b.ROOM_ID = ? ORDER BY b.IDNo DESC LIMIT 3`, [room.IDNo]);
    const ids = latest.map((b) => b.IDNo);
    let log = [];
    try {
      log = await q(
        `SELECT DATE_FORMAT(ENCODED_DT, '%m-%d %H:%i') AS at, ACTION, USER_NAME, BOOKING_ID, DESCRIPTION
           FROM activity_log
          WHERE ${ids.length ? 'BOOKING_ID IN (?) OR ' : ''}DESCRIPTION LIKE ?
          ORDER BY ENCODED_DT DESC LIMIT 6`,
        ids.length ? [ids, `%Room ${room.ROOM_NUMBER})%`] : [`%Room ${room.ROOM_NUMBER}%`]);
    } catch (error) {
      log = [{ at: '', ACTION: '(activity log not readable)', DESCRIPTION: error.message }];
    }
    const top = latest[0];
    const why = !top ? 'no booking at all' : top.cancelled ? 'last booking cancelled' : !top.active ? 'last booking removed' : top.status;
    summary[why] = (summary[why] || 0) + 1;
    console.log(`Room ${room.ROOM_NUMBER} (property ${room.PROPERTY_ID}) - room row last edited ${room.room_edited || 'never'}`);
    console.table(latest);
    console.log('  what happened (newest first):');
    console.table(log.map((l) => ({ at: l.at, action: l.ACTION, by: l.USER_NAME, booking: l.BOOKING_ID, description: text(l.DESCRIPTION, 80) })));
  }
  console.log('\nLast booking of those rooms, in short:');
  console.table(summary);
})().then(() => process.exit(0)).catch((error) => { console.error(error); process.exit(1); });
