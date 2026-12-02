// Sample bookings for working on the calendar legend, on free rooms: a few checked-out stays (paid and unpaid) in late
// November, and every other legend type in December (nobody has checked out of a stay that is still to come).
// LOCAL TESTING ONLY - never run this on the server.
//
//   node scripts/sample_calendar_data.js                  add the samples (Clark Central Hotel, Nov 18 - Dec 31 2026)
//   node scripts/sample_calendar_data.js remove           delete every sample again (and only the samples)
//   node scripts/sample_calendar_data.js add 1            same, for another property id
//
// Every sample booking has a confirmation number starting with SMP- ; that is what "remove" looks for.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { pool } = require('../config/database');

const mode = process.argv[2] === 'remove' ? 'remove' : 'add';
const PROPERTY_ID = Number(process.argv[3] || 4);
const FIRST_DAY = '2026-12-01';
const LAST_DAY = '2026-12-31';
const PAID_ON = '2026-11-15 10:00:00';   // sample money is dated before the range, so it stays out of today's payment shift
const TAG = 'SMP-';
const ROOMS_TO_USE = 26;

const FIRST = ['Maria', 'Jose', 'Angela', 'Mark', 'Kristine', 'Paolo', 'Andrea', 'Ramon', 'Bianca', 'Carlo', 'Denise', 'Enrique', 'Fatima', 'Gabriel', 'Hannah', 'Ivan', 'Joanna', 'Kevin', 'Lorraine', 'Miguel',
  'Nicole', 'Oscar', 'Patricia', 'Rafael', 'Sofia', 'Tristan', 'Vanessa', 'Julius', 'Camille', 'Adrian'];
const LAST = ['Santos', 'Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Torres', 'Villanueva', 'Ramos', 'Aquino', 'Navarro', 'Castillo', 'Dela Cruz', 'Fernandez', 'Gonzales', 'Mercado', 'Salazar'];
const KOREAN = ['Kim Min-jun', 'Lee Seo-yeon', 'Park Ji-ho', 'Choi Soo-bin', 'Jung Ha-eun', 'Kang Do-yoon', 'Cho Ye-jin', 'Yoon Si-woo', 'Jang Na-eun', 'Lim Jae-hyun', 'Han Yu-na', 'Oh Tae-yang',
  'Seo Ji-min', 'Shin Dong-hyun', 'Kwon Eun-ji', 'Hwang Joon-ho', 'Ahn So-hee', 'Song Min-ho', 'Hong Ji-woo', 'Moon Chae-won'];

// status, paid: 'full' | 'none' | 'part' | 'fee'
const KINDS = {
  'Check-In (Paid)': { status: 'check-In', paid: 'full' },
  'Check-In (Unpaid)': { status: 'check-In', paid: 'none' },
  'Reservation (Paid)': { status: 'pending', paid: 'full' },
  'Unconfirmed': { status: 'pending', paid: 'none' },
  'OTA Booking (Prepaid)': { status: 'pending', paid: 'full', channel: 'booking-channel' },
  'Pencil Booking': { status: 'pending', paid: 'none', hold: 1 },
  'Cancelled': { status: 'cancelled', paid: 'none' },
  'Late Check-Out': { status: 'pending', paid: 'full', lateOut: 1 },
  'Late Check-Out (checked in)': { status: 'check-In', paid: 'none', lateOut: 1 },
  'Early Check-In': { status: 'pending', paid: 'none', checkInStatus: 2 },
  'Late Check-In': { status: 'pending', paid: 'full', checkInStatus: 0 },
  'Reservation fee paid': { status: 'pending', paid: 'fee' },
  'Back to Back': null,   // two stays in one room: a Late Check-Out, then a Late Check-In the same day
};

// past stays, in November only: [label, kind]
const CHECKED_OUT = [
  ['Checked Out (Paid)', { status: 'check-Out', paid: 'full' }],
  ['Checked Out (Unpaid)', { status: 'check-Out', paid: 'none' }],
  ['Checked Out (Paid)', { status: 'check-Out', paid: 'full', lateOut: 1 }],
  ['Checked Out (Unpaid)', { status: 'check-Out', paid: 'part' }],
  ['Checked Out (Paid)', { status: 'check-Out', paid: 'full', checkInStatus: 0 }],
];
const PAST_FIRST_DAY = '2026-11-18';
const PAST_LAST_DAY = '2026-11-30';
const PAST_STAYS = 18;

const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (text, plus = 0) => { const d = new Date(`${text}T12:00:00`); d.setDate(d.getDate() + plus); return key(d); };

