// Sets back to "Available" the rooms that show Occupied while nobody is checked in to them (see check_occupied_rooms.js).
//
//   node scripts/fix_occupied_rooms.js            PREVIEW: lists the rooms, changes nothing
//   node scripts/fix_occupied_rooms.js --apply    does it (one transaction), and writes a line in the Activity Log for each room
//   node scripts/fix_occupied_rooms.js 4 --apply  only property id 4
//
// A room is left alone when a guest IS checked in to it. Rooms that are Cleaning, Out of order or Tenant are never touched.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { pool } = require('../config/database');

async function findStuck(conn, propertyId) {
  const [rows] = await conn.query(
    `SELECT r.IDNo, r.PROPERTY_ID, r.ROOM_NUMBER
       FROM room r
      WHERE r.ACTIVE = 1 AND r.ROOM_STATUS = 2 ${propertyId ? 'AND r.PROPERTY_ID = ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM booking b WHERE b.ROOM_ID = r.IDNo AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.BOOKING_STATUS = 'check-In')
      ORDER BY r.PROPERTY_ID, r.ROOM_NUMBER`, propertyId ? [propertyId] : []);
  return rows;
}

async function release(conn, rooms) {
  for (const room of rooms) {
    const [done] = await conn.query('UPDATE room SET ROOM_STATUS = 1 WHERE IDNo = ? AND ROOM_STATUS = 2', [room.IDNo]);
    if (!done.affectedRows) continue;
    await conn.query(
      `INSERT INTO activity_log (USER_NAME, ACTION, MODULE, DESCRIPTION, PROPERTY_ID, SUCCESS, ENCODED_DT)
       VALUES ('System', 'ROOM_STATUS_UPDATE', 'room', ?, ?, 1, NOW())`,
      [`Room status changed — Room ${room.ROOM_NUMBER}: Occupied → Available (cleanup: nobody was checked in)`, room.PROPERTY_ID]);
  }
}

module.exports = { findStuck, release };

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  const propertyId = Number(process.argv.find((a) => /^\d+$/.test(a))) || null;
  (async () => {
    const conn = await pool.promise().getConnection();
    try {
      await conn.beginTransaction();
      const rooms = await findStuck(conn, propertyId);
      console.log(`\nOccupied with nobody checked in: ${rooms.length}`);
      console.log(rooms.map((r) => `  property ${r.PROPERTY_ID}  room ${r.ROOM_NUMBER}`).join('\n') || '  (none)');
      if (apply && rooms.length) {
        await release(conn, rooms);
        await conn.commit();
        console.log(`\nDone: ${rooms.length} room(s) are Available now.`);
      } else {
        await conn.rollback();
        console.log(apply ? '\nNothing to do.' : '\nPreview only - nothing was changed. Run again with --apply to do it.');
      }
    } catch (error) {
      await conn.rollback();
      console.error('Nothing was changed:', error.message);
      process.exitCode = 1;
    } finally {
      conn.release();
      process.exit();
    }
  })();
}
