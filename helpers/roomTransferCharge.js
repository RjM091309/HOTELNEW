// Moving a booking to another room (Calendar drag, Dashboard "Transfer room", Move Rooms): the price difference.
//
// The room price itself changes: billing.ROOM_PRICE / ROOM_CHARGE (x QTY, used by every total) become the stay's new price a
// night (the average when only the last nights moved), and billing.NIGHT_RATES keeps each night's own price. The move's
// prices a night are kept in room_transfer_logs.OLD_PRICE / NEW_PRICE.
//
// Older stays (moved before this change) carry the difference as their own line instead; they keep doing so, so their
// totals stay right:
//
//   booking_service: SERVICE_ID = -1, CUSTOM_NAME 'Room transfer 101 → 205', QTY = the nights it covers,
//                    TOTAL_COST = (price of the remaining nights in the new room) - (what those nights cost before the move)
//
// "What those nights cost before the move" = ROOM_PRICE x nights + the share of every earlier transfer line for them, so a
// second move (A -> B -> C) is priced from room B, not from room A again.
//
//   more expensive room -> a positive, unpaid line: the guest has a balance to pay
//   cheaper room        -> a negative line (STATUS 'paid': there is nothing to collect on it): the total goes down, and money
//                          already paid above the new total shows as change
//   same price          -> no line
//
// quoteRoomTransfer() suggests the new room's price from the guest's own price: the same for the same room type, and moved by
// the Room Rates difference between the two room types otherwise (same rate category, breakfast, weekday/weekend and season
// per night), so a manual / OTA / discounted price keeps its deal. Staff can change it before confirming, and the transfer
// saves what they confirmed.

const { queryDatabasePromise } = require('../config/database');
const { savedNightRates, nightRatesToSave } = require('../utils/bookedNightRates');
const RoomRatesModel = require('../models/roomRatesModel');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dayOnly = (d) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()); };
const nightsBetween = (from, to) => Math.max(Math.round((dayOnly(to) - dayOnly(from)) / 86400000), 0);

// the Room Rates categories offered in the Move room window (same names as Add Booking's "Room Rate"); custom_N get their
// own label from rate_category
const RATE_LABELS = {
  walk_in: 'Walk-in', agency: 'Agency', contracted: 'Contracted', tenant: 'Tenant (15%)', vip: 'VIP (20%)',
  employee: 'Employee (30%)', senior_special: 'Senior / Special 20%'
};

// the Room Rates category a booking was priced with (Add Booking's "Room Rate" choice, kept in BOOKING_CHANNEL)
function rateCategoryOf(booking) {
  if (Number(booking.IS_CONTRACTED_RATE) === 1) return 'contracted';
  const ch = String(booking.BOOKING_CHANNEL || '').trim().toLowerCase();
  if (/^custom_\d+$/.test(ch)) return ch;
  if (ch.includes('agency')) return 'agency';
  if (ch.includes('tenant')) return 'tenant';
  if (ch.includes('vip')) return 'vip';
  if (ch.includes('employee')) return 'employee';
  if (ch.includes('senior') || ch.includes('special')) return 'senior_special';
  return 'walk_in';
}

async function loadBooking(bookingId, conn) {
  const rows = await queryDatabasePromise(
    `SELECT b.IDNo, b.ROOM_ID, b.CHECK_IN_DATE, b.CHECK_OUT_DATE, b.BOOKING_STATUS, b.BOOKING_CHANNEL, b.IS_CONTRACTED_RATE,
            b.PROPERTY_ID, b.GROUP_BOOKING_ID, r.ROOM_NUMBER, r.ROOM_TYPE_ID, bill.ROOM_PRICE, bill.ROOM_CHARGE, bill.QTY,
            bill.NIGHT_RATES, bill.CANCELLATION_PENALTY, bill.RESERVATION_FEE, bill.DISCOUNT_AMOUNT
       FROM booking b
       JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
      WHERE b.IDNo = ? AND b.ACTIVE = 1
      LIMIT 1`,
    [bookingId], conn
  );
  return rows[0] || null;
}

