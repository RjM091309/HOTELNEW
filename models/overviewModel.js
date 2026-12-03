// Numbers for the multi-property Dashboard (one card per property): reservations of today, housekeeping,
// check-ins of the last 7 days and the money received. Everything is scoped by PROPERTY_ID.
const fs = require('fs');
const path = require('path');
const { queryDatabasePromise } = require('../config/database');
const { notOverdueGuestSql, listMissed } = require('../helpers/overdueRooms');
const PaymentsModel = require('./paymentsModel');
const CreditModel = require('./creditModel');

// The hotel day rolls over at 6 AM (same rule as the calendar / check-in): 2 AM still belongs to the day before.
const HOTEL_DAY = 'DATE(DATE_SUB(NOW(), INTERVAL 6 HOUR))';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const num = (v) => Number(v) || 0;

// What a room is RIGHT NOW. Occupied means a guest is checked in to it - the same guests the Calendar shows as Occupied - so a room
// whose stored status says Occupied but has nobody checked in is shown as clean, and a room with a checked-in guest is Occupied
// (an Out of order or Tenant room keeps that status).
const roomNow = (r) => `(CASE
    WHEN EXISTS (SELECT 1 FROM booking g WHERE g.ROOM_ID = ${r}.IDNo AND g.ACTIVE = 1 AND COALESCE(g.IS_CANCELLED, 0) = 0 AND g.BOOKING_STATUS = 'check-In')
         AND ${r}.ROOM_STATUS NOT IN (3, 5) THEN 2
    WHEN ${r}.ROOM_STATUS = 2 THEN 1
    ELSE ${r}.ROOM_STATUS END)`;