async function remove(conn) {
  const [rows] = await conn.query('SELECT IDNo, CUSTOMER_ID, ROOM_ID FROM booking WHERE CONFIRMATION_NUMBER LIKE ?', [`${TAG}%`]);
  if (!rows.length) return console.log('No sample bookings found.');
  const ids = rows.map((r) => r.IDNo);
  for (const table of ['payments', 'booking_service', 'booking_extension', 'booking_cancellation', 'remarks', 'billing']) {
    await conn.query(`DELETE FROM \`${table}\` WHERE BOOKING_ID IN (?)`, [ids]);
  }
  await conn.query('DELETE FROM booking WHERE IDNo IN (?)', [ids]);
  await conn.query('DELETE FROM customer WHERE IDNo IN (?) AND IDNo NOT IN (SELECT CUSTOMER_ID FROM booking)', [rows.map((r) => r.CUSTOMER_ID)]);
  // a room a sample was checked into goes back to Available unless somebody else is checked in there today
  await conn.query(`UPDATE room SET ROOM_STATUS = 1 WHERE IDNo IN (?) AND ROOM_STATUS = 2 AND IDNo NOT IN
    (SELECT ROOM_ID FROM booking WHERE ACTIVE = 1 AND BOOKING_STATUS = 'check-In' AND CURDATE() BETWEEN DATE(CHECK_IN_DATE) AND DATE(CHECK_OUT_DATE))`,
  [rows.map((r) => r.ROOM_ID)]);
  console.log(`Removed ${ids.length} sample bookings.`);
}