// What moving `bookingId` into `newRoomId` on `transferDate` costs. Read only.
// checkIn / checkOut: the stay's new dates when the move also changes them (a Calendar drag to another room and other
// days); left out, the booking's own dates are used.
// Returns null when the booking or the room is not found (or belongs to another property).
async function quoteRoomTransfer({ bookingId, newRoomId, transferDate, propertyId, checkIn = null, checkOut = null, conn = null }) {
  const booking = await loadBooking(bookingId, conn);
  if (!booking || (propertyId && Number(booking.PROPERTY_ID) !== Number(propertyId))) return null;
  const validDate = (d) => d && !Number.isNaN(new Date(d).getTime());
  if (validDate(checkIn)) booking.CHECK_IN_DATE = checkIn;
  if (validDate(checkOut)) booking.CHECK_OUT_DATE = checkOut;
  const roomRows = await queryDatabasePromise(
    'SELECT IDNo, ROOM_NUMBER, ROOM_TYPE_ID, PROPERTY_ID FROM room WHERE IDNo = ? AND ACTIVE = 1',
    [newRoomId], conn
  );
  const newRoom = roomRows[0];
  if (!newRoom || Number(newRoom.PROPERTY_ID) !== Number(booking.PROPERTY_ID)) return null;

  // the nights from the move (or the check-in, for a guest not here yet) to the check-out are spent in the new room
  const moveDay = dayOnly(transferDate || new Date());
  const from = moveDay > dayOnly(booking.CHECK_IN_DATE) ? moveDay : dayOnly(booking.CHECK_IN_DATE);
  const to = dayOnly(booking.CHECK_OUT_DATE);
  const nights = nightsBetween(from, to);
  // earlier moves of this stay: each line covers the last QTY nights, so its share of these nights is TOTAL_COST x n / QTY
  const earlier = await queryDatabasePromise(
    `SELECT TOTAL_COST, QTY FROM booking_service
      WHERE BOOKING_ID = ? AND SERVICE_ID = -1 AND ACTIVE = 1 AND CUSTOM_NAME LIKE 'Room transfer %'`,
    [booking.IDNo], conn
  );
  let earlierShare = 0;
  for (const line of earlier) {
    const covered = Math.max(Number(line.QTY) || 0, 1);
    earlierShare += (Number(line.TOTAL_COST) || 0) * Math.min(nights, covered) / covered;
  }
  // the nights' own prices when the bill keeps them (an earlier move, weekend prices...), else the price a night
  // the stay's nights as billed now: the bill's nights (their own prices when kept), then each extension's nights
  const extensions = await queryDatabasePromise(
    'SELECT IDNo, QTY, COST FROM booking_extension WHERE BOOKING_ID = ? AND ACTIVE = 1 ORDER BY EXTEND_DATE, IDNo',
    [booking.IDNo], conn);
  const stay = stayNightPrices(booking, extensions);
  const pricedNow = nights <= stay.length
    ? stay.slice(stay.length - nights).reduce((t, p) => t + p, 0)
    : round2(booking.ROOM_PRICE) * nights;
  const oldPart = round2(pricedNow + earlierShare);
  const oldRate = nights > 0 ? round2(oldPart / nights) : round2(booking.ROOM_PRICE);

  // The suggestion starts from what THIS guest pays (manual price, OTA, discount...) in the room the stay STARTED in (the
  // billing's ROOM_PRICE), never from a list price on its own, and never from an earlier move's price:
  //   same room type as now            -> the price paid now (kept)
  //   same room type as the first room -> the first room's price (moving back cancels the earlier move's difference)
  //   another type, Room Rates         -> that price x (new type's rate / first type's rate) for these nights. When the
  //                                       guest pays exactly the Room Rates price, that is the new type's Room Rates price.
  //   no Room Rates for a type         -> the price paid now for these nights; staff type the new one
  // Staff can always change it before confirming.
  const [firstMove] = await queryDatabasePromise(
    `SELECT r.ROOM_TYPE_ID, r.ROOM_NUMBER, t.OLD_PRICE FROM room_transfer_logs t JOIN room r ON r.IDNo = t.OLD_ROOM_ID
      WHERE t.BOOKING_ID = ? ORDER BY t.TRANSFER_DATE ASC, t.IDNo ASC LIMIT 1`,
    [booking.IDNo], conn
  );
  // the first room's price a night: kept by the first move (OLD_PRICE); an older stay still has it in ROOM_PRICE
  const basePart = round2((firstMove && firstMove.OLD_PRICE != null ? Number(firstMove.OLD_PRICE) : round2(booking.ROOM_PRICE)) * nights);
  const firstTypeId = firstMove && (earlier.length || firstMove.OLD_PRICE != null) ? firstMove.ROOM_TYPE_ID : booking.ROOM_TYPE_ID;
  let suggestedNewPart = oldPart;
  let rateNote = 'Same price kept: change it if room ' + newRoom.ROOM_NUMBER + ' costs more or less';
  if (nights > 0 && newRoom.ROOM_TYPE_ID && Number(newRoom.ROOM_TYPE_ID) === Number(booking.ROOM_TYPE_ID)) {
    // same type as the room the guest is in now: the price paid now stays (a manual price set at an earlier move included)
    suggestedNewPart = oldPart;
    rateNote = 'Same room type as now: current price kept';
  } else if (nights > 0 && newRoom.ROOM_TYPE_ID && Number(newRoom.ROOM_TYPE_ID) === Number(firstTypeId)) {
    suggestedNewPart = basePart;
    rateNote = firstMove ? 'Same room type as the first room: its price' : 'Same room type: same price';
  } else if (nights > 0 && newRoom.ROOM_TYPE_ID && firstTypeId) {
    const category = rateCategoryOf(booking);
    const monthSeasonMap = await RoomRatesModel.getSeasonMonthMap(booking.PROPERTY_ID);
    // breakfast: the column of the first room's rates that matches what the guest pays (none / 1 / 2 persons)
    let breakfast = 'no';
    let oldList = null;
    for (const bf of ['no', 'one', 'two']) {
      const old = await RoomRatesModel.getStayTotalForRoomType({ startDate: from, endDate: to, roomTypeId: firstTypeId, category, breakfast: bf, monthSeasonMap });
      if (bf === 'no') oldList = old.total;
      if (old.total > 0 && Math.abs(round2(old.total) - basePart) < 0.01) { breakfast = bf; oldList = old.total; break; }
    }
    const newList = (await RoomRatesModel.getStayTotalForRoomType({ startDate: from, endDate: to, roomTypeId: newRoom.ROOM_TYPE_ID, category, breakfast, monthSeasonMap })).total;
    if (oldList > 0 && newList > 0) {
      const ratio = newList / oldList;
      // whole pesos a night, as every amount of the system is shown (public/js/money_round.js)
      suggestedNewPart = round2(Math.round(basePart * ratio / nights) * nights);
      const pct = Math.round((ratio - 1) * 100);
      rateNote = `Guest's price ${pct === 0 ? 'kept' : (pct > 0 ? '+' : '') + pct + '%'}: Room Rates difference between the room types (${category.replace('_', '-')}${breakfast !== 'no' ? ', breakfast ' + breakfast : ''})`;
    }
  }
  const newPart = suggestedNewPart;

  // Every Room Rate of the new room's type, priced for these nights, so staff can pick one in the Move room window instead
  // of the guest's own price (as Add Booking's "Room Rate" choice). Breakfast: the column the guest's price matches, if any.
  const rateOptions = [];
  if (nights > 0 && newRoom.ROOM_TYPE_ID) {
    const monthSeasonMap = await RoomRatesModel.getSeasonMonthMap(booking.PROPERTY_ID);
    let breakfast = 'no';
    if (firstTypeId) {
      for (const bf of ['no', 'one', 'two']) {
        const old = await RoomRatesModel.getStayTotalForRoomType({ startDate: from, endDate: to, roomTypeId: firstTypeId, category: rateCategoryOf(booking), breakfast: bf, monthSeasonMap });
        if (old.total > 0 && Math.abs(round2(old.total) - basePart) < 0.01) { breakfast = bf; break; }
      }
    }
    const cats = await queryDatabasePromise(
      `SELECT DISTINCT CATEGORY FROM room_rates
        WHERE ROOM_TYPE_ID = ? AND AMOUNT > 0 AND CATEGORY NOT LIKE 'long\\_term%'`,
      [newRoom.ROOM_TYPE_ID], conn
    );
    const customLabels = {};
    const customRows = await queryDatabasePromise(
      'SELECT IDNo, LABEL FROM rate_category WHERE PROPERTY_ID = ? AND ACTIVE = 1', [booking.PROPERTY_ID], conn);
    for (const c of customRows) customLabels[`custom_${c.IDNo}`] = c.LABEL;
    const order = Object.keys(RATE_LABELS);
    const keys = cats.map((c) => c.CATEGORY)
      .filter((k) => RATE_LABELS[k] || customLabels[k])
      .sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    for (const key of keys) {
      const stay = await RoomRatesModel.getStayTotalForRoomType({ startDate: from, endDate: to, roomTypeId: newRoom.ROOM_TYPE_ID, category: key, breakfast, monthSeasonMap });
      if (stay.total > 0) {
        rateOptions.push({ key, label: (RATE_LABELS[key] || customLabels[key]) + (breakfast !== 'no' ? ` (breakfast ${breakfast})` : ''), total: round2(stay.total) });
      }
    }
  }

  return {
    bookingId: Number(booking.IDNo),
    oldRoomId: Number(booking.ROOM_ID),
    oldRoomNumber: booking.ROOM_NUMBER,
    newRoomId: Number(newRoom.IDNo),
    newRoomNumber: newRoom.ROOM_NUMBER,
    checkedIn: String(booking.BOOKING_STATUS || '').toLowerCase() === 'check-in',
    nights,
    oldRate,
    oldPart,
    suggestedNewPart,
    newPart,
    difference: round2(newPart - oldPart),
    rateNote,
    rateOptions,
    bill: await billOf(booking, conn)
  };
}

