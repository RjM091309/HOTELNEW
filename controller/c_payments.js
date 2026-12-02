const paymentsModel = require('../models/paymentsModel');
const {
  formatPaymentMethodLabel,
  getReceiptRenderContext
} = require('../helpers/receiptHelpers');

// Credit that was left unpaid is NOT money received: it is listed on the receipt, but kept out of "paid" and shown as a balance.
const isUnsettledCreditPayment = (payment) =>
  ['credit', 'marker'].includes(String(payment.PAYMENT_METHOD || '').toLowerCase()) && !payment.SETTLED_DATE;

// A real calendar date written yyyy-mm-dd (not 2026-02-31).
const isDateKey = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
  const [y, m, d] = v.split('-').map(Number);
  const x = new Date(y, m - 1, d);
  return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d;
};

/**
 * The Payments page's named periods (every filter but "Today") as SQL on a date column, in calendar days, the week from Sunday
 * (the same days the Weekly Sales numbers always used). "range" is the days picked with "Choose days" (?from=&to=, both included).
 * Returns { sql: (col) => condition, params } ; sql is null for "all" (no date limit), and null overall for a range with bad dates.
 */
function periodCondition(filter, query) {
  switch (filter) {
    case 'thisWeek':
      return { sql: (col) => `DATE(${col}) >= DATE_SUB(CURRENT_DATE(), INTERVAL (DAYOFWEEK(CURRENT_DATE()) - 1) DAY) AND DATE(${col}) <= CURRENT_DATE()`, params: [] };
    case 'thisMonth':
      return { sql: (col) => `MONTH(${col}) = MONTH(CURRENT_DATE()) AND YEAR(${col}) = YEAR(CURRENT_DATE())`, params: [] };
    case 'lastMonth':
      return { sql: (col) => `DATE(${col}) >= DATE_FORMAT(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH), '%Y-%m-01') AND DATE(${col}) < DATE_FORMAT(CURRENT_DATE(), '%Y-%m-01')`, params: [] };
    case 'range': {
      const { from, to } = query;
      if (!isDateKey(from) || !isDateKey(to) || from > to) return null;
      return { sql: (col) => `DATE(${col}) BETWEEN ? AND ?`, params: [from, to] };
    }
    default:
      return { sql: null, params: [] };
  }
}

/**
 * The "Today" filter's window: the hotel day running now (from its first shift's start, still open: endedAt null), or a past
 * day picked on the calendar (?day=yyyy-mm-dd: from its first shift's start to its last shift's end). Shared by the table and
 * the Collected Sales pop-up so both cut the day the same way.
 */
async function todayWindow(dayParam, propertyId) {
  const current = await paymentsModel.getCurrentBusinessDay(propertyId);
  const day = isDateKey(dayParam) ? dayParam : null;
  if (day && day !== current.businessDate) {
    const w = await paymentsModel.getBusinessDayWindow(day, propertyId);
    return { businessDate: day, startedAt: w.startedAt, endedAt: w.endedAt };
  }
  return { businessDate: current.businessDate, startedAt: current.startedAt, endedAt: null };
}

// paymentsModel.bookingBreakdown's BALANCE takes off the discount but not the reservation fee, which was paid ahead (its
// 'reservation_fee' payment row is kept out of TOTAL_PAID). Taken off here so the breakdown modal and its receipt agree with
// the BALANCE column of the payments table and the Unpaid list, which both subtract it.
// (Done here rather than in the model for now: models/paymentsModel.js carries another worker's uncommitted change.)
const lessReservationFee = (booking) => {
  const fee = parseFloat(booking && booking.RESERVATION_FEE) || 0;
  if (fee > 0) booking.BALANCE = (parseFloat(booking.BALANCE) || 0) - fee;
  return booking;
};

