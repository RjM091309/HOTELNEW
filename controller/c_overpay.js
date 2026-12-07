// Money paid above the bill after an edit lowered it (a lower rate, fewer extras...): Edit Booking / Edit Group asks the staff
// to refund it or keep it as the guest's credit (public/js/booking/overpay_refund.js). A refund is a payment line of its own
// (PAYMENT_TYPE 'refund', negative, with the method the money went back by) - nothing already recorded is changed.
const { queryDatabasePromise } = require('../config/database');
const paymentsModel = require('../models/paymentsModel');
const ActivityLogModel = require('../models/activityLogModel');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const REFUND_METHODS = ['cash', 'bank_transfer', 'credit_card', 'korean_bank'];

// What the guest (or the whole group) paid above the bill now: { overpaid, mainBookingId, bookingIds }
async function overpaymentOf(bookingId, propertyId) {
  const [b] = await queryDatabasePromise(
    'SELECT IDNo, GROUP_BOOKING_ID FROM booking WHERE IDNo = ? AND PROPERTY_ID = ? AND ACTIVE = 1 LIMIT 1', [bookingId, propertyId]);
  if (!b) return null;
  const ids = b.GROUP_BOOKING_ID
    ? (await queryDatabasePromise(
      'SELECT IDNo FROM booking WHERE GROUP_BOOKING_ID = ? AND PROPERTY_ID = ? AND ACTIVE = 1 ORDER BY IDNo', [b.GROUP_BOOKING_ID, propertyId])).map((r) => r.IDNo)
    : [b.IDNo];
  let balance = 0;
  for (const id of ids) {
    const row = await paymentsModel.bookingBreakdown(id, propertyId);
    const one = row && (row.booking || row);
    balance += Number(one && one.BALANCE) || 0;
  }
  return { overpaid: round2(Math.max(0, -balance)), mainBookingId: ids[0], bookingIds: ids };
}

const OverpayController = {
  // GET /booking/overpay/:bookingId - how much is paid above the bill (0 = nothing)
  async show(req, res) {
    try {
      const info = await overpaymentOf(req.params.bookingId, req.propertyId);
      if (!info) return res.status(404).json({ success: false, message: 'Booking not found.' });
      res.json({ success: true, overpaid: info.overpaid });
    } catch (error) {
      console.error('Overpayment lookup failed:', error);
      res.status(500).json({ success: false, message: 'Could not check the payments.' });
    }
  },

  // POST /booking/overpay-refund { bookingId, amount, method } - gives back up to what is paid above the bill
  async refund(req, res) {
    try {
      const userId = req.user && req.user.userId;
      const { bookingId, method } = req.body || {};
      const asked = round2(parseFloat(req.body && req.body.amount));
      if (!userId) return res.status(401).json({ success: false, message: 'User is not logged in.' });
      if (!REFUND_METHODS.includes(method)) return res.status(400).json({ success: false, message: 'Pick how the money is given back.' });
      if (!(asked > 0)) return res.status(400).json({ success: false, message: 'Enter the amount to refund.' });

      const info = await overpaymentOf(bookingId, req.propertyId);
      if (!info) return res.status(404).json({ success: false, message: 'Booking not found.' });
      if (info.overpaid <= 0) return res.status(409).json({ success: false, message: 'Nothing was paid above the bill, so there is nothing to refund.' });
      const amount = Math.min(asked, info.overpaid);   // never more than was paid above the bill

      // a group's refund goes on the main room, like its payments
      const [bill] = await queryDatabasePromise('SELECT IDNo FROM billing WHERE BOOKING_ID = ? ORDER BY IDNo LIMIT 1', [info.mainBookingId]);
      await queryDatabasePromise(
        `INSERT INTO payments (BOOKING_ID, BILLING_ID, AMOUNT_PAID, PAYMENT_METHOD, PAYMENT_TYPE, PAYMENT_DATE, ENCODED_BY, REMARKS)
         VALUES (?, ?, ?, ?, 'refund', NOW(), ?, 'Refund: paid above the bill after an edit')`,
        [info.mainBookingId, bill ? bill.IDNo : null, -amount, method, userId]);
      await ActivityLogModel.log({
        module: 'payment',
        action: 'OVERPAYMENT_REFUND',
        bookingId: info.mainBookingId,
        userId,
        propertyId: req.propertyId,
        description: `Refund of ₱${amount.toFixed(2)} (${method}) - paid above the bill after an edit · Booking #${info.mainBookingId}`,
        newData: { amount, method, overpaidBefore: info.overpaid }
      });
      res.json({ success: true, refunded: amount, leftAsCredit: round2(info.overpaid - amount) });
    } catch (error) {
      console.error('Overpayment refund failed:', error);
      res.status(500).json({ success: false, message: 'The refund could not be recorded.' });
    }
  }
};

module.exports = OverpayController;