// The booking's bill now, for the Move room window's "after the move" lines: { total, paid } (same figures as the Billing
// window: room + active services / extensions + penalty - reservation fee - discount; money held, not the reservation fee,
// discount or deposits, not an unsettled credit). null for a room of a group (its bill is the group's).
async function billOf(booking, conn) {
  if (booking.GROUP_BOOKING_ID) return null;
  const [row] = await queryDatabasePromise(
    `SELECT
       (SELECT COALESCE(SUM(TOTAL_COST), 0) FROM booking_service WHERE BOOKING_ID = ? AND ACTIVE = 1) AS services,
       (SELECT COALESCE(SUM(COST * QTY), 0) FROM booking_extension WHERE BOOKING_ID = ? AND ACTIVE = 1) AS extensions,
       (SELECT COALESCE(SUM(AMOUNT_PAID), 0) FROM payments
         WHERE BOOKING_ID = ?
           AND PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'security_deposit_refund')
           AND NOT (PAYMENT_METHOD IN ('credit', 'marker') AND SETTLED_DATE IS NULL)) AS paid`,
    [booking.IDNo, booking.IDNo, booking.IDNo], conn
  );
  const total = round2((Number(booking.ROOM_CHARGE) || 0) * (Number(booking.QTY) || 0) + Number(row.services) + Number(row.extensions)
    + (Number(booking.CANCELLATION_PENALTY) || 0) - (Number(booking.RESERVATION_FEE) || 0) - (Number(booking.DISCOUNT_AMOUNT) || 0));
  return { total, paid: round2(row.paid) };
}

