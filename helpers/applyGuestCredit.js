// A guest who paid above the bill (e.g. after an edit lowered it) has a credit on the booking. When a service is added
// afterwards, that credit pays it at once instead of the line waiting as "unpaid" while the guest is owed money:
//   credit >= what the line still owes -> the line is 'paid'
//   credit <  what the line still owes -> the line is 'partial' (the rest is still to pay)
//
// No money comes in or goes out, so it is recorded as a MOVE of money already paid, in one transaction:
//   + a 'service' payment on the line   (PAYMENT_METHOD 'guest_credit')
//   - the same amount off the room side (PAYMENT_TYPE 'room', negative, 'guest_credit')
// Every total (balance, calendar, booking list) stays the same; only the service line now shows it is paid.
// Single bookings only: a group's credit sits on its main room and is left for the staff to settle.
const { pool, queryDatabasePromise } = require('../config/database');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function applyGuestCreditToServices({ bookingId, propertyId, userId }) {
  const id = Number(bookingId);
  if (!id) return { applied: 0 };
  const [booking] = await queryDatabasePromise(
    'SELECT IDNo, GROUP_BOOKING_ID FROM booking WHERE IDNo = ? AND ACTIVE = 1 AND (? IS NULL OR PROPERTY_ID = ?) LIMIT 1',
    [id, propertyId || null, propertyId || null]);
  if (!booking || booking.GROUP_BOOKING_ID) return { applied: 0 };

  // getUnpaidBalance (the same formula as the booking list) splits the balance: room_charge_unpaid below 0 = money paid on the
  // room side above what the room owes, not tied to any line = the guest's credit (an unpaid extension takes it first)
  const BookingModel = require('../models/bookingModel');
  const balance = await BookingModel.getUnpaidBalance(id);
  const roomSide = Number(balance && balance.room_charge_unpaid) || 0;
  const extensionOwed = Math.max(0, Number(balance && balance.extension_charge_unpaid) || 0);
  let credit = round2(-(roomSide + extensionOwed));
  if (credit <= 0.009) return { applied: 0 };

  const conn = await pool.promise().getConnection();
  let applied = 0;
  const creditBefore = credit;
  const used = [];
  try {
    await conn.beginTransaction();
    // the lines still owing, oldest first (credit / marker not settled yet is not money received)
    const [lines] = await conn.query(
      `SELECT bs.IDNo, bs.TOTAL_COST,
              COALESCE(NULLIF(bs.CUSTOM_NAME, ''), (SELECT s.SERVICE_NAME FROM services s WHERE s.IDNo = bs.SERVICE_ID), 'Service') AS NAME,
              bs.TOTAL_COST - COALESCE((SELECT SUM(p.AMOUNT_PAID) FROM payments p
                                         WHERE p.BOOKING_SERVICE_ID = bs.IDNo
                                           AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)), 0) AS OWED
         FROM booking_service bs
        WHERE bs.BOOKING_ID = ? AND bs.ACTIVE = 1 AND bs.TOTAL_COST > 0
        ORDER BY bs.IDNo
        FOR UPDATE`, [id]);
    for (const line of lines) {
      const owed = round2(line.OWED);
      if (owed <= 0.009 || credit <= 0.009) continue;
      const amount = round2(Math.min(owed, credit));
      const left = round2(credit - amount);
      const name = String(line.NAME || 'Service').trim().slice(0, 120);
      const peso = (n) => '₱' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      // the two rows say the same thing from both sides, so either one explains where the credit went
      const detail = `Guest credit ${peso(amount)} used for ${name} (line #${line.IDNo}, owed ${peso(owed)}`
        + `${amount < owed ? `, ${peso(round2(owed - amount))} still to pay` : ', now paid'}). `
        + `Credit before: ${peso(credit)}, left: ${peso(left)}. From money paid above the bill.`;
      await conn.query(
        `INSERT INTO payments (BOOKING_ID, BOOKING_SERVICE_ID, AMOUNT_PAID, PAYMENT_METHOD, PAYMENT_TYPE, PAYMENT_DATE, ENCODED_BY, REMARKS)
         VALUES (?, ?, ?, 'guest_credit', 'service', NOW(), ?, ?)`,
        [id, line.IDNo, amount, userId || null, detail.slice(0, 1000)]);
      await conn.query(
        `INSERT INTO payments (BOOKING_ID, AMOUNT_PAID, PAYMENT_METHOD, PAYMENT_TYPE, PAYMENT_DATE, ENCODED_BY, REMARKS)
         VALUES (?, ?, 'guest_credit', 'room', NOW(), ?, ?)`,
        [id, -amount, userId || null, detail.slice(0, 1000)]);
      used.push({ lineId: line.IDNo, name, amount, owed, left });
      await conn.query(
        `UPDATE booking_service SET STATUS = ?, EDITED_BY = ?, EDITED_DT = NOW() WHERE IDNo = ?`,
        [amount >= owed - 0.009 ? 'paid' : 'partial', userId || null, line.IDNo]);
      credit = round2(credit - amount);
      applied = round2(applied + amount);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
  if (used.length) {
    try {
      const ActivityLogModel = require('../models/activityLogModel');
      await ActivityLogModel.log({
        module: 'payment',
        action: 'GUEST_CREDIT_USED',
        bookingId: id,
        userId,
        propertyId,
        description: `Guest credit ₱${applied.toFixed(2)} of ₱${creditBefore.toFixed(2)} used: `
          + used.map((u) => `${u.name} ₱${u.amount.toFixed(2)}`).join(', ') + ` · Booking #${id}`,
        newData: { creditBefore, applied, creditLeft: credit, lines: used }
      });
    } catch (logError) {
      console.error('Guest credit log not written:', logError.message);
    }
  }
  return { applied, creditLeft: credit, used };
}

// After a room move: a dearer room's difference line is paid from the guest's credit at once (it stays unpaid only for what
// the credit does not cover). Never stops the move: an error here is only logged.
async function applyCreditAfterMove(bookingIds, propertyId, userId) {
  for (const id of [...new Set((bookingIds || []).map(Number).filter(Boolean))]) {
    try {
      await applyGuestCreditToServices({ bookingId: id, propertyId, userId });
    } catch (error) {
      console.error('Guest credit after a room move failed (the move is kept):', error.message);
    }
  }
}

module.exports = { applyGuestCreditToServices, applyCreditAfterMove };
