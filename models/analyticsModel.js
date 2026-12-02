// The Analytics page (sidebar "Analytics", /telegram/settlement): the figures of the k-grand Management page, from this
// system's own data. Every figure reuses the query another page already shows, so the numbers agree across pages:
//   sales     - paymentsModel.getCollectedPayments / getCollectedReceipts (the Payments page's period card)
//   expenses  - the expenses table (the Expenses page)
//   bookings  - BookingModel.getBookingDataEnhanced (the Booking lists: totals, balances, status, channel, room type)
// Days are calendar days (as the Payments page's This Week / This Month); dates go out as yyyy-mm-dd in the server's time.
const { pool } = require('../config/database');
const BookingModel = require('./bookingModel');
const paymentsModel = require('./paymentsModel');

function ymd(d) {
  if (!d) return '';
  const x = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(x.getTime())) return '';
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
function hm(d) {
  const x = d instanceof Date ? d : new Date(d);
  return Number.isNaN(x.getTime()) ? '' : String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0');
}
const num = (v) => Number(v) || 0;
const between = (col) => `DATE(${col}) BETWEEN ? AND ?`;

const analyticsModel = {
  // What came in from `from` to `to` (both included): booking payments and standalone receipts, one line each.
  async sales(from, to, propertyId) {
    const dateSql = between;
    const [payments, receipts] = await Promise.all([
      paymentsModel.getCollectedPayments(dateSql, [from, to], propertyId),
      paymentsModel.getCollectedReceipts(dateSql, [from, to], propertyId)
    ]);
    const line = (r, kind) => ({
      kind,
      day: ymd(r.PAYMENT_DATE),
      time: hm(r.PAYMENT_DATE),
      amount: num(r.AMOUNT_PAID),
      method: String(r.PAYMENT_METHOD || '').toLowerCase() || 'other',
      guest: r.GUEST_NAME || '',
      room: r.ROOM_NUMBER == null ? '' : String(r.ROOM_NUMBER),
      code: r.CONFIRMATION_NUMBER || r.RECEIPT_NO || '',
      by: r.PROCESSED_BY_NAME || ''
    });
    return [...payments.map((r) => line(r, 'payment')), ...receipts.map((r) => line(r, 'receipt'))];
  },

  // The Expenses page's expenses from `from` to `to`.
  async expenses(from, to, propertyId) {
    const [rows] = await pool.promise().query(
      `SELECT e.IDNo, DATE_FORMAT(e.EXPENSE_DATE, '%Y-%m-%d') AS DAY, e.Group_Category AS MAIN_CATEGORY, e.Category AS SUB_CATEGORY,
              e.COMPANY_NAME, e.Description, e.Amount
         FROM expenses e
        WHERE e.ACTIVE = 1 AND e.PROPERTY_ID = ? AND DATE(e.EXPENSE_DATE) BETWEEN ? AND ?
        ORDER BY e.EXPENSE_DATE, e.IDNo`,
      [propertyId, from, to]
    );
    return rows.map((r) => ({
      id: r.IDNo,
      day: r.DAY,
      main: String(r.MAIN_CATEGORY || '').trim(),
      sub: String(r.SUB_CATEGORY || '').trim(),
      company: r.COMPANY_NAME || '',
      description: r.Description || '',
      amount: num(r.Amount)
    }));
  },

  // Group rooms of this property: the group's billing type, its main booking (the Booking lists' MIN(IDNo) of the active
  // rooms, which holds a one-bill group's money) and each room's own price, nights and discount.
  async groupRooms(propertyId) {
    const [rows] = await pool.promise().query(
      `SELECT b.IDNo, b.GROUP_BOOKING_ID, COALESCE(gb.BILLING_TYPE, 0) AS BILLING_TYPE,
              COALESCE(bill.ROOM_PRICE, 0) AS ROOM_PRICE, COALESCE(bill.QTY, 0) AS QTY, COALESCE(bill.DISCOUNT_AMOUNT, 0) AS DISCOUNT,
              (SELECT MIN(b2.IDNo) FROM booking b2 WHERE b2.GROUP_BOOKING_ID = b.GROUP_BOOKING_ID AND b2.ACTIVE = 1) AS MAIN_ID
         FROM booking b
         JOIN group_booking gb ON gb.IDNo = b.GROUP_BOOKING_ID
         LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
        WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ?`,
      [propertyId]
    );
    const byId = new Map();
    rows.forEach((r) => byId.set(Number(r.IDNo), r));
    return byId;
  },

  // Bookings as the Booking lists show them (totals, balances, status, channel, room type), and the bills still owed.
  // Only the bookings staying (or arriving) between `first` and `last` are sent; the bills owed are worked out here.
  async bookings(first, last, propertyId) {
    const [result, groupRooms] = await Promise.all([
      BookingModel.getBookingDataEnhanced({
        start: null, length: null, orderByColumn: 'b.ENCODED_DT', orderDirection: 'desc',
        dateCondition: '', channelCondition: '', groupCondition: '', propertyId
      }),
      analyticsModel.groupRooms(propertyId)
    ]);
    const all = (result.rows || []).map((r) => {
      const g = groupRooms.get(Number(r.BookingID)) || null;
      const billing = g ? Number(g.BILLING_TYPE) : null; // null: not in a group
      const isMain = Boolean(g && Number(g.MAIN_ID) === Number(r.BookingID));
      // A room's own revenue: its nights at its rate and its extensions, less its discount. In a one-bill group the other
      // rooms carry ROOM_CHARGE 0 (the main's holds the group's money), so each room is valued at its own price x nights
      // (the group ledger's share, and what the main row's group total adds up) and the discount comes off the main room's.
      const roomRevenue = billing === 1
        ? Math.max(0, num(g.ROOM_PRICE) * (num(g.QTY) || 1) - (isMain ? num(g.DISCOUNT) : 0)) + num(r.DEBUG_EXTENSIONS_COST)
        : num(r.DEBUG_ROOM_COST) + num(r.DEBUG_EXTENSIONS_COST) - num(r.DEBUG_DISCOUNT_AMOUNT);
      return {
        id: r.BookingID,
        code: r.CONFIRMATION_NUMBER || '',
        guest: r.NAME || '',
        room: r.ROOM_NUMBER == null ? '' : String(r.ROOM_NUMBER),
        roomType: r.ROOM_TYPE || 'Other',
        status: r.BookingStatus || '',
        channel: String(r.BOOKING_CHANNEL || '').trim().toLowerCase(),
        agency: r.AGENCY_NAME && r.AGENCY_NAME !== 'N/A' ? r.AGENCY_NAME : '',
        groupId: r.GROUP_BOOKING_ID || null,
        isMain,
        checkIn: ymd(r.CHECK_IN_DATE),
        checkOut: ymd(r.CHECK_OUT_DATE),
        roomRevenue,
        // The Booking lists show a one-bill group's total on its main row (0 on the others) but an individual-billing
        // group's total on every row: kept on its main row only here, so a group is counted once.
        total: billing === 0 && !isMain ? 0 : num(r.TOTAL_COST),
        balance: num(r.BALANCE),
        cancelled: Number(r.IS_CANCELLED) === 1
      };
    });
    return {
      bookings: all.filter((b) => b.checkIn && b.checkIn <= last && b.checkOut >= first),
      unpaid: unpaidBills(all)
    };
  },

  // Bookings cancelled from `from` to `to` (by the day they were cancelled), as Booking > Cancelled lists them (a cancelled
  // booking is taken off the calendar: ACTIVE 0): the room value each had and the fee kept. A one-bill group's room is
  // valued at its own price x nights (its ROOM_CHARGE is 0, or the group's money when it was the main).
  async cancellations(from, to, propertyId) {
    const [rows] = await pool.promise().query(
      `SELECT b.IDNo, b.CONFIRMATION_NUMBER, c.NAME AS GUEST_NAME, r.ROOM_NUMBER, b.CANCELLED_AT,
              COALESCE(gb.BILLING_TYPE, 0) = 1 AS MASTER,
              COALESCE(bill.ROOM_CHARGE, 0) * COALESCE(bill.QTY, 1) AS CHARGE_VALUE,
              COALESCE(bill.ROOM_PRICE, 0) * COALESCE(bill.QTY, 1) AS PRICE_VALUE,
              COALESCE(bill.DISCOUNT_AMOUNT, 0) AS DISCOUNT, COALESCE(bill.CANCELLATION_PENALTY, 0) AS PENALTY
         FROM booking b
         LEFT JOIN group_booking gb ON gb.IDNo = b.GROUP_BOOKING_ID
         LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
         LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
         LEFT JOIN room r ON r.IDNo = b.ROOM_ID
        WHERE b.PROPERTY_ID = ? AND (b.BOOKING_STATUS = 'cancelled' OR b.IS_CANCELLED = 1)
          AND DATE(b.CANCELLED_AT) BETWEEN ? AND ?
        ORDER BY b.CANCELLED_AT`,
      [propertyId, from, to]
    );
    return rows.map((r) => {
      const master = Number(r.MASTER) === 1;
      const value = master ? num(r.PRICE_VALUE) : num(r.CHARGE_VALUE);
      return {
        id: r.IDNo,
        code: r.CONFIRMATION_NUMBER || '',
        guest: r.GUEST_NAME || '',
        room: r.ROOM_NUMBER == null ? '' : String(r.ROOM_NUMBER),
        day: ymd(r.CANCELLED_AT),
        lost: master ? value : Math.max(0, value - Math.min(num(r.DISCOUNT), value)),
        kept: num(r.PENALTY)
      };
    });
  },

  // Rooms of this property (for occupancy), and the ones that cannot be sold: Out of order (3) and Tenant (5, rented out).
  async rooms(propertyId) {
    const [rows] = await pool.promise().query('SELECT ROOM_NUMBER, ROOM_STATUS FROM room WHERE ACTIVE = 1 AND PROPERTY_ID = ?', [propertyId]);
    return {
      total: rows.length,
      closed: rows.filter((r) => ['3', '5'].includes(String(r.ROOM_STATUS))).map((r) => String(r.ROOM_NUMBER))
    };
  }
};