// Adds the difference line inside the caller's transaction. `newPart` = the confirmed price of the remaining nights in
// the new room (from the quote, possibly changed by staff); without it nothing is charged (the move keeps the old price).
// `conn` is a mysql2 connection (callback API, as pool.getConnection gives) or a promise connection.
//
// One line per stay where it can be: when the stay's earlier transfer lines cover these same nights and no money is on them
// yet (the guest's own credit aside), they are replaced by ONE line with the total difference from the original room (A -> B -> A: both cancel, no line
// left; A -> B -> C: one "A → C" line). Otherwise (a line already paid, or covering other nights) a new line is added.
async function addRoomTransferLine(conn, { quote, newPart, userId }) {
  if (!quote || newPart === undefined || newPart === null || newPart === '') return null;
  const confirmed = round2(newPart);
  if (!Number.isFinite(confirmed) || confirmed < 0) throw new Error('Invalid new room price');
  const difference = round2(confirmed - quote.oldPart);
  if (quote.nights <= 0) return null;

  const q = typeof conn.promise === 'function' ? conn.promise() : conn;
  // the move's prices a night, on its log row (written by the caller before this)
  try {
    await q.query(
      `UPDATE room_transfer_logs SET OLD_PRICE = ?, NEW_PRICE = ?
        WHERE BOOKING_ID = ? AND NEW_ROOM_ID = ? AND OLD_PRICE IS NULL
        ORDER BY IDNo DESC LIMIT 1`,
      [round2(quote.oldPart / quote.nights), round2(confirmed / quote.nights), quote.bookingId, quote.newRoomId]);
  } catch (error) {
    console.error('Transfer log prices not saved:', error.message);
  }
  const [earlier] = await q.query(
    `SELECT bs.IDNo, bs.QTY, bs.TOTAL_COST, bs.CUSTOM_NAME,
            EXISTS (SELECT 1 FROM payments p WHERE p.BOOKING_SERVICE_ID = bs.IDNo AND p.PAYMENT_METHOD <> 'guest_credit') AS HAS_MONEY
       FROM booking_service bs
      WHERE bs.BOOKING_ID = ? AND bs.SERVICE_ID = -1 AND bs.ACTIVE = 1 AND bs.CUSTOM_NAME LIKE 'Room transfer %'
      ORDER BY bs.IDNo
      FOR UPDATE`,
    [quote.bookingId]
  );
  const billed = earlier.length ? null : await changeRoomPrice(q, quote, confirmed);
  if (billed) return billed;
  const mergeable = earlier.length > 0
    && earlier.every((l) => Number(l.QTY) === Number(quote.nights) && !Number(l.HAS_MONEY));
  let total = difference;
  let fromRoom = quote.oldRoomNumber;
  if (mergeable) {
    total = round2(earlier.reduce((t, l) => t + (Number(l.TOTAL_COST) || 0), 0) + difference);
    const m = /^Room transfer (.+?) → /.exec(String(earlier[0].CUSTOM_NAME || ''));
    if (m) fromRoom = m[1];
    // money on them only from the guest's own credit (applyGuestCredit): undo those moves, so the credit is back on the room
    // side; after the move it pays the new line again (applyCreditAfterMove)
    const ids = earlier.map((l) => l.IDNo);
    const [credits] = await q.query(
      `SELECT IDNo, AMOUNT_PAID, REMARKS FROM payments
        WHERE BOOKING_SERVICE_ID IN (?) AND PAYMENT_METHOD = 'guest_credit' AND PAYMENT_TYPE = 'service'`, [ids]);
    for (const c of credits) {
      await q.query(
        `DELETE FROM payments
          WHERE BOOKING_ID = ? AND BOOKING_SERVICE_ID IS NULL AND PAYMENT_METHOD = 'guest_credit' AND PAYMENT_TYPE = 'room'
            AND AMOUNT_PAID = ? AND REMARKS <=> ?
          LIMIT 1`, [quote.bookingId, -Number(c.AMOUNT_PAID), c.REMARKS]);
      await q.query('DELETE FROM payments WHERE IDNo = ?', [c.IDNo]);
    }
    await q.query(
      `UPDATE booking_service SET ACTIVE = 0, STATUS = 'cancelled',
              REMARKS = LEFT(CONCAT(COALESCE(REMARKS, ''), ' · replaced by the move to room ', ?), 255)
        WHERE IDNo IN (?)`,
      [String(quote.newRoomNumber), earlier.map((l) => l.IDNo)]
    );
  }
  if (total === 0 || (!mergeable && difference === 0)) return { id: null, difference };

  const basePart = round2(confirmed - total);   // what these nights cost in the first room
  if (String(fromRoom) === String(quote.newRoomNumber)) {
    // back in the room a merged line started from, at another price: name it from the room the stay began in
    const [[first]] = await q.query(
      `SELECT r.ROOM_NUMBER FROM room_transfer_logs t JOIN room r ON r.IDNo = t.OLD_ROOM_ID
        WHERE t.BOOKING_ID = ? ORDER BY t.TRANSFER_DATE ASC, t.IDNo ASC LIMIT 1`, [quote.bookingId]);
    if (first && first.ROOM_NUMBER) fromRoom = first.ROOM_NUMBER;
  }
  const name = `Room transfer ${fromRoom} → ${quote.newRoomNumber}`.slice(0, 255);
  const remarks = `${quote.nights} night(s): ₱${basePart.toFixed(2)} (room ${fromRoom}) → ₱${confirmed.toFixed(2)} (room ${quote.newRoomNumber})`.slice(0, 255);
  const [res] = await q.query(
    `INSERT INTO booking_service
       (BOOKING_ID, SERVICE_ID, QTY, TOTAL_COST, STATUS, CUSTOM_NAME, ENCODED_BY, ENCODED_DT, ACTIVE, REMARKS)
     VALUES (?, -1, ?, ?, ?, ?, ?, NOW(), 1, ?)`,
    [quote.bookingId, quote.nights, total, total > 0 ? 'unpaid' : 'paid', name, Number(userId) || 0, remarks]
  );
  return { id: res.insertId, difference };
}

