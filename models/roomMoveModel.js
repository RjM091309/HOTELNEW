// Calendar "Move Rooms": several bookings change rooms at once. All of them move or none does.
// Only the room changes - dates, prices and payments stay as they are.
const { pool } = require('../config/database');
const ActivityLogModel = require('./activityLogModel');
const { quoteRoomTransfer, addRoomTransferLine } = require('../helpers/roomTransferCharge');
const { RESTRICTIONS_ENABLED, notifiesProperty, findOverdueRoom, leaveMessage, settleLock, settleFirst } = require('../helpers/overdueRooms');

const MOVABLE = ['pending', 'check-In'];

const nextDay = (day) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
// the nights a stay holds its room: check-in day up to (not including) the check-out day
const nightsEnd = (b) => (b.outDay > b.inDay ? b.outDay : nextDay(b.inDay));

// Rules between two stays that end up in the same room. Returns the reason they cannot be there together, or null.
function pairProblem(a, b) {
  if (a.inDay < nightsEnd(b) && nightsEnd(a) > b.inDay) return `overlaps ${b.guest} (${b.inDay} to ${b.outDay})`;
  for (const [leaving, arriving] of [[a, b], [b, a]]) {
    if (leaving.outDay !== arriving.inDay) continue;
    // Check-in status: 0 = Late, 1 = Regular, 2 = Early
    if (Number(arriving.checkInStatus) === 2) {
      return `${arriving.guest} has an Early Check-In on ${arriving.inDay}, the day ${leaving.guest} checks out`;
    }
    if (Number(leaving.lateCheckout) === 1 && Number(arriving.checkInStatus) !== 0) {
      return `${leaving.guest} has a Late Check-Out on ${leaving.outDay}, so ${arriving.guest} needs a Late Check-In`;
    }
  }
  return null;
}

// moving: the bookings being moved, each with newRoomId. staying: every other booking of the target rooms. rooms: Map id -> room row.
function findProblems(moving, staying, rooms, propertyId, missedOn = false) {
  const problems = [];
  const add = (b, message) => problems.push({ bookingId: b.id, guest: b.guest, message });

  moving.forEach((b, i) => {
    const room = rooms.get(Number(b.newRoomId));
    if (!MOVABLE.includes(b.status)) return add(b, 'only reserved or checked-in bookings can be moved');
    if (!room || Number(room.ACTIVE) !== 1 || Number(room.PROPERTY_ID) !== Number(propertyId)) return add(b, 'that room does not exist');
    if (String(room.ROOM_STATUS) === '3') return add(b, `Room ${room.ROOM_NUMBER} is Out of order`);
    if (String(room.ROOM_STATUS) === '5') return add(b, `Room ${room.ROOM_NUMBER} is a Tenant room`);
    // a guest who is still checked in past the check-out day blocks the room until they are checked out
    const hotelDay = new Date(Date.now() - 6 * 3600 * 1000);
    const dayKey = `${hotelDay.getFullYear()}-${String(hotelDay.getMonth() + 1).padStart(2, '0')}-${String(hotelDay.getDate()).padStart(2, '0')}`;
    const overdue = RESTRICTIONS_ENABLED && staying.find((o) => Number(o.roomId) === Number(b.newRoomId) && o.status === 'check-In' && o.outDay < dayKey);
    if (overdue) return add(b, `Room ${room.ROOM_NUMBER} is blocked: ${overdue.guest} is still checked in (check-out day was ${overdue.outDay}). Check them out first`);
    // (Clark Central) a reservation whose arrival day has passed without a check-in blocks the room until it is checked in or cancelled
    const missed = RESTRICTIONS_ENABLED && missedOn && staying.find((o) => Number(o.roomId) === Number(b.newRoomId) && o.status === 'pending' && !Number(o.hold) && o.inDay < dayKey);
    if (missed) return add(b, `Room ${room.ROOM_NUMBER} is blocked: the reservation of ${missed.guest} (arrival ${missed.inDay}) was never checked in. Check them in or cancel it first`);

    staying.filter((o) => Number(o.roomId) === Number(b.newRoomId)).forEach((o) => {
      const why = pairProblem(b, o);
      if (why) add(b, `Room ${room.ROOM_NUMBER}: ${why}`);
    });
    // between the moved bookings themselves (two that were already together in one room keep their relationship)
    moving.slice(i + 1).forEach((o) => {
      if (Number(o.newRoomId) !== Number(b.newRoomId) || Number(o.roomId) === Number(b.roomId)) return;
      const why = pairProblem(b, o);
      if (why) add(b, `Room ${room.ROOM_NUMBER}: ${why}`);
    });
    return null;
  });
  return problems;
}