class OverviewModel {
  static async getPropertyOverview(propertyId) {
    const live = `b.ACTIVE = 1 AND b.PROPERTY_ID = ? AND COALESCE(b.IS_CANCELLED, 0) = 0`;

    const [rooms] = await queryDatabasePromise(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(x.now = 1 OR (x.now = 2 AND x.od = 1)), 0) AS available,   -- a guest past the check-out day does not hold the room: available
              COALESCE(SUM(x.now = 2 AND x.od = 0), 0) AS occupied,   -- a guest past the check-out day is not "occupied today"
              COALESCE(SUM(x.od = 1), 0) AS overdue,
              COALESCE(SUM(x.now = 3), 0) AS outOfOrder,
              COALESCE(SUM(x.now = 4), 0) AS dirty
         FROM (SELECT ${roomNow('r')} AS now, (NOT ${notOverdueGuestSql('r')}) AS od FROM room r WHERE r.ACTIVE = 1 AND r.PROPERTY_ID = ?) x`,
      [propertyId]
    );

    // Arrivals of today: still to check in (reserved for today - a reservation whose day has passed is not an arrival) + already checked in today.
    const [arrivals] = await queryDatabasePromise(
      `SELECT COALESCE(SUM(b.BOOKING_STATUS = 'pending' AND DATE(b.CHECK_IN_DATE) = ${HOTEL_DAY}), 0) AS expected,
              COALESCE(SUM(b.BOOKING_STATUS IN ('check-In', 'check-Out') AND DATE(COALESCE(b.ACTUAL_CHECK_IN_DT, b.CHECK_IN_DATE)) = ${HOTEL_DAY}), 0) AS done
         FROM booking b WHERE ${live}`,
      [propertyId]
    );

    // Departures of today: still in-house and due TODAY (the ones past their check-out day are not counted here: they are "need to check out")
    // + already checked out today.
    const [departures] = await queryDatabasePromise(
      `SELECT COALESCE(SUM(b.BOOKING_STATUS = 'check-In' AND DATE(b.CHECK_OUT_DATE) = ${HOTEL_DAY}), 0) AS expected,
              COALESCE(SUM(b.BOOKING_STATUS = 'check-Out' AND DATE(COALESCE(b.ACTUAL_CHECK_OUT_DT, b.CHECK_OUT_DATE)) = ${HOTEL_DAY}), 0) AS done
         FROM booking b WHERE ${live}`,
      [propertyId]
    );

    // Check-ins per day, last 7 hotel days (today included) + what is still expected today.
    const weekRows = await queryDatabasePromise(
      `SELECT DATE_FORMAT(DATE(COALESCE(b.ACTUAL_CHECK_IN_DT, b.CHECK_IN_DATE)), '%Y-%m-%d') AS d, COUNT(*) AS n
         FROM booking b
        WHERE ${live} AND b.BOOKING_STATUS IN ('check-In', 'check-Out')
          AND DATE(COALESCE(b.ACTUAL_CHECK_IN_DT, b.CHECK_IN_DATE)) BETWEEN DATE_SUB(${HOTEL_DAY}, INTERVAL 6 DAY) AND ${HOTEL_DAY}
        GROUP BY d`,
      [propertyId]
    );
    const [{ today: hotelToday }] = await queryDatabasePromise(`SELECT DATE_FORMAT(${HOTEL_DAY}, '%Y-%m-%d') AS today`);
    const byDay = new Map(weekRows.map((r) => [r.d, num(r.n)]));
    const base = new Date(`${hotelToday}T12:00:00`);
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base.getTime() - i * 86400000);
      const key = ymd(d);
      week.push({
        date: key,
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        short: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        count: byDay.get(key) || 0,
        expected: i === 0 ? num(arrivals.expected) : 0,
        isToday: i === 0
      });
    }

    // Money received (credit that is not paid yet is NOT counted: see PaymentsModel.salesSummary) and the credit still to collect.
    const now = new Date();
    const todayStr = ymd(now);
    const weekStart = ymd(new Date(now.getTime() - 6 * 86400000));
    const monthStart = `${todayStr.slice(0, 8)}01`;
    let revenueToday = 0;
    let revenueMonth = 0;
    try {
      const s = await PaymentsModel.salesSummary(todayStr, weekStart, monthStart, propertyId);
      revenueToday = num(s.daily && s.daily.dailyPaid);
      revenueMonth = num(s.monthly && s.monthly.monthlyPaid);
    } catch (e) { /* the card still shows the rest */ }
    let creditOutstanding = 0;
    try { creditOutstanding = num(await CreditModel.totalOutstandingCredit(propertyId)); } catch (e) { /* ignore */ }

    const total = num(rooms.total);
    const occupied = num(rooms.occupied);
    const overdue = num(rooms.overdue);
    let missed = 0;   // reservations whose arrival day passed without a check-in (only for the properties that have this restriction)
    try { missed = (await listMissed(propertyId)).length; } catch (e) { /* the tile still shows the rest */ }
    return {
      rooms: { total, available: num(rooms.available), occupied, dirty: num(rooms.dirty), outOfOrder: num(rooms.outOfOrder), occupancyPct: total ? Math.round((occupied / total) * 100) : 0 },
      reservation: {
        occupied,
        missed,    // reservations never checked in (late arrival / no-show)
        overdue,   // guests still checked in past their check-out day (not in "occupied"; their rooms are blocked)
        // total = still to come today (like KGrand): a guest who checked in is counted under Occupied, not again here.
        // done = already in / out today, planned = both together (for the progress bar)
        checkIn: { total: num(arrivals.expected), done: num(arrivals.done), planned: num(arrivals.expected) + num(arrivals.done) },
        checkOut: { total: num(departures.expected), done: num(departures.done), planned: num(departures.expected) + num(departures.done) }
      },
      housekeeping: { available: num(rooms.available), dirty: num(rooms.dirty), outOfOrder: num(rooms.outOfOrder) },
      week,
      revenue: { today: revenueToday, month: revenueMonth, credit: creditOutstanding },
      updatedAt: new Date().toISOString()
    };
  }

  // The rooms of a property as the 3D building draws them: status (1 clean, 2 occupied, 3 out of order, 4 dirty), who is in the room,
  // and whether a guest arrives / leaves today (leaving = the check-out day is TODAY; a guest past it is `overdue`, not leaving). bookingId = the stay in the room now, or the arrival of today.
  static async buildingRooms(propertyId) {
    const live = `b.ROOM_ID = r.IDNo AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0`;
    const rows = await queryDatabasePromise(
      `SELECT r.IDNo AS id, r.ROOM_NUMBER AS no, ${roomNow('r')} AS status, (NOT ${notOverdueGuestSql('r')}) AS overdue,
              (SELECT b.IDNo FROM booking b WHERE ${live} AND b.BOOKING_STATUS = 'check-In' ORDER BY b.IDNo DESC LIMIT 1) AS stayId,
              (SELECT c.NAME FROM booking b JOIN customer c ON c.IDNo = b.CUSTOMER_ID WHERE ${live} AND b.BOOKING_STATUS = 'check-In' ORDER BY b.IDNo DESC LIMIT 1) AS guest,
              (SELECT DATE(b.CHECK_OUT_DATE) = ${HOTEL_DAY} FROM booking b WHERE ${live} AND b.BOOKING_STATUS = 'check-In' ORDER BY b.IDNo DESC LIMIT 1) AS leaving,
              (SELECT b.IDNo FROM booking b WHERE ${live} AND b.BOOKING_STATUS = 'pending' AND DATE(b.CHECK_IN_DATE) = ${HOTEL_DAY} ORDER BY b.CHECK_IN_DATE DESC, b.IDNo DESC LIMIT 1) AS arrivalId,
              /* the arrival's Check-In Status: 1 = regular, 0 = late, 2 = early (a manual choice on the booking, not a clock time) */
              (SELECT COALESCE(b.CHECK_IN_STATUS, 1) FROM booking b WHERE ${live} AND b.BOOKING_STATUS = 'pending' AND DATE(b.CHECK_IN_DATE) = ${HOTEL_DAY} ORDER BY b.CHECK_IN_DATE DESC, b.IDNo DESC LIMIT 1) AS arrivalCiStatus
              /* who arrives today (the Housekeeping view lists the arrivals with their room ready or not) */
              , (SELECT c.NAME FROM booking b JOIN customer c ON c.IDNo = b.CUSTOMER_ID WHERE ${live} AND b.BOOKING_STATUS = 'pending' AND DATE(b.CHECK_IN_DATE) = ${HOTEL_DAY} ORDER BY b.CHECK_IN_DATE DESC, b.IDNo DESC LIMIT 1) AS arrivalGuest
              /* a late check-out is the booking's Check-Out Status (Late) OR the Late Check-Out service (72) added in Extra Services: either one counts */
              , (SELECT CASE WHEN COALESCE(b.LATE_CHECKOUT, 0) = 1 OR EXISTS (SELECT 1 FROM booking_service s WHERE s.BOOKING_ID = b.IDNo AND s.SERVICE_ID = 72 AND s.ACTIVE = 1) THEN 1 ELSE 0 END
                   FROM booking b WHERE ${live} AND b.BOOKING_STATUS = 'check-In' ORDER BY b.IDNo DESC LIMIT 1) AS lateOut
              , t.NAME AS typeName, t.DESCRIPTION AS typeDesc
              /* a housekeeper accepted the room in the Housekeeping app: "Cleaning · who" until it is marked clean */
              , COALESCE((SELECT c.NAME FROM room_cleaning c WHERE c.ROOM_ID = r.IDNo AND r.ROOM_STATUS = '4' LIMIT 1),
                         /* or a make-up-room request (MUR) a housekeeper took */
                         (SELECT q.ACCEPTED_BY_NAME FROM room_request q WHERE q.ROOM_ID = r.IDNo AND q.REQUEST_TYPE = 'MUR' AND q.STATUS = 'accepted' ORDER BY q.ACCEPTED_DT DESC LIMIT 1)) AS cleaningBy
         FROM room r LEFT JOIN room_type t ON t.IDNo = r.ROOM_TYPE_ID WHERE r.ACTIVE = 1 AND r.PROPERTY_ID = ? ORDER BY r.ROOM_NUMBER`, [propertyId]);
    // beds: 1 or 2, from the room type ("2 King VIP" -> 2, "1 Queen VIP" / "King Bedroom" -> 1; the description "VIP room, 2 king beds" is read too).
    // "Twin" in the name or description is 2 beds too (Main Stay's "Queen Bedroom" is described as "Twin Bedroom").
    const bedsOf = (name, desc) => {
      if (/\btwin\b/i.test(String(name || '') + ' ' + String(desc || ''))) return 2;
      const m = /^\s*(\d)/.exec(String(name || '')) || /(\d)\s*(?:king|queen|single|double)?\s*beds?/i.exec(String(desc || ''));
      return m && parseInt(m[1], 10) >= 2 ? 2 : 1;
    };
    // the rooms with a reservation never checked in (to check in or cancel): the Dashboard's "Need to update" lights them up
    let missedRooms = new Set();
    try { missedRooms = new Set((await listMissed(propertyId)).map((m) => String(m.roomId))); } catch (e) { /* the building still shows the rest */ }
    return rows.map((r) => ({
      no: String(r.no), status: String(r.status), overdue: !!Number(r.overdue), missed: missedRooms.has(String(r.id)), guest: r.guest || '',
      bookingId: r.stayId || r.arrivalId || null, leaving: !!r.leaving, late: !!r.leaving && Number(r.lateOut) === 1, arriving: !!r.arrivalId, arrivingLate: !!r.arrivalId && Number(r.arrivalCiStatus) === 0, arrivingEarly: !!r.arrivalId && Number(r.arrivalCiStatus) === 2, arrivalGuest: r.arrivalId ? (r.arrivalGuest || '') : '', type: r.typeName || '',
      beds: bedsOf(r.typeName, r.typeDesc),
      vip: /vip/i.test(String(r.typeName || '') + ' ' + String(r.typeDesc || '')),
      cleaningBy: r.cleaningBy || ''
    }));
  }

  // The building as it is PLANNED for a later hotel day (the date picker of the dashboard), from the bookings only: who stays over, who leaves
  // on that date (every guest is taken to leave on his check-out date), who arrives, and the back-to-back rooms. Nothing can be said about dirty
  // rooms that far ahead, so they show as clean; out-of-order rooms stay out of order. A past day or today gives today's real building.
  static async buildingRoomsOn(propertyId, day) {
    const [{ today }] = await queryDatabasePromise(`SELECT DATE_FORMAT(${HOTEL_DAY}, '%Y-%m-%d') AS today`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) || day <= today) return OverviewModel.buildingRooms(propertyId);
    const rooms = await queryDatabasePromise(
      `SELECT r.IDNo AS id, r.ROOM_NUMBER AS no, r.ROOM_STATUS AS status, t.NAME AS typeName, t.DESCRIPTION AS typeDesc
         FROM room r LEFT JOIN room_type t ON t.IDNo = r.ROOM_TYPE_ID WHERE r.ACTIVE = 1 AND r.PROPERTY_ID = ? ORDER BY r.ROOM_NUMBER`, [propertyId]);
    const books = await queryDatabasePromise(
      `SELECT b.IDNo AS id, b.ROOM_ID AS roomId, c.NAME AS guest,
              DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d') AS inD, DATE_FORMAT(b.CHECK_OUT_DATE, '%Y-%m-%d') AS outD,
              COALESCE(b.CHECK_IN_STATUS, 1) AS ciStatus,
              CASE WHEN COALESCE(b.LATE_CHECKOUT, 0) = 1 OR EXISTS (SELECT 1 FROM booking_service s WHERE s.BOOKING_ID = b.IDNo AND s.SERVICE_ID = 72 AND s.ACTIVE = 1) THEN 1 ELSE 0 END AS lateOut
         FROM booking b LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
        WHERE b.PROPERTY_ID = ? AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.ROOM_ID IS NOT NULL
          AND b.BOOKING_STATUS IN ('pending', 'check-In')
          AND DATE(b.CHECK_IN_DATE) <= ? AND DATE(b.CHECK_OUT_DATE) >= ?`, [propertyId, day, day]);
    const by = {};
    books.forEach((b) => { (by[b.roomId] = by[b.roomId] || []).push(b); });
    const bedsOf = (name, desc) => {
      const m = /^\s*(\d)/.exec(String(name || '')) || /(\d)\s*(?:king|queen|single|double)?\s*beds?/i.exec(String(desc || ''));
      return m && parseInt(m[1], 10) >= 2 ? 2 : 1;
    };
    return rooms.map((r) => {
      const list = by[r.id] || [];
      const stay = list.find((b) => b.inD < day && b.outD > day);   // sleeps in the room that night, goes on after
      const leave = list.find((b) => b.inD < day && b.outD === day);   // leaves on that date
      const arrive = list.find((b) => b.inD === day && b.outD > day);   // arrives on that date
      const here = stay || leave;
      return {
        no: String(r.no), status: here ? '2' : (['3', '5'].includes(String(r.status)) ? String(r.status) : '1'),   // out of order and tenant units stay as they are guest: here ? (here.guest || '') : '',
        bookingId: (here || arrive) ? (here || arrive).id : null,
        leaving: !!leave, late: !!leave && Number(leave.lateOut) === 1,
        arriving: !!arrive, arrivingLate: !!arrive && Number(arrive.ciStatus) === 0,
        beds: bedsOf(r.typeName, r.typeDesc),
        vip: /vip/i.test(String(r.typeName || '') + ' ' + String(r.typeDesc || ''))
      };
    });
  }

  // The emblem of a property for its card: public/img/properties/<code>.png (a transparent PNG made for the dark cards).
  // Without one the card shows the property's icon.
  static logoOf(code) {
    try {
      const file = path.join(__dirname, '..', 'public', 'img', 'properties', `${code}.png`);
      if (fs.existsSync(file)) return `/img/properties/${code}.png?v=${Math.round(fs.statSync(file).mtimeMs)}`;
    } catch (e) { /* no logo */ }
    return '';
  }

  static async getAllProperties(properties) {
    const out = [];
    for (const p of properties) {
      let data = null;
      try {
        data = await OverviewModel.getPropertyOverview(p.IDNo);
        if (data && p.BUILDING_VIEW) data.building = await OverviewModel.buildingRooms(p.IDNo);   // this property's card shows its 3D building
      } catch (e) { console.error('Overview failed for property', p.CODE, e.message); }
      out.push({
        id: p.IDNo,
        code: p.CODE,
        name: p.NAME,
        displayName: p.DISPLAY_NAME || p.NAME,
        color: p.COLOR || '#4361ee',
        icon: p.ICON || 'fa-building',
        logo: OverviewModel.logoOf(p.CODE),
        data
      });
    }
    return out;
  }
}

module.exports = OverviewModel;