// Each night of the stay as billed now: the bill's QTY nights (billing.NIGHT_RATES when it still describes them, else
// ROOM_PRICE each), then the extensions' nights (booking_extension: QTY nights at COST each), in order.
function stayNightPrices(bill, extensions) {
  const qty = Number(bill.QTY) || 0;
  const price = round2(bill.ROOM_PRICE);
  const own = qty > 0 ? (savedNightRates(bill.NIGHT_RATES, bill.CHECK_IN_DATE, qty, price) || Array(qty).fill(price)) : [];
  const ext = [];
  for (const e of extensions || []) for (let i = 0; i < (Number(e.QTY) || 0); i++) ext.push(round2(e.COST));
  return own.concat(ext);
}

// prices that add up to `total` over `count` nights, to the centavo (an odd centavo on the last night)
function spread(total, count) {
  const each = Math.floor(Math.round(total * 100) / count) / 100;
  const out = Array(count).fill(each);
  out[count - 1] = round2(each + round2(total - each * count));
  return out;
}

// The new price goes on the bill itself: the last `quote.nights` nights of the stay cost `confirmed` in all.
//   the bill's nights      -> billing.ROOM_PRICE / ROOM_CHARGE become their new price a night (NIGHT_RATES: each night)
//   an extension's nights  -> booking_extension.COST becomes their new price a night, PAYMENT_STATUS follows what was paid
// null when the bill cannot take it (no room charge, more nights than the stay): the caller adds a difference line instead.
async function changeRoomPrice(q, quote, confirmed) {
  const [[bill]] = await q.query(
    `SELECT bl.IDNo, bl.ROOM_PRICE, bl.ROOM_CHARGE, bl.QTY, bl.NIGHT_RATES, b.CHECK_IN_DATE
       FROM billing bl JOIN booking b ON b.IDNo = bl.BOOKING_ID
      WHERE bl.BOOKING_ID = ? AND bl.ACTIVE = 1
      ORDER BY bl.IDNo LIMIT 1
      FOR UPDATE`, [quote.bookingId]);
  const qty = bill ? Number(bill.QTY) || 0 : 0;
  if (!bill || qty <= 0 || !(Number(bill.ROOM_CHARGE) > 0)) return null;
  const [extensions] = await q.query(
    `SELECT IDNo, QTY, COST, PAYMENT_STATUS FROM booking_extension
      WHERE BOOKING_ID = ? AND ACTIVE = 1 ORDER BY EXTEND_DATE, IDNo FOR UPDATE`, [quote.bookingId]);
  const prices = stayNightPrices(bill, extensions);
  const n = quote.nights;
  if (n > prices.length) return null;
  const moved = spread(confirmed, n);
  for (let i = 0; i < n; i++) prices[prices.length - n + i] = moved[i];

  let difference = 0;
  // the bill's own nights
  const own = prices.slice(0, qty);
  const oldPrice = round2(bill.ROOM_PRICE);
  const newPrice = round2(own.reduce((t, p) => t + p, 0) / qty);
  const newCharge = round2(Number(bill.ROOM_CHARGE) + round2(newPrice - oldPrice));
  await q.query(
    'UPDATE billing SET ROOM_PRICE = ?, ROOM_CHARGE = ?, NIGHT_RATES = ? WHERE IDNo = ?',
    [newPrice, newCharge, nightRatesToSave(own, bill.CHECK_IN_DATE, qty, newPrice), bill.IDNo]);
  difference += (newCharge - Number(bill.ROOM_CHARGE)) * qty;

  // each extension's nights
  let at = qty;
  for (const e of extensions) {
    const count = Number(e.QTY) || 0;
    if (count <= 0) continue;
    const mine = prices.slice(at, at + count);
    at += count;
    const oldCost = round2(e.COST);
    const newCost = round2(mine.reduce((t, p) => t + p, 0) / count);
    if (newCost === oldCost) continue;
    // paid on it: its own payments; older payments not tied to it count as paid in full when it said 'paid'
    const [[linked]] = await q.query(
      `SELECT COALESCE(SUM(AMOUNT_PAID), 0) AS paid FROM payments
        WHERE BOOKING_EXTENSION_ID = ? AND NOT (PAYMENT_METHOD IN ('credit', 'marker') AND SETTLED_DATE IS NULL)`, [e.IDNo]);
    const paid = Number(linked.paid) > 0 ? Number(linked.paid)
      : (String(e.PAYMENT_STATUS).toLowerCase() === 'paid' ? round2(oldCost * count) : 0);
    const total = round2(newCost * count);
    const status = paid >= total - 0.009 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    await q.query('UPDATE booking_extension SET COST = ?, PAYMENT_STATUS = ?, EDITED_DT = NOW() WHERE IDNo = ?',
      [newCost, status, e.IDNo]);
    difference += (newCost - oldCost) * count;
  }
  // what the bill really moved by (nights averaged per row can differ by a centavo)
  return { id: null, difference: round2(difference), billed: true, oldPrice, newPrice };
}

