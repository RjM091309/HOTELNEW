// ROOM STATUS RULES for moving a booking (Move room, Extend stay, Late check-out with a room change, drag on the calendar,
// Assign room, the Move Rooms tool):
//
//   * A room is Occupied only while a guest is CHECKED IN to it. A reservation that is only moved / extended / assigned a room
//     has nobody in any room, so no room status changes.
//   * A checked-in guest who moves takes the status with them: the new room becomes Occupied, the room they left becomes
//     Cleaning (dirty) - unless another checked-in guest is still in it (stays Occupied) or it is Out of order / Tenant (unchanged).
//   * Every room status that really changes is written to the Activity Log (module 'room', action ROOM_STATUS_UPDATE), with who
//     did it, which guest and booking, and which action - so an Occupied room can always be traced.
const db = require('../config/database');
const ActivityLogModel = require('../models/activityLogModel');

const query = (sql, params) => db.queryDatabasePromise(sql, params);

async function bookingInfo(bookingId) {
  const rows = await query(
    `SELECT b.BOOKING_STATUS AS status, b.PROPERTY_ID AS propertyId, COALESCE(c.NAME, 'Guest') AS guest
       FROM booking b LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID WHERE b.IDNo = ? LIMIT 1`, [bookingId]);
  return rows[0] || null;
}

async function isCheckedIn(bookingId) {
  const info = await bookingInfo(bookingId);
  return !!info && info.status === 'check-In';
}

async function otherGuestsIn(roomId, exceptBookingId) {
  const rows = await query(
    `SELECT COUNT(*) AS n FROM booking b
      WHERE b.ROOM_ID = ? AND b.IDNo <> ? AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.BOOKING_STATUS = 'check-In'`,
    [roomId, exceptBookingId || 0]);
  return Number(rows[0] && rows[0].n) > 0;
}

// Changes one room and writes the Activity Log line when the status really changed. Returns true when it changed.
async function setRoomStatus(roomId, to, { bookingId, info, userId, via }) {
  const rows = await query('SELECT ROOM_NUMBER, ROOM_STATUS, PROPERTY_ID FROM room WHERE IDNo = ? LIMIT 1', [roomId]);
  const room = rows[0];
  if (!room || Number(room.ROOM_STATUS) === Number(to)) return false;
  await query('UPDATE room SET ROOM_STATUS = ? WHERE IDNo = ?', [to, roomId]);
  await ActivityLogModel.log({
    module: 'room',
    action: 'ROOM_STATUS_UPDATE',
    bookingId,
    userId: Number(userId) || null,
    propertyId: room.PROPERTY_ID,
    description: `Room status changed — Room ${room.ROOM_NUMBER}: ${ActivityLogModel.roomStatusName(room.ROOM_STATUS)} → ${ActivityLogModel.roomStatusName(to)}`
      + ` · ${info ? info.guest : 'Guest'} · Booking #${bookingId} (${via})`,
    newData: { room: room.ROOM_NUMBER, from: ActivityLogModel.roomStatusName(room.ROOM_STATUS), to: ActivityLogModel.roomStatusName(to), via }
  });
  return true;
}

// The booking moved from fromRoomId to toRoomId (call it AFTER the booking row points at the new room).
async function followGuest({ bookingId, fromRoomId, toRoomId, userId, via }) {
  const info = await bookingInfo(bookingId);
  if (!info || info.status !== 'check-In') return false;   // a reservation: nobody is in either room
  const ctx = { bookingId, info, userId, via };
  if (toRoomId && String(toRoomId) !== String(fromRoomId)) await setRoomStatus(toRoomId, 2, ctx);
  if (fromRoomId && String(toRoomId) !== String(fromRoomId)) {
    if (await otherGuestsIn(fromRoomId, bookingId)) await setRoomStatus(fromRoomId, 2, ctx);
    else {
      const [room] = await query('SELECT ROOM_STATUS FROM room WHERE IDNo = ? LIMIT 1', [fromRoomId]);
      if (room && ![3, 5].includes(Number(room.ROOM_STATUS))) await setRoomStatus(fromRoomId, 4, ctx);   // the room they left is dirty
    }
  }
  return true;
}

// A booking that stays where it is (extend, assign a room): the room is Occupied only if the guest is checked in.
async function occupyRoom({ bookingId, roomId, userId, via }) {
  const info = await bookingInfo(bookingId);
  if (!info || info.status !== 'check-In' || !roomId) return false;
  return setRoomStatus(roomId, 2, { bookingId, info, userId, via });
}

module.exports = { otherGuestsIn, isCheckedIn, followGuest, occupyRoom, setRoomStatus, bookingInfo };