function buildReceiptDataFromPayments(booking, payments, processedBy) {
  const received = payments.filter((payment) => !isUnsettledCreditPayment(payment));
  const totalAmount = received.reduce((sum, payment) => sum + Number(payment.AMOUNT_PAID || 0), 0);
  const methods = [...new Set(received.map((payment) => (payment.PAYMENT_METHOD || '').toLowerCase()).filter(Boolean))];
  const primaryMethod = methods.length === 1 ? methods[0] : (methods[0] || '');

  const purposeParts = [];
  const purposeLines = [];

  if (booking.CONFIRMATION_NUMBER) {
    const text = `Booking Confirmation: ${booking.CONFIRMATION_NUMBER}`;
    purposeParts.push(text);
    purposeLines.push({ type: 'info', text });
  }
  if (booking.ROOM_NUMBER) {
    const text = `Room: ${booking.ROOM_NUMBER}`;
    purposeParts.push(text);
    purposeLines.push({ type: 'info', text });
  }

  payments.forEach((payment) => {
    let date = '';
    let time = '';
    if (payment.PAYMENT_DATE) {
      const paymentDateObj = new Date(payment.PAYMENT_DATE);
      date = paymentDateObj.toLocaleDateString('en-US', {
        month: 'numeric',
        day: 'numeric',
        year: 'numeric'
      });
      time = paymentDateObj.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit'
      });
    }
    const methodLabel = isUnsettledCreditPayment(payment) ? 'Credit (not paid yet)' : formatPaymentMethodLabel(payment.PAYMENT_METHOD);
    const amount = Number(payment.AMOUNT_PAID || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    const paymentType = payment.PAYMENT_TYPE || 'Payment';
    const paymentDate = payment.PAYMENT_DATE
      ? new Date(payment.PAYMENT_DATE).toLocaleString('en-US')
      : '';
    purposeParts.push(`${paymentType} - ${methodLabel} - PHP ${amount}${paymentDate ? ` (${paymentDate})` : ''}`);
    purposeLines.push({
      type: 'payment',
      paymentType,
      method: methodLabel,
      amount,
      date,
      time
    });
  });

  const formattedTotal = totalAmount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Bill total / paid / balance of the whole booking (a group's main shows the whole group), so it is clear what is still owed.
  if (booking.TOTAL_AMOUNT !== undefined && booking.BALANCE !== undefined) {
    const billTotal = Number(booking.TOTAL_AMOUNT || 0) - Number(booking.DISCOUNT_AMOUNT || 0);
    purposeParts.push(`Bill Total: PHP ${fmt(billTotal)}`);
    purposeLines.push({ type: 'total', label: 'Bill Total', amount: fmt(billTotal) });
    // Paid ahead and already off the balance (see lessReservationFee), so Bill Total − this − paid = Balance on the receipt.
    const reservationFee = Number(booking.RESERVATION_FEE || 0);
    if (reservationFee > 0) {
      purposeParts.push(`Reservation Fee (paid ahead): PHP ${fmt(reservationFee)}`);
      purposeLines.push({ type: 'total', label: 'Reservation Fee (paid ahead)', amount: fmt(reservationFee) });
    }
  }
  purposeParts.push(`Total Paid: PHP ${formattedTotal}`);
  purposeLines.push({ type: 'total', label: 'Total Paid', amount: formattedTotal });
  if (booking.BALANCE !== undefined && Number(booking.BALANCE) > 0.009) {
    purposeParts.push(`Balance: PHP ${fmt(booking.BALANCE)}`);
    purposeLines.push({ type: 'total', label: 'Balance (still owed)', amount: fmt(booking.BALANCE) });
  }

  const receiptNo = payments.length === 1
    ? `RCP-${payments[0].IDNo}`
    : `RCP-${booking.BOOKING_ID}-${Date.now().toString().slice(-6)}`;

  return {
    isBlank: false,
    receiptNo,
    roomNo: booking.ROOM_NUMBER || '',
    receiptDate: payments[0]?.PAYMENT_DATE || new Date(),
    receivedFrom: booking.GUEST_NAME || '',
    amountPaid: totalAmount,
    paymentMethod: primaryMethod,
    paymentMethodLabel: methods.length > 1 ? methods.map(formatPaymentMethodLabel).join(', ') : formatPaymentMethodLabel(primaryMethod),
    purpose: purposeParts.join('\n'),
    purposeLines,
    receivedBy: processedBy || payments[0]?.NAME || ''
  };
}