// The details of a "Room transfer A → B" line for the screens (Extra Services, Guest Bill): from its name, its QTY / TOTAL_COST
// and the REMARKS addRoomTransferLine wrote ("2 night(s): ₱5000.00 (room 403) → ₱5200.00 (room 404)").
// row: { CUSTOM_NAME or SERVICE_NAME, REMARKS, QTY, TOTAL_COST, ENCODED_DT, ENCODED_BY_NAME }. null for any other line.
function transferDetailOf(row) {
  const name = String(row.CUSTOM_NAME || row.SERVICE_NAME || '');
  const m = /^Room transfer (.+?) → (.+)$/.exec(name);
  if (!m) return null;
  const nights = Math.max(Number(row.QTY) || 0, 1);
  const difference = round2(row.TOTAL_COST);
  const r = /(\d+) night\(s\): ₱([\d.]+) \(room (.+?)\) → ₱([\d.]+) \(room (.+?)\)/.exec(String(row.REMARKS || ''));
  const oldPart = r ? round2(r[2]) : null;
  const newPart = r ? round2(r[4]) : null;
  return {
    fromRoom: m[1],
    toRoom: m[2].replace(/\s*·\s*Room\s+\S+\s*$/i, ''),   // a group mate's line carries " · Room 305"
    nights,
    oldRate: oldPart != null ? round2(oldPart / nights) : null,
    newRate: newPart != null ? round2(newPart / nights) : null,
    oldPart,
    newPart,
    difference,
    perNight: round2(difference / nights),
    movedAt: row.ENCODED_DT || null,
    movedBy: row.ENCODED_BY_NAME || null
  };
}

module.exports = { quoteRoomTransfer, addRoomTransferLine, rateCategoryOf, transferDetailOf };