const BOOKING_COLUMNS = `b.IDNo AS id, b.ROOM_ID AS roomId, b.BOOKING_STATUS AS status,
  DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d') AS inDay, DATE_FORMAT(b.CHECK_OUT_DATE, '%Y-%m-%d') AS outDay,
  COALESCE(b.CHECK_IN_STATUS, 1) AS checkInStatus, COALESCE(b.LATE_CHECKOUT, 0) AS lateCheckout, COALESCE(b.HOLD_PENDING, 0) AS hold,
  COALESCE(c.NAME, 'Guest') AS guest, r.ROOM_NUMBER AS roomNumber`;

class RoomMoveModel {
  // moves: [{ bookingId, newRoomId }]. dryRun only checks. Returns { success, moves, problems }.
  static async moveRooms({ moves, propertyId, userId = null, dryRun = false }) {
    const conn = await pool.promise().getConnection();
    try {
      await conn.beginTransaction();
      const wanted = new Map(moves.map((m) => [Number(m.bookingId), Number(m.newRoomId)]));
      // the price of the remaining nights in the new room, as confirmed in the Move Rooms window (none = the price stays)
      const priceWanted = new Map(moves
        .filter((m) => m.newRoomPrice !== undefined && m.newRoomPrice !== null && m.newRoomPrice !== '')
        .map((m) => [Number(m.bookingId), Number(String(m.newRoomPrice).replace(/,/g, ''))]));
      for (const v of priceWanted.values()) {
        if (!Number.isFinite(v) || v < 0) { await conn.rollback(); return { success: false, moves: [], problems: [{ message: 'A new room price is not a valid amount.' }] }; }
      }
      const roomIds = [...new Set(wanted.values())];

      // the target rooms are locked first, so two people moving into the same rooms are handled one after the other
      const [roomRows] = await conn.query(
        'SELECT IDNo, ROOM_NUMBER, ROOM_STATUS, PROPERTY_ID, ACTIVE FROM room WHERE IDNo IN (?) FOR UPDATE', [roomIds]
      );
      const [found] = await conn.query(
        `SELECT ${BOOKING_COLUMNS} FROM booking b
           LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
           LEFT JOIN room r ON r.IDNo = b.ROOM_ID
          WHERE b.IDNo IN (?) AND b.PROPERTY_ID = ? AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0
          FOR UPDATE`,
        [[...wanted.keys()], propertyId]
      );
      if (found.length !== wanted.size) {
        await conn.rollback();
        return { success: false, moves: [], problems: [{ message: 'A selected booking is no longer available. Refresh the calendar and select again.' }] };
      }
      // a booking "moved" to the room it is already in is not a move
      const moving = found.map((b) => ({ ...b, newRoomId: wanted.get(Number(b.id)) }))
        .filter((b) => Number(b.newRoomId) !== Number(b.roomId));
      if (!moving.length) {
        await conn.rollback();
        return { success: false, moves: [], problems: [{ message: 'Nothing to move.' }] };
      }

      const [staying] = await conn.query(
        `SELECT ${BOOKING_COLUMNS} FROM booking b
           LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
           LEFT JOIN room r ON r.IDNo = b.ROOM_ID
          WHERE b.ROOM_ID IN (?) AND b.IDNo NOT IN (?) AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0
            AND LOWER(COALESCE(b.BOOKING_STATUS, '')) NOT IN ('cancelled', 'canceled', 'void', 'no-show')`,
        [roomIds, moving.map((b) => b.id)]
      );

      const rooms = new Map(roomRows.map((r) => [Number(r.IDNo), r]));
      const problems = findProblems(moving, staying, rooms, propertyId, await notifiesProperty(propertyId));
      // a booking cannot be moved OUT of a room that is blocked by another booking either
      for (const b of moving) {
        const own = await settleLock(b.id);
        if (own) { problems.push({ bookingId: b.id, guest: b.guest, message: settleFirst(own) }); continue; }
        const hit = await findOverdueRoom({ roomIds: [b.roomId], excludeBookingId: b.id, propertyId });
        if (hit) problems.push({ bookingId: b.id, guest: b.guest, message: leaveMessage(hit) });
      }
      // what each move costs (helpers/roomTransferCharge.js), worked out before any booking changes room
      const quotes = new Map();
      for (const b of moving) {
        quotes.set(Number(b.id), await quoteRoomTransfer({ bookingId: b.id, newRoomId: b.newRoomId, transferDate: new Date(), propertyId }));
      }
      const summary = moving.map((b) => ({
        bookingId: b.id,
        guest: b.guest,
        status: b.status,
        fromRoomId: b.roomId,
        fromRoom: b.roomNumber,
        toRoomId: b.newRoomId,
        toRoom: rooms.get(Number(b.newRoomId))?.ROOM_NUMBER ?? '?',
        checkIn: b.inDay,
        checkOut: b.outDay,
        price: quotes.get(Number(b.id)) ? (({ nights, oldRate, oldPart, newPart, suggestedNewPart, difference, rateNote }) =>
          ({ nights, oldRate, oldPart, newPart, suggestedNewPart, difference, rateNote }))(quotes.get(Number(b.id))) : null
      }));

      if (problems.length || dryRun) {
        await conn.rollback();
        return { success: !problems.length, moves: summary, problems };
      }

      for (const b of moving) {
        await conn.query(
          'UPDATE booking SET ROOM_ID = ?, TRANSFER = 1, TRANSFER_FROM = ?, EDITED_BY = ?, EDITED_DT = NOW() WHERE IDNo = ?',
          [b.newRoomId, b.roomId, userId, b.id]
        );
        // the log first: the price step writes the move's prices a night on it
        await conn.query(
          'INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY) VALUES (?, ?, ?, NOW(), ?)',
          [b.id, b.roomId, b.newRoomId, userId]
        );
        await addRoomTransferLine(conn, { quote: quotes.get(Number(b.id)), newPart: priceWanted.get(Number(b.id)), userId });
      }
      // guests who are checked in take their room status with them: the room they are in = Occupied, a room they left = Cleaning
      const touched = [...new Set(moving.filter((b) => b.status === 'check-In').flatMap((b) => [b.roomId, b.newRoomId]))].filter(Boolean);
      let beforeStatus = new Map();
      if (touched.length) {
        const [before] = await conn.query('SELECT IDNo, ROOM_NUMBER, ROOM_STATUS, PROPERTY_ID FROM room WHERE IDNo IN (?)', [touched]);
        beforeStatus = new Map(before.map((r) => [r.IDNo, r]));
        await conn.query(
          `UPDATE room r SET r.ROOM_STATUS = CASE
             WHEN EXISTS (SELECT 1 FROM booking b WHERE b.ROOM_ID = r.IDNo AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.BOOKING_STATUS = 'check-In') THEN 2
             WHEN r.ROOM_STATUS IN ('3', '5') THEN r.ROOM_STATUS
             ELSE 4
           END
           WHERE r.IDNo IN (?)`,
          [touched]
        );
      }

      await conn.commit();
      // every room status this changed goes in the Activity Log (after the commit, so only what really happened)
      if (touched.length) {
        try {
          const [after] = await pool.promise().query('SELECT IDNo, ROOM_STATUS FROM room WHERE IDNo IN (?)', [touched]);
          const names = { 1: 'Available', 2: 'Occupied', 3: 'Out of order', 4: 'Cleaning', 5: 'Tenant' };
          for (const now of after) {
            const was = beforeStatus.get(now.IDNo);
            if (!was || Number(was.ROOM_STATUS) === Number(now.ROOM_STATUS)) continue;
            const guest = moving.find((b) => b.status === 'check-In' && (b.newRoomId === now.IDNo || b.roomId === now.IDNo));
            await ActivityLogModel.log({
              module: 'room', action: 'ROOM_STATUS_UPDATE', bookingId: guest ? guest.id : null, userId: Number(userId) || null, propertyId: was.PROPERTY_ID,
              description: `Room status changed — Room ${was.ROOM_NUMBER}: ${names[Number(was.ROOM_STATUS)]} → ${names[Number(now.ROOM_STATUS)]}${guest ? ` · ${guest.guest} · Booking #${guest.id}` : ''} (Move Rooms tool)`,
              newData: { room: was.ROOM_NUMBER, from: names[Number(was.ROOM_STATUS)], to: names[Number(now.ROOM_STATUS)], via: 'Move Rooms tool' }
            });
          }
        } catch (error) {
          console.warn('Move Rooms: room status log skipped:', error.message);
        }
      }
      return { success: true, moves: summary, problems: [] };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }
}

// Edit Booking of a checked-in guest: the stay as it will be saved (room, days, check-in / late check-out) must fit in its room by the
// same rules as Move room - no other booking in the way, Early Check-In / Late Check-Out next to it, Out of order / Tenant, blocked rooms.
// Returns the messages of what is in the way ([] = fine).
RoomMoveModel.checkEditedStay = async function ({ bookingId, roomId, inDay, outDay, checkInStatus, lateCheckout, propertyId }) {
  const q = (sql, params) => pool.promise().query(sql, params).then(([rows]) => rows);
  const [me] = await q(
    `SELECT ${BOOKING_COLUMNS} FROM booking b
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      WHERE b.IDNo = ? AND b.ACTIVE = 1`, [bookingId]);
  if (!me) return ['This booking no longer exists.'];
  const stay = { ...me, newRoomId: Number(roomId), inDay, outDay, checkInStatus: Number(checkInStatus), lateCheckout: Number(lateCheckout) || 0 };
  const roomRows = await q('SELECT IDNo, ROOM_NUMBER, ROOM_STATUS, PROPERTY_ID, ACTIVE FROM room WHERE IDNo = ?', [roomId]);
  const staying = await q(
    `SELECT ${BOOKING_COLUMNS} FROM booking b
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      WHERE b.ROOM_ID = ? AND b.IDNo <> ? AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0
        AND LOWER(COALESCE(b.BOOKING_STATUS, '')) NOT IN ('cancelled', 'canceled', 'void', 'no-show')`,
    [roomId, bookingId]);
  // a room the guest stays in is not "Out of order" for them (a room set Out of order while they are in it)
  const rooms = new Map(roomRows.map((r) => [Number(r.IDNo), Number(r.IDNo) === Number(me.roomId) ? { ...r, ROOM_STATUS: '2' } : r]));
  const problems = findProblems([stay], staying, rooms, propertyId, await notifiesProperty(propertyId));
  return problems.map((p) => p.message);
};

// Dashboard "Move room": which of roomIds the booking can move to, keeping its own days - the same rules as Move Rooms and as
// Edit (nights by day, Early Check-In / Late Check-Out next to it, Out of order / Tenant, blocked rooms), so a room offered in
// one is offered in the other. Returns Map roomId -> problems ([] = fits).
// stay: Edit Booking's room list - the days / Check-In status / Late Check-Out as they are in the form, not yet saved.
RoomMoveModel.checkRoomsFor = async function ({ bookingId, roomIds, propertyId, stay = null }) {
  const result = new Map();
  if (!roomIds.length) return result;
  const q = (sql, params) => pool.promise().query(sql, params).then(([rows]) => rows);
  const [me] = await q(
    `SELECT ${BOOKING_COLUMNS} FROM booking b
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      WHERE b.IDNo = ? AND b.ACTIVE = 1`, [bookingId]);
  if (!me) {
    roomIds.forEach((id) => result.set(Number(id), ['This booking no longer exists.']));
    return result;
  }
  const roomRows = await q('SELECT IDNo, ROOM_NUMBER, ROOM_STATUS, PROPERTY_ID, ACTIVE FROM room WHERE IDNo IN (?)', [roomIds]);
  const staying = await q(
    `SELECT ${BOOKING_COLUMNS} FROM booking b
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      WHERE b.ROOM_ID IN (?) AND b.IDNo <> ? AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0
        AND LOWER(COALESCE(b.BOOKING_STATUS, '')) NOT IN ('cancelled', 'canceled', 'void', 'no-show')`,
    [roomIds, bookingId]);
  // a room the guest stays in is not "Out of order" for them (as in checkEditedStay)
  const rooms = new Map(roomRows.map((r) => [Number(r.IDNo), Number(r.IDNo) === Number(me.roomId) ? { ...r, ROOM_STATUS: '2' } : r]));
  const missedOn = await notifiesProperty(propertyId);
  const base = stay ? {
    ...me,
    // a booking Edit can open that is not reserved / checked in is checked as a reservation
    status: MOVABLE.includes(me.status) ? me.status : 'pending',
    inDay: stay.inDay || me.inDay,
    outDay: stay.outDay || me.outDay,
    checkInStatus: stay.checkInStatus === undefined || stay.checkInStatus === '' ? me.checkInStatus : Number(stay.checkInStatus),
    lateCheckout: stay.lateCheckout === undefined || stay.lateCheckout === '' ? me.lateCheckout : Number(stay.lateCheckout)
  } : me;
  roomIds.forEach((id) => {
    const problems = findProblems([{ ...base, newRoomId: Number(id) }], staying, rooms, propertyId, missedOn);
    result.set(Number(id), problems.map((p) => p.message));
  });
  return result;
};

module.exports = RoomMoveModel;
module.exports.findProblems = findProblems;