const paymentsController = {
  renderPaymentsPage: async (req, res) => {
    try {
      const user = req.user || null;
      res.render('payments/payments', {
        title: 'Payment Management',
        subTitle: 'Payments',
        activePage: 'payments',
        user
      });
    } catch (err) {
      console.error('Error rendering payments page:', err);
      res.status(500).render('error/500', { message: 'Failed to load payments page' });
    }
  },

  list: async (req, res) => {
    try {
      const { bookingId, type, method, from, to, limit } = req.query;
      const data = await paymentsModel.listPayments({ bookingId, type, method, from, to, propertyId: req.propertyId }, limit);
      res.json({ success: true, data });
    } catch (err) {
      console.error('Error listing payments:', err);
      res.status(500).json({ success: false, message: 'Failed to list payments' });
    }
  },

  tableData: async (req, res) => {
    try {
      const { start = 0, length = 10, search = { value: '' }, order = [{ column: 1, dir: 'desc' }], filter = 'all', shift = 'all', method = 'all', payStatus = 'all' } = req.query;
      const searchValue = search.value || '';
      const orderColumn = order[0]?.column || 1;
      const orderDir = order[0]?.dir || 'desc';

      // NOTE: one row per payment transaction now (see paymentsModel.fetchDatatable),
      // so date/shift/order all key off the payment's own p.PAYMENT_DATE.
      const columns = [
        'BOOKING_ID', 'PAYMENT_ID', 'BOOKING_ID', 'GUEST_NAME', 'ROOM_NUMBER', 'CONFIRMATION_NUMBER',
        'TOTAL_AMOUNT', 'LAST_PAYMENT_AMOUNT', 'BALANCE', 'PAYMENT_STATUS', 'PAYMENT_METHOD', 'LAST_PAYMENT_DATE', 'PROCESSED_BY_NAME'
      ];
      const orderBy = columns[orderColumn] || 'PAYMENT_ID';

      let searchCondition = '';
      let searchParams = [];
      if (searchValue) {
        searchCondition = `AND (p.GUEST_LIST LIKE ? OR p.ROOM_LIST LIKE ? OR b.CONFIRMATION_NUMBER LIKE ? OR bill.PAYMENT_STATUS LIKE ?)`;
        const p = `%${searchValue}%`;
        searchParams = [p, p, p, p];
      }

      // Date filter based on each payment's own date (matches PAYMENT DATE column in the table)
      let dateCondition = '';
      let businessDay = null;
      if (filter === 'today') {
        // "Today" is the running business day: from the first shift of the open shift's business date until now, so a payment taken
        // at 2 AM before Shift 3 is ended still belongs to the day before.
        // A past day picked on the calendar: that day's shifts, from the first one's start to the last one's end.
        businessDay = await todayWindow(req.query.day, req.propertyId);
        if (businessDay.endedAt) {
          dateCondition = `AND p.PAYMENT_DATE >= ? AND p.PAYMENT_DATE < ?`;
          searchParams.push(businessDay.startedAt, businessDay.endedAt);
        } else {
          dateCondition = `AND p.PAYMENT_DATE >= ?`;
          searchParams.push(businessDay.startedAt);
        }
      } else {
        // All / This Week / This Month / Last Month / Choose days (see periodCondition).
        const period = periodCondition(filter, req.query);
        if (!period) {
          dateCondition = `AND 1 = 0`; // "Choose days" without two valid days: nothing to show
        } else if (period.sql) {
          dateCondition = `AND ${period.sql('p.PAYMENT_DATE')}`;
          searchParams.push(...period.params);
        }
      }

      if (dateCondition) {
        searchCondition += ` ${dateCondition}`;
      }

      // Shift refinement (only meaningful alongside the "Today" date filter):
      // looks up that shift's real [STARTED_AT, ENDED_AT] window (the FO's
      // own actual cutoff times) instead of a fixed clock-hour bucket.
      if (filter === 'today' && shift && shift !== 'all') {
        const businessDate = businessDay.businessDate;
        const window = await paymentsModel.getShiftWindow(shift, businessDate, req.propertyId);
        if (window) {
          if (window.ENDED_AT) {
            searchCondition += ` AND p.PAYMENT_DATE >= ? AND p.PAYMENT_DATE < ?`;
            searchParams.push(window.STARTED_AT, window.ENDED_AT);
          } else {
            searchCondition += ` AND p.PAYMENT_DATE >= ?`;
            searchParams.push(window.STARTED_AT);
          }
        } else {
          // That shift hasn't happened today - no rows can match.
          searchCondition += ` AND 1 = 0`;
        }
      }

      // Cash / Non-cash refinement - clicking a shift card's Cash or
      // Non-cash stat narrows the table to just that payment method.
      if (method === 'cash') {
        searchCondition += ` AND LOWER(p.PAYMENT_METHOD) = 'cash'`;
      } else if (method === 'noncash') {
        searchCondition += ` AND LOWER(p.PAYMENT_METHOD) != 'cash'`;
      }

      // Payment Status filter above the table (Paid / Unpaid / Partial): the rows whose status label is that one.
      if (['paid', 'unpaid', 'partial'].includes(payStatus)) {
        searchCondition += ` ${paymentsModel.paymentStatusCondition(payStatus)}`;
      }

      const totalRecords = await paymentsModel.countDatatable(searchCondition, searchParams, req.propertyId);
      const rows = await paymentsModel.fetchDatatable(searchCondition, searchParams, orderBy, orderDir, length, start, req.propertyId);
      const totalAmount = await paymentsModel.sumFilteredAmount(searchCondition, searchParams, req.propertyId);

      res.json({
        draw: parseInt(req.query.draw) || 1,
        recordsTotal: totalRecords,
        recordsFiltered: totalRecords,
        data: rows,
        totalAmount
      });
    } catch (err) {
      console.error('Error fetching payments data:', err);
      res.status(500).json({ draw: parseInt(req.query.draw) || 1, recordsTotal: 0, recordsFiltered: 0, data: [], error: 'Failed to fetch payments data' });
    }
  },

  salesSummary: async (req, res) => {
    try {
      // Use local dates (hindi UTC) para tama ang Daily/Weekly/Monthly
      const todayDate = new Date();

      const formatDate = (d) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${dd}`;
      };

      const todayStr = formatDate(todayDate);

      const startOfWeek = new Date(todayDate);
      startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
      const weekStartStr = formatDate(startOfWeek);

      const startOfMonth = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1);
      const monthStartStr = formatDate(startOfMonth);

      const { daily, weekly, monthly } = await paymentsModel.salesSummary(
        todayStr,
        weekStartStr,
        monthStartStr,
        req.propertyId
      );

      res.json({
        success: true,
        dailyTotal: daily.dailyTotal || 0,
        dailyPaid: daily.dailyPaid || 0,
        dailyUnpaid: (daily.bookingTotal || 0) - (daily.bookingPaid || 0),
        dailyBookingPaid: daily.bookingPaid || 0,
        dailyReceiptPaid: daily.receiptPaid || 0,
        weeklyTotal: weekly.weeklyTotal || 0,
        weeklyPaid: weekly.weeklyPaid || 0,
        weeklyUnpaid: (weekly.bookingTotal || 0) - (weekly.bookingPaid || 0),
        weeklyBookingPaid: weekly.bookingPaid || 0,
        weeklyReceiptPaid: weekly.receiptPaid || 0,
        monthlyTotal: monthly.monthlyTotal || 0,
        monthlyPaid: monthly.monthlyPaid || 0,
        monthlyUnpaid: (monthly.bookingTotal || 0) - (monthly.bookingPaid || 0),
        monthlyBookingPaid: monthly.bookingPaid || 0,
        monthlyReceiptPaid: monthly.receiptPaid || 0
      });
    } catch (err) {
      console.error('Error fetching sales summary:', err);
      res.status(500).json({ success: false, message: 'Failed to fetch sales summary' });
    }
  },

  // Current open shift (auto-creates Shift 1 if none is open yet) plus its
  // running total, and the day's already-closed shifts with their totals.
  // The one card shown for every filter but "Today": Total / Cash / Non-cash of the period (?filter=, and ?from=&to= for "range").
  periodSummary: async (req, res) => {
    try {
      const period = periodCondition(String(req.query.filter || 'all'), req.query);
      if (!period) return res.status(400).json({ success: false, message: 'Pick the first and last day.' });
      const totals = await paymentsModel.getPeriodTotals(period.sql, period.params, req.propertyId);
      res.json({ success: true, ...totals });
    } catch (err) {
      console.error('Error fetching period summary:', err);
      res.status(500).json({ success: false, message: 'Failed to fetch the period summary' });
    }
  },

  // With ?day= (a past hotel day picked on the Payments page): that day's shifts only, nothing open (shift: null).
  currentShift: async (req, res) => {
    try {
      const shift = await paymentsModel.getCurrentShift(req.propertyId);
      const day = isDateKey(req.query.day) ? req.query.day : null;
      if (day && day !== paymentsModel._dateKey(shift.BUSINESS_DATE)) {
        const dayShifts = await paymentsModel.getShiftsForBusinessDate(day, req.propertyId);
        return res.json({ success: true, day, shift: null, pastShifts: dayShifts });
      }
      const totals = await paymentsModel.getShiftTotals(shift);
      const pastShifts = await paymentsModel.getShiftsForBusinessDate(shift.BUSINESS_DATE, req.propertyId);

      res.json({
        success: true,
        shift: { ...shift, ...totals },
        // Exclude the still-open current shift from the "past" list.
        pastShifts: pastShifts.filter((s) => s.IDNo !== shift.IDNo)
      });
    } catch (err) {
      console.error('Error fetching current payment shift:', err);
      res.status(500).json({ success: false, message: 'Failed to fetch current shift' });
    }
  },

  // One click: closes whichever shift is currently open and immediately
  // opens the next one (1 -> 2 -> 3 -> 1).
  endShift: async (req, res) => {
    try {
      const endedBy = req.user?.userId || null;
      const { closed, opened } = await paymentsModel.endCurrentShiftAndOpenNext(endedBy, req.propertyId);
      const closedTotals = await paymentsModel.getShiftTotals(closed);

      res.json({
        success: true,
        closedShift: { ...closed, ...closedTotals },
        newShift: opened
      });
    } catch (err) {
      console.error('Error ending payment shift:', err);
      res.status(500).json({ success: false, message: 'Failed to end shift' });
    }
  },

  // Data for printing one shift (?shift=1|2|3) or the whole business day (no shift) - see the Print buttons on the Payments page.
  shiftReport: async (req, res) => {
    try {
      const current = await paymentsModel.getCurrentShift(req.propertyId);
      const day = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(req.query.day || ''))
        ? req.query.day
        : paymentsModel._dateKey(current.BUSINESS_DATE);
      let shifts = await paymentsModel.getShiftsForBusinessDate(day, req.propertyId);
      shifts = shifts.sort((a, b) => a.IDNo - b.IDNo);
      const wanted = req.query.shift ? Number(req.query.shift) : null;
      if (wanted) shifts = shifts.filter((s) => s.SHIFT_NUMBER === wanted);
      const fmt = (d) => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      const out = [];
      for (const s of shifts) {
        out.push({
          shiftNumber: s.SHIFT_NUMBER,
          hours: `${fmt(s.STARTED_AT)} - ${s.ENDED_AT ? fmt(s.ENDED_AT) : 'now'}`,
          open: !s.ENDED_AT,
          lines: await paymentsModel.getShiftPaymentLines(s)
        });
      }
      const prop = res.locals.currentProperty || {};
      res.json({
        success: true,
        day,
        hotelName: prop.DISPLAY_NAME || prop.NAME || '',
        logo: prop.LOGO || '',
        preparedBy: req.user?.FULLNAME || req.user?.name || '',
        shifts: out
      });
    } catch (err) {
      console.error('Error building shift report:', err);
      res.status(500).json({ success: false, message: 'Failed to build the report' });
    }
  },

  // The "Collected Sales" pop-up: what was actually collected in the period selected on the page (?filter=, plus ?day= for a
  // picked day on "Today", ?from=&to= for "Choose days"). Today = the hotel day as the shift cards count it (up to now while
  // it is still running); the other filters are the same days the period card and the table use.
  todayPaidPayments: async (req, res) => {
    try {
      const filter = String(req.query.filter || 'today');
      let period;
      if (filter === 'today') {
        const w = await todayWindow(req.query.day, req.propertyId);
        period = w.endedAt
          ? { sql: (col) => `${col} >= ? AND ${col} < ?`, params: [w.startedAt, w.endedAt] }
          : { sql: (col) => `${col} >= ? AND ${col} < NOW()`, params: [w.startedAt] };
      } else {
        period = periodCondition(filter, req.query);
        if (!period) return res.status(400).json({ success: false, message: 'Pick the first and last day.' });
      }
      const payments = await paymentsModel.getCollectedPayments(period.sql, period.params, req.propertyId);
      const receipts = await paymentsModel.getCollectedReceipts(period.sql, period.params, req.propertyId);

      const paymentsTotal = payments.reduce((sum, row) => sum + Number(row.AMOUNT_PAID || 0), 0);
      const receiptsTotal = receipts.reduce((sum, row) => sum + Number(row.AMOUNT_PAID || 0), 0);

      res.json({
        success: true,
        payments,
        receipts,
        paymentsTotal,
        receiptsTotal,
        total: paymentsTotal + receiptsTotal,
        filter
      });
    } catch (err) {
      console.error('Error fetching today paid payments:', err);
      res.status(500).json({ success: false, message: 'Failed to fetch today paid payments' });
    }
  },

  breakdown: async (req, res) => {
    try {
      const bookingId = req.params.bookingId;
      const result = await paymentsModel.bookingBreakdown(bookingId, req.propertyId);
      if (!result) return res.status(404).json({ success: false, message: 'Booking not found' });
      lessReservationFee(result.booking);
      res.json({ success: true, ...result });
    } catch (err) {
      console.error('Error fetching breakdown:', err);
      res.status(500).json({ success: false, message: 'Failed to fetch breakdown' });
    }
  },

  breakdownReceipt: async (req, res) => {
    try {
      const bookingId = req.params.bookingId;
      const result = await paymentsModel.bookingBreakdown(bookingId, req.propertyId);
      if (!result) return res.status(404).send('Booking not found');
      lessReservationFee(result.booking);

      const paymentIdsParam = req.query.paymentIds || '';
      const selectedPaymentIds = paymentIdsParam
        .split(',')
        .map((id) => parseInt(id, 10))
        .filter((id) => Number.isInteger(id) && id > 0);

      let payments = result.payments || [];
      if (selectedPaymentIds.length > 0) {
        const selectedSet = new Set(selectedPaymentIds);
        payments = payments.filter((payment) => selectedSet.has(Number(payment.IDNo)));
      }

      if (!payments.length) {
        return res.status(400).send('No payments selected for receipt');
      }

      const receiptData = buildReceiptDataFromPayments(
        result.booking,
        payments,
        req.user?.FULLNAME || ''
      );

      const context = await getReceiptRenderContext(receiptData, req.query.embed, req.propertyId);
      res.render('payments/payment_receipt', context);
    } catch (err) {
      console.error('Error rendering breakdown receipt:', err);
      res.status(500).send('Failed to load breakdown receipt');
    }
  },

  getPaymentsByBooking: async (req, res) => {
    try {
      const { bookingId } = req.params;
      const data = await paymentsModel.listPayments({ bookingId, propertyId: req.propertyId, includeMates: true });
      res.json({ success: true, data });
    } catch (err) {
      console.error('Error getting payments by booking:', err);
      res.status(500).json({ success: false, message: 'Failed to get payments' });
    }
  },

  groupBreakdown: async (req, res) => {
    try {
      const bookingId = req.params.bookingId;
      const result = await paymentsModel.groupBookingBreakdown(bookingId, req.propertyId);
      if (!result) {
        // Not a group booking, or booking not found - return 200 with flag
        return res.json({ success: false, isGroup: false, message: 'Not a group booking or booking not found' });
      }
      res.json({ success: true, ...result });
    } catch (err) {
      console.error('Error fetching group breakdown:', err);
      res.status(500).json({ success: false, message: 'Failed to fetch group breakdown' });
    }
  }
};

module.exports = paymentsController;