// Bills still owed by guests in house or gone (money to collect): one line per single booking, and one per group as soon as
// one of its rooms (not cancelled, not a maintenance block) is in house or has left. A group's line is its whole bill: the
// balance on its main row (a one-bill group keeps it there; an individual-billing group repeats it on every row).
function unpaidBills(all) {
  const owing = (s) => s === 'check-In' || s === 'check-Out';
  const lines = [];
  const groups = new Map();
  all.forEach((b) => {
    if (b.groupId) {
      if (!groups.has(b.groupId)) groups.set(b.groupId, []);
      groups.get(b.groupId).push(b);
    } else if (!b.cancelled && owing(b.status) && b.balance > 0.5) {
      lines.push({ id: b.id, code: b.code, guest: b.guest, room: b.room, checkIn: b.checkIn, checkOut: b.checkOut, status: b.status, balance: b.balance });
    }
  });
  groups.forEach((rows) => {
    const liveRooms = rows.filter((x) => !x.cancelled && x.status !== 'maintenance');
    if (!liveRooms.some((x) => owing(x.status))) return;
    const main = rows.find((x) => x.isMain) || rows.reduce((m, x) => (Number(x.id) < Number(m.id) ? x : m));
    if (!(main.balance > 0.5)) return;
    const ins = liveRooms.map((x) => x.checkIn).filter(Boolean).sort();
    const outs = liveRooms.map((x) => x.checkOut).filter(Boolean).sort();
    lines.push({
      id: main.id,
      code: main.code,
      guest: main.guest,
      room: liveRooms.length + ' room' + (liveRooms.length === 1 ? '' : 's'),
      checkIn: ins[0] || main.checkIn,
      checkOut: outs[outs.length - 1] || main.checkOut,
      status: liveRooms.some((x) => x.status === 'check-In') ? 'check-In' : 'check-Out',
      balance: main.balance
    });
  });
  return lines.sort((a, b) => b.balance - a.balance);
}

analyticsModel.ymd = ymd;
module.exports = analyticsModel;