async function add(conn) {
  const [[already]] = await conn.query('SELECT COUNT(*) n FROM booking WHERE CONFIRMATION_NUMBER LIKE ? AND PROPERTY_ID = ?', [`${TAG}%`, PROPERTY_ID]);
  if (already.n) return console.log(`${already.n} sample bookings are already there. Run "remove" first.`);
  const [[user]] = await conn.query('SELECT ENCODED_BY id FROM booking ORDER BY IDNo DESC LIMIT 1');
  const [rooms] = await conn.query(
    'SELECT IDNo, ROOM_NUMBER, ROOM_TYPE_ID FROM room WHERE PROPERTY_ID = ? AND ACTIVE = 1 AND ROOM_STATUS = 1 ORDER BY ROOM_NUMBER', [PROPERTY_ID]);
  const [busy] = await conn.query(
    `SELECT ROOM_ID, DATE_FORMAT(CHECK_IN_DATE, '%Y-%m-%d') ci, DATE_FORMAT(CHECK_OUT_DATE, '%Y-%m-%d') co FROM booking
     WHERE ACTIVE = 1 AND BOOKING_STATUS <> 'cancelled' AND PROPERTY_ID = ?`, [PROPERTY_ID]);
  // not even touching an existing booking's days, so no accidental back-to-back with the real test data
  const free = (room, ci, co) => !busy.some((b) => b.ROOM_ID === room && b.ci <= co && b.co >= ci);
  const [rates] = await conn.query(
    "SELECT ROOM_TYPE_ID t, MIN(AMOUNT) a FROM room_rates WHERE SEASON = 'lean' AND CATEGORY = 'walk_in' AND DAY_RANGE = 'weekday' AND BREAKFAST = 'no' AND AMOUNT > 0 GROUP BY ROOM_TYPE_ID");
  const price = (type) => Number((rates.find((r) => r.t === type) || {}).a) || 4000;

  const chosen = rooms.filter((r) => free(r.IDNo, FIRST_DAY, day(FIRST_DAY, 6))).slice(0, ROOMS_TO_USE);
  if (!chosen.length) return console.log('No free rooms for this property.');
  const names = Object.keys(KINDS);
  const made = {};
  let n = 0;
  let turn = 0;

  const insert = async (table, row) => {
    const cols = Object.keys(row);
    const [res] = await conn.query(`INSERT INTO \`${table}\` (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => row[c]));
    return res.insertId;
  };

  const book = async (room, ci, nights, label, kind) => {
    n += 1;
    // nobody is checked in to a stay that has not started: a future one is a reservation
    if (kind.status === 'check-In' && ci > key(new Date(Date.now() - 6 * 3600 * 1000))) kind = { ...kind, status: 'pending' };
    const co = day(ci, nights);
    const korean = n % 3 === 0;
    const guest = korean ? KOREAN[(n / 3 - 1) % KOREAN.length] : `${FIRST[(n * 7) % FIRST.length]} ${LAST[(n * 5) % LAST.length]}`;
    const checkInStatus = kind.checkInStatus ?? 1;
    const arrived = kind.status === 'check-In' || kind.status === 'check-Out';
    const cancelled = kind.status === 'cancelled';
    const inAt = `${ci} ${checkInStatus === 2 ? '09:00:00' : '15:00:00'}`;
    const outAt = `${co} ${kind.lateOut ? '18:00:00' : '12:00:00'}`;
    const customer = await insert('customer', {
      NAME: guest, CONTACTNo: `0900 000 ${String(1000 + n)}`, NATIONALITY: korean ? 'Korean' : 'Filipino', ADDRESS: '',
      ENCODED_BY: user.id, ENCODED_DT: new Date(), ACTIVE: 1, PROPERTY_ID,
    });
    const booking = await insert('booking', {
      CUSTOMER_ID: customer, ROOM_ID: room.IDNo, CHECK_IN_DATE: inAt, CHECK_OUT_DATE: outAt,
      ACTUAL_CHECK_IN_DT: arrived ? inAt : null, ACTUAL_CHECK_OUT_DT: kind.status === 'check-Out' ? outAt : null,
      BOOKING_STATUS: kind.status, TRANSFER: 0, LATE_CHECKOUT: kind.lateOut ? 1 : 0, GUESTS_COUNT: 1 + (n % 3), CHECK_IN_STATUS: checkInStatus,
      HOLD_PENDING: kind.hold ? 1 : 0, REMARKS: 'Sample data', BOOKING_CHANNEL: kind.channel || 'walk-in',
      CONFIRMATION_NUMBER: `${TAG}${PROPERTY_ID}-${String(n).padStart(4, '0')}`, NOTIFICATION_READ: 1, IS_OCCUPIED: arrived ? 1 : 0,
      ENCODED_BY: user.id, ENCODED_DT: new Date(), ACTIVE: 1, EXTENDED_DAYS: 0, IS_CANCELLED: cancelled ? 1 : 0,
      CANCELLED_AT: cancelled ? new Date() : null, PROPERTY_ID,
    });
    const rate = price(room.ROOM_TYPE_ID);
    const total = rate * nights;
    const fee = kind.paid === 'fee' ? 1000 : 0;
    const billing = await insert('billing', {
      BOOKING_ID: booking, ROOM_CHARGE: rate, ROOM_PRICE: rate, QTY: nights, RESERVATION_FEE: fee,
      PAYMENT_STATUS: cancelled ? 'cancelled' : { full: 'paid', none: 'unpaid', part: 'partial', fee: 'partial' }[kind.paid],
      PAYMENT_METHOD: 'cash', REMARKS: '', ENCODED_BY: user.id, ENCODED_DT: new Date(), ACTIVE: 1,
    });
    const money = { full: total, part: Math.round(total / 2), fee, none: 0 }[kind.paid];
    if (money) {
      await insert('payments', {
        BOOKING_ID: booking, BILLING_ID: billing, AMOUNT_PAID: money, PAYMENT_METHOD: 'cash', PAYMENT_DATE: PAID_ON,
        PAYMENT_TYPE: kind.paid === 'fee' ? 'reservation_fee' : 'room', REMARKS: 'Sample data', ENCODED_BY: user.id,
      });
    }
    if (cancelled) {
      await insert('booking_cancellation', { BOOKING_ID: booking, CANCELLATION_REASON: 'Guest changed plans (sample)', REFUND_AMOUNT: 0, ENCODED_BY: user.id, ENCODED_DT: new Date() });
    }
    // only a stay that is running today makes its room Occupied
    const today = key(new Date());
    if (kind.status === 'check-In' && ci <= today && co >= today) await conn.query('UPDATE room SET ROOM_STATUS = 2 WHERE IDNo = ?', [room.IDNo]);
    made[label] = (made[label] || 0) + 1;
  };

  for (let i = 0; i < chosen.length; i += 1) {
    const room = chosen[i];
    let ci = day(FIRST_DAY, i % 5);
    while (ci < LAST_DAY) {
      const label = names[turn % names.length];
      turn += 1;
      const nights = 2 + (turn % 3);
      const length = label === 'Back to Back' ? nights + 2 : nights;
      if (day(ci, length) > LAST_DAY) break;
      if (!free(room.IDNo, ci, day(ci, length))) { ci = day(ci, 1); turn -= 1; continue; }
      if (label === 'Back to Back') {
        await book(room, ci, nights, label, { ...KINDS['Reservation (Paid)'], lateOut: 1 });
        await book(room, day(ci, nights), 2, label, { ...KINDS['Unconfirmed'], checkInStatus: 0 });
      } else {
        await book(room, ci, nights, label, KINDS[label]);
      }
      ci = day(ci, length + 4 + (turn % 4));
    }
  }
  // the November check-outs, one in a room
  let past = 0;
  for (const room of chosen) {
    if (past >= PAST_STAYS) break;
    const nights = 2 + (past % 3);
    const co = day(PAST_LAST_DAY, -(past % 7));
    const ci = day(co, -nights);
    if (ci < PAST_FIRST_DAY || !free(room.IDNo, ci, co)) continue;
    const [[taken]] = await conn.query(
      "SELECT COUNT(*) n FROM booking WHERE ROOM_ID = ? AND ACTIVE = 1 AND BOOKING_STATUS <> 'cancelled' AND DATE(CHECK_IN_DATE) <= ? AND DATE(CHECK_OUT_DATE) >= ?", [room.IDNo, co, ci]);
    if (taken.n) continue;
    const [label, kind] = CHECKED_OUT[past % CHECKED_OUT.length];
    await book(room, ci, nights, label, kind);
    past += 1;
  }
  console.log(`Added ${n} sample bookings on ${chosen.length} rooms (${chosen[0].ROOM_NUMBER}-${chosen[chosen.length - 1].ROOM_NUMBER}), ${PAST_FIRST_DAY} to ${LAST_DAY}.`);
  console.table(made);
}

(async () => {
  const conn = await pool.promise().getConnection();
  try {
    await conn.beginTransaction();
    if (mode === 'remove') await remove(conn); else await add(conn);
    await conn.commit();
    conn.release();
    process.exit(0);
  } catch (error) {
    await conn.rollback();
    console.error('Nothing was changed:', error.message);
    process.exit(1);
  }
})();
