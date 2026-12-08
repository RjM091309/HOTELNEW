const { queryDatabasePromise, pool } = require('../config/database');
const { getMasterGroupMates } = require('../helpers/masterBilling');
const { countedRoom } = require('../utils/cancelledRooms');

// One row per PAYMENT: the lines saved together for one bill (same moment, method and cashier; refunds apart) are one
// payment, e.g. a one-bill group paying room, extension and services at once. HOLDER = the booking that carries the bill.
// Named "p" with the payment column names, so the date / method filters read it like the payments table. Takes the
// property id as its only parameter.
const PAYMENT_ROWS = `(
  SELECT MIN(pm.IDNo) AS IDNo, SUM(pm.AMOUNT_PAID) AS AMOUNT_PAID, pm.PAYMENT_DATE, pm.PAYMENT_METHOD, pm.ENCODED_BY,
         k.HOLDER, MAX(k.IS_MASTER) AS IS_MASTER,
         IF(COUNT(DISTINCT COALESCE(pm.ROOM_BOOKING_ID, pm.BOOKING_ID)) = 1, MIN(COALESCE(pm.ROOM_BOOKING_ID, pm.BOOKING_ID)), k.HOLDER) AS BOOKING_ID,
         GROUP_CONCAT(DISTINCT rr.ROOM_NUMBER ORDER BY rr.ROOM_NUMBER SEPARATOR ', ') AS ROOM_LIST,
         GROUP_CONCAT(DISTINCT cc.NAME SEPARATOR ', ') AS GUEST_LIST
    FROM payments pm
    JOIN (SELECT bk.IDNo, bk.ROOM_ID, bk.CUSTOMER_ID, COALESCE(m.MAIN_ID, bk.IDNo) AS HOLDER, IF(m.MAIN_ID IS NULL, 0, 1) AS IS_MASTER
            FROM booking bk
            LEFT JOIN (SELECT g.IDNo AS GID, MIN(x.IDNo) AS MAIN_ID FROM group_booking g JOIN booking x ON x.GROUP_BOOKING_ID = g.IDNo AND x.ACTIVE = 1
                        WHERE g.BILLING_TYPE = 1 GROUP BY g.IDNo) m ON m.GID = bk.GROUP_BOOKING_ID
           WHERE bk.ACTIVE = 1 AND bk.PROPERTY_ID = ?) k ON k.IDNo = pm.BOOKING_ID
    LEFT JOIN booking rb ON rb.IDNo = COALESCE(pm.ROOM_BOOKING_ID, pm.BOOKING_ID)
    LEFT JOIN room rr ON rr.IDNo = rb.ROOM_ID
    LEFT JOIN customer cc ON cc.IDNo = rb.CUSTOMER_ID
   WHERE pm.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')
   GROUP BY k.HOLDER, pm.PAYMENT_DATE, pm.PAYMENT_METHOD, pm.ENCODED_BY, (pm.PAYMENT_TYPE = 'refund')
) p`;

// The bill a payment row belongs to: the whole group for a one-bill group, otherwise the booking itself.
const ON_BILL = (alias) => `(${alias}.IDNo = p.HOLDER OR (p.IS_MASTER = 1 AND ${alias}.GROUP_BOOKING_ID = hb.GROUP_BOOKING_ID AND ${alias}.ACTIVE = 1))`;
const BILL_TOTAL = `(SELECT COALESCE(SUM(
    IF(s.GROUP_BOOKING_ID IS NULL OR ${countedRoom('s')},
       COALESCE(sb.ROOM_CHARGE * sb.QTY, 0) + COALESCE(sb.AMENITIES_CHARGE, 0) + COALESCE(sb.LATE_CHECKOUT_CHARGE, 0)
       + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = s.IDNo AND bs.ACTIVE = 1), 0)
       + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = s.IDNo AND be.ACTIVE = 1), 0), 0)
    + COALESCE(sb.CANCELLATION_PENALTY, 0)), 0)
  FROM booking s JOIN billing sb ON sb.BOOKING_ID = s.IDNo AND sb.ACTIVE = 1 WHERE ${ON_BILL('s')})`;
const BILL_LESS = `(SELECT COALESCE(SUM(COALESCE(sb.DISCOUNT_AMOUNT, 0) + COALESCE(sb.RESERVATION_FEE, 0)), 0)
  FROM booking s JOIN billing sb ON sb.BOOKING_ID = s.IDNo AND sb.ACTIVE = 1 WHERE ${ON_BILL('s')})`;
const BILL_PAID = `(SELECT COALESCE(SUM(p2.AMOUNT_PAID), 0) FROM payments p2 JOIN booking s ON s.IDNo = p2.BOOKING_ID
  WHERE ${ON_BILL('s')} AND p2.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'security_deposit_refund')
    AND NOT (p2.PAYMENT_METHOD IN ('credit', 'marker') AND p2.SETTLED_DATE IS NULL))`;
const ROW_FROM = `FROM ${PAYMENT_ROWS}
      JOIN booking b ON b.IDNo = p.BOOKING_ID
      JOIN booking hb ON hb.IDNo = p.HOLDER
      LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
      LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      LEFT JOIN billing bill ON bill.BOOKING_ID = hb.IDNo AND bill.ACTIVE = 1
      LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY`;
// shown to the peso: a group's average room price can leave a stray centavo
const PESOS = (expr) => `IF(ABS((${expr}) - ROUND(${expr})) < 0.05, ROUND(${expr}), (${expr}))`;

const PAYMENTS_TABLE_ORDER_MAP = {
  BOOKING_ID: 'b.IDNo',
  PAYMENT_ID: 'p.IDNo',
  GUEST_NAME: 'c.NAME',
  ROOM_NUMBER: 'r.ROOM_NUMBER',
  CONFIRMATION_NUMBER: 'b.CONFIRMATION_NUMBER',
  TOTAL_AMOUNT: 'TOTAL_AMOUNT',
  TOTAL_PAID: 'TOTAL_PAID',
  DISCOUNT_AMOUNT: 'DISCOUNT_AMOUNT',
  LAST_PAYMENT_AMOUNT: 'p.AMOUNT_PAID',
  BALANCE: 'BALANCE',
  PAYMENT_STATUS: 'bill.PAYMENT_STATUS',
  PAYMENT_METHOD: 'p.PAYMENT_METHOD',
  LAST_PAYMENT_DATE: 'p.PAYMENT_DATE',
  PROCESSED_BY_NAME: 'u.FULLNAME'
};

const paymentsModel = {
  listPayments: async (filters = {}, limit = 200) => {
    const { bookingId, type, method, from, to, propertyId } = filters;
    const clauses = [];
    const params = [];
    // Security deposits live in their own table — never return legacy rows from payments
    clauses.push("p.PAYMENT_TYPE NOT IN ('security_deposit')");
    if (propertyId) { clauses.push('b.PROPERTY_ID = ?'); params.push(propertyId); }
    if (bookingId) {
      // Master Billing: the main room's list also shows what was paid for the other rooms' services.
      // (cancelled rooms too: what was paid on them stays on the group's bill, less what was refunded)
      const master = filters.includeMates ? await getMasterGroupMates(bookingId) : {};
      if (master.allMates && master.allMates.length) {
        clauses.push("(p.BOOKING_ID = ? OR (p.BOOKING_ID IN (?) AND p.PAYMENT_TYPE IN ('service', 'extended', 'cancellation_fee', 'refund')))");
        params.push(bookingId, master.allMates.map((x) => x.id));
      } else {
        clauses.push('p.BOOKING_ID = ?'); params.push(bookingId);
      }
    }
    if (type) { clauses.push('p.PAYMENT_TYPE = ?'); params.push(type); }
    if (method) { clauses.push('p.PAYMENT_METHOD = ?'); params.push(method); }
    if (from) { clauses.push('DATE(p.PAYMENT_DATE) >= DATE(?)'); params.push(from); }
    if (to) { clauses.push('DATE(p.PAYMENT_DATE) <= DATE(?)'); params.push(to); }
    const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const sql = `SELECT 
        p.IDNo,
        p.BOOKING_ID,
        p.BOOKING_EXTENSION_ID,
        p.BOOKING_SERVICE_ID,
        p.AMOUNT_PAID,
        p.PAYMENT_METHOD,
        p.PAYMENT_TYPE,
        p.PAYMENT_DATE,
        p.SETTLED_DATE,
        p.ENCODED_BY,
        p.REMARKS,
        p.REFERENCE_NO,
        b.CONFIRMATION_NUMBER,
        c.NAME AS GUEST_NAME,
        r.ROOM_NUMBER,
        u.FULLNAME AS NAME,
        -- the service a payment is on, and whether that line was removed since (its money is then the guest's credit)
        COALESCE(NULLIF(bsx.CUSTOM_NAME, ''), svx.SERVICE_NAME) AS SERVICE_NAME,
        bsx.ACTIVE AS SERVICE_ACTIVE
      FROM payments p
      LEFT JOIN booking b ON b.IDNo = p.BOOKING_ID
      LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
      LEFT JOIN room r ON r.IDNo = b.ROOM_ID
      LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY
      LEFT JOIN booking_service bsx ON bsx.IDNo = p.BOOKING_SERVICE_ID
      LEFT JOIN services svx ON svx.IDNo = bsx.SERVICE_ID
      ${whereSql}
      ORDER BY p.PAYMENT_DATE DESC, p.IDNo DESC
      LIMIT ?`;
    params.push(Number(limit));
    const [rows] = await pool.promise().query(sql, params);
    return rows;
  },

  // The Payments table's Payment Status filter, as a condition on the same BALANCE / TOTAL_AMOUNT the table shows, decided
  // the same way as its status label (views/payments/payments.ejs): Paid = nothing left to pay (not the "Credit" rows: a
  // credit / marker payment on a bill whose credit is not settled yet), Partial = some left but less than the total,
  // Unpaid = the whole total left. Only these three values; anything else = no condition.
  paymentStatusCondition: (status) => {
    const owed = `(${BILL_TOTAL} - ${BILL_LESS} - ${BILL_PAID})`;
    const balance = `IF(ABS(${owed}) < 1, 0, ${owed})`;
    const total = PESOS(BILL_TOTAL);
    const onCredit = `(LOWER(p.PAYMENT_METHOD) IN ('credit', 'marker') AND EXISTS (
      SELECT 1 FROM payments p_credit JOIN booking s ON s.IDNo = p_credit.BOOKING_ID
      WHERE ${ON_BILL('s')} AND p_credit.PAYMENT_METHOD IN ('credit', 'marker') AND p_credit.SETTLED_DATE IS NULL))`;
    if (status === 'paid') return `AND ${balance} <= 0 AND NOT ${onCredit}`;
    if (status === 'partial') return `AND ${balance} > 0 AND ${balance} < ${total}`;
    if (status === 'unpaid') return `AND ${balance} > 0 AND ${balance} >= ${total}`;
    return '';
  },

  // The Payments menu: one row per payment (see PAYMENT_ROWS). TOTAL_AMOUNT / TOTAL_PAID / BALANCE are those of the
  // bill the payment is on and repeat on every row of that bill.
  countDatatable: async (searchCondition, searchParams, propertyId) => {
    const countQuery = `SELECT COUNT(*) as total ${ROW_FROM} WHERE 1 = 1 ${searchCondition}`;
    const [countResult] = await pool.promise().query(countQuery, [propertyId, ...searchParams]);
    return countResult[0].total;
  },

  sumFilteredAmount: async (searchCondition, searchParams, propertyId) => {
    const sumQuery = `SELECT COALESCE(SUM(p.AMOUNT_PAID), 0) as total ${ROW_FROM} WHERE 1 = 1 ${searchCondition}`;
    const [sumResult] = await pool.promise().query(sumQuery, [propertyId, ...searchParams]);
    return sumResult[0].total;
  },

  fetchDatatable: async (searchCondition, searchParams, orderBy, orderDir, length, start, propertyId) => {
    const sortDir = String(orderDir).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const sortColumn = PAYMENTS_TABLE_ORDER_MAP[orderBy] || 'p.IDNo';
    const owed = `${BILL_TOTAL} - ${BILL_LESS} - ${BILL_PAID}`;
    const dataQuery = `
      SELECT
        p.BOOKING_ID,
        p.IDNo AS PAYMENT_ID,
        b.CONFIRMATION_NUMBER,
        c.NAME AS GUEST_NAME,
        p.ROOM_LIST AS ROOM_NUMBER,
        bill.PAYMENT_STATUS,
        p.PAYMENT_METHOD AS PAYMENT_METHOD,
        EXISTS (
          SELECT 1 FROM payments p_credit JOIN booking s ON s.IDNo = p_credit.BOOKING_ID
          WHERE ${ON_BILL('s')}
            AND p_credit.PAYMENT_METHOD IN ('credit', 'marker')
            AND p_credit.SETTLED_DATE IS NULL
        ) AS HAS_UNSETTLED_CREDIT,
        p.PAYMENT_DATE AS LAST_PAYMENT_DATE,
        ${PESOS('p.AMOUNT_PAID')} AS LAST_PAYMENT_AMOUNT,
        u.FULLNAME AS PROCESSED_BY_NAME,
        ${PESOS(BILL_TOTAL)} AS TOTAL_AMOUNT,
        COALESCE(bill.DISCOUNT_AMOUNT, 0) AS DISCOUNT_AMOUNT,
        ${BILL_PAID} AS TOTAL_PAID,
        IF(ABS(${owed}) < 1, 0, ${owed}) AS BALANCE,
        b.ENCODED_DT AS BOOKING_DATE
      ${ROW_FROM}
      WHERE 1 = 1 ${searchCondition}
      ORDER BY ${sortColumn} ${sortDir}, p.IDNo ${sortDir}
      LIMIT ? OFFSET ?
    `;
    const dataParams = [propertyId, ...searchParams, parseInt(length), parseInt(start)];
    const [rows] = await pool.promise().query(dataQuery, dataParams);
    return rows;
  },

  // The "Collected Sales" pop-up: every booking payment actually collected in the period selected on the Payments page.
  // Same exclusions as the shift / period cards (getShiftTotals, getPeriodTotals), so its total matches them.
  // `dateSql(col)` gives the period's condition on a date column (null = no date limit); `dateParams` are its values.
  getCollectedPayments: async (dateSql, dateParams, propertyId) => {
    const dateCondition = dateSql ? dateSql('p.PAYMENT_DATE') : '1 = 1';

    const [rows] = await pool.promise().query(
      `SELECT
         p.IDNo,
         p.BOOKING_ID,
         p.AMOUNT_PAID,
         p.PAYMENT_METHOD,
         p.PAYMENT_TYPE,
         p.PAYMENT_DATE,
         c.NAME AS GUEST_NAME,
         r.ROOM_NUMBER,
         b.CONFIRMATION_NUMBER,
         u.FULLNAME AS PROCESSED_BY_NAME
       FROM payments p
       JOIN booking b ON b.IDNo = p.BOOKING_ID
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY
       WHERE ${dateCondition}
         AND b.PROPERTY_ID = ?
         AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')
         AND (p.PAYMENT_METHOD NOT IN ('credit', 'marker') OR p.SETTLED_DATE IS NOT NULL)
       ORDER BY p.IDNo DESC`,
      [...dateParams, propertyId]
    );
    return rows;
  },

  // Standalone receipts (Receipt menu) collected in the same period, for the "Collected Sales" pop-up.
  getCollectedReceipts: async (dateSql, dateParams, propertyId) => {
    const dateCondition = dateSql ? dateSql('p.PAYMENT_DATE') : '1 = 1';
    const params = [...dateParams, propertyId];

    const [rows] = await pool.promise().query(
      `SELECT
         p.IDNo,
         pr.RECEIPT_NO,
         pr.ROOM_NO AS ROOM_NUMBER,
         pr.RECEIVED_FROM AS GUEST_NAME,
         p.AMOUNT_PAID,
         p.PAYMENT_METHOD,
         p.PAYMENT_DATE,
         pr.RECEIVED_BY AS PROCESSED_BY_NAME,
         p.REMARKS AS PURPOSE
       FROM payments p
       LEFT JOIN payment_receipt pr ON pr.PAYMENT_ID = p.IDNo
       WHERE p.PAYMENT_TYPE = 'receipt' AND ${dateCondition} AND p.PROPERTY_ID = ?
       ORDER BY p.IDNo DESC`,
      params
    );
    return rows;
  },

  salesSummary: async (todayStr, weekStartStr, monthStartStr, propertyId) => {
    // Sales based on PAYMENT_DATE (kailan talaga pumasok ang bayad)
    // Discount entries are excluded (PAYMENT_TYPE != 'discount')
    // "Paid" excludes credit/marker entries that haven't been settled yet (see creditModel),
    // so it reflects cash actually collected instead of double-counting outstanding credit as revenue.
    const collectedCase = `CASE WHEN p.PAYMENT_METHOD NOT IN ('credit', 'marker') OR p.SETTLED_DATE IS NOT NULL THEN p.AMOUNT_PAID ELSE 0 END`;

    const [daily] = await pool.promise().query(
      `SELECT
         COALESCE(SUM(p.AMOUNT_PAID), 0) AS totalAmount,
         COALESCE(SUM(${collectedCase}), 0) AS paidAmount
       FROM payments p
       JOIN booking b ON b.IDNo = p.BOOKING_ID
       WHERE DATE(p.PAYMENT_DATE) = ?
         AND b.PROPERTY_ID = ?
         AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')`,
      [todayStr, propertyId]
    );

    const [weekly] = await pool.promise().query(
      `SELECT
         COALESCE(SUM(p.AMOUNT_PAID), 0) AS totalAmount,
         COALESCE(SUM(${collectedCase}), 0) AS paidAmount
       FROM payments p
       JOIN booking b ON b.IDNo = p.BOOKING_ID
       WHERE DATE(p.PAYMENT_DATE) >= ?
         AND b.PROPERTY_ID = ?
         AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')`,
      [weekStartStr, propertyId]
    );

    const [monthly] = await pool.promise().query(
      `SELECT
         COALESCE(SUM(p.AMOUNT_PAID), 0) AS totalAmount,
         COALESCE(SUM(${collectedCase}), 0) AS paidAmount
       FROM payments p
       JOIN booking b ON b.IDNo = p.BOOKING_ID
       WHERE DATE(p.PAYMENT_DATE) >= ?
         AND b.PROPERTY_ID = ?
         AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')`,
      [monthStartStr, propertyId]
    );

    // Standalone receipts (Receipt menu) — income only, not guest booking balance
    const [dailyReceipts] = await pool.promise().query(
      `SELECT COALESCE(SUM(AMOUNT_PAID), 0) AS amount
       FROM payments
       WHERE PAYMENT_TYPE = 'receipt' AND DATE(PAYMENT_DATE) = ? AND PROPERTY_ID = ?`,
      [todayStr, propertyId]
    );

    const [weeklyReceipts] = await pool.promise().query(
      `SELECT COALESCE(SUM(AMOUNT_PAID), 0) AS amount
       FROM payments
       WHERE PAYMENT_TYPE = 'receipt' AND DATE(PAYMENT_DATE) >= ? AND PROPERTY_ID = ?`,
      [weekStartStr, propertyId]
    );

    const [monthlyReceipts] = await pool.promise().query(
      `SELECT COALESCE(SUM(AMOUNT_PAID), 0) AS amount
       FROM payments
       WHERE PAYMENT_TYPE = 'receipt' AND DATE(PAYMENT_DATE) >= ? AND PROPERTY_ID = ?`,
      [monthStartStr, propertyId]
    );

    const dailyReceiptAmount = parseFloat(dailyReceipts[0]?.amount || 0);
    const weeklyReceiptAmount = parseFloat(weeklyReceipts[0]?.amount || 0);
    const monthlyReceiptAmount = parseFloat(monthlyReceipts[0]?.amount || 0);

    const dailyBookingTotal = parseFloat(daily[0]?.totalAmount || 0);
    const dailyBookingPaid = parseFloat(daily[0]?.paidAmount || 0);
    const weeklyBookingTotal = parseFloat(weekly[0]?.totalAmount || 0);
    const weeklyBookingPaid = parseFloat(weekly[0]?.paidAmount || 0);
    const monthlyBookingTotal = parseFloat(monthly[0]?.totalAmount || 0);
    const monthlyBookingPaid = parseFloat(monthly[0]?.paidAmount || 0);

    return {
      daily: {
        dailyTotal: dailyBookingTotal + dailyReceiptAmount,
        dailyPaid: dailyBookingPaid + dailyReceiptAmount,
        bookingTotal: dailyBookingTotal,
        bookingPaid: dailyBookingPaid,
        receiptPaid: dailyReceiptAmount
      },
      weekly: {
        weeklyTotal: weeklyBookingTotal + weeklyReceiptAmount,
        weeklyPaid: weeklyBookingPaid + weeklyReceiptAmount,
        bookingTotal: weeklyBookingTotal,
        bookingPaid: weeklyBookingPaid,
        receiptPaid: weeklyReceiptAmount
      },
      monthly: {
        monthlyTotal: monthlyBookingTotal + monthlyReceiptAmount,
        monthlyPaid: monthlyBookingPaid + monthlyReceiptAmount,
        bookingTotal: monthlyBookingTotal,
        bookingPaid: monthlyBookingPaid,
        receiptPaid: monthlyReceiptAmount
      }
    };
  },

  bookingBreakdown: async (bookingId, propertyId) => {
    const [rows] = await pool.promise().query(
      `SELECT
         b.IDNo AS BOOKING_ID,
         b.CONFIRMATION_NUMBER,
         c.NAME AS GUEST_NAME,
         r.ROOM_NUMBER,
         rt.NAME AS ROOM_TYPE,
         bill.ROOM_CHARGE,
         bill.QTY,
         bill.AMENITIES_CHARGE,
         bill.SERVICES_CHARGE,
         bill.LATE_CHECKOUT_CHARGE,
         bill.CANCELLATION_PENALTY,
         bill.RESERVATION_FEE,
         bill.DISCOUNT_AMOUNT,
         bill.PAYMENT_STATUS AS ROOM_PAYMENT_STATUS,
         bill.IDNo AS BILLING_ID,
         COALESCE(bill.ROOM_CHARGE * bill.QTY, 0) AS ROOM_TOTAL,
         COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0) AS SERVICES_TOTAL,
         COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0) AS EXTENSIONS_TOTAL,
         (
           COALESCE(bill.ROOM_CHARGE * bill.QTY, 0) +
           COALESCE(bill.AMENITIES_CHARGE, 0) +
           COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) +
           COALESCE(bill.CANCELLATION_PENALTY, 0) +
           COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0) +
           COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
         ) AS TOTAL_AMOUNT,
         COALESCE((SELECT SUM(p.AMOUNT_PAID) FROM payments p WHERE p.BOOKING_ID = b.IDNo AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)), 0) AS TOTAL_PAID,
         (
           COALESCE(bill.ROOM_CHARGE * bill.QTY, 0) +
           COALESCE(bill.AMENITIES_CHARGE, 0) +
           COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) +
           COALESCE(bill.CANCELLATION_PENALTY, 0) +
           COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0) +
           COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
         ) - COALESCE((SELECT SUM(p.AMOUNT_PAID) FROM payments p WHERE p.BOOKING_ID = b.IDNo AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)), 0) - COALESCE(bill.DISCOUNT_AMOUNT, 0) AS BALANCE
       FROM booking b
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
       LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo
       WHERE b.IDNo = ? AND b.PROPERTY_ID = ? AND b.ACTIVE = 1`,
      [bookingId, propertyId]
    );

    const booking = rows[0];
    if (!booking) return null;

    const [services] = await pool.promise().query(
      `SELECT 
         CASE 
           WHEN bs.SERVICE_ID = -1 AND bs.CUSTOM_NAME IS NOT NULL
           THEN bs.CUSTOM_NAME
           ELSE s.SERVICE_NAME
         END as SERVICE_NAME,
         bs.QTY, 
         bs.TOTAL_COST, 
         bs.STATUS, 
         bs.ACTIVE, 
         bs.EDITED_DT, 
         bs.EDITED_BY, 
         bs.REMARKS, 
         bs.IDNo AS BOOKING_SERVICE_ID, 
         u.FULLNAME AS EDITED_BY_NAME
       FROM booking_service bs
       LEFT JOIN services s ON bs.SERVICE_ID = s.IDNo
       LEFT JOIN user_info u ON u.IDNo = bs.EDITED_BY
       WHERE bs.BOOKING_ID = ? AND bs.ACTIVE = 1`, [bookingId]
    );

    const [extensions] = await pool.promise().query(
      `SELECT be.EXTEND_DATE, be.QTY, be.COST, be.PAYMENT_STATUS, be.ACTIVE, be.EDITED_DT, be.EDITED_BY, be.REMARKS, u.FULLNAME AS EDITED_BY_NAME
       FROM booking_extension be
       LEFT JOIN user_info u ON u.IDNo = be.EDITED_BY
       WHERE be.BOOKING_ID = ?`, [bookingId]
    );

    const [payments] = await pool.promise().query(
      `SELECT p.IDNo, p.AMOUNT_PAID, p.PAYMENT_METHOD, p.PAYMENT_TYPE, p.PAYMENT_DATE, p.SETTLED_DATE, p.REMARKS, p.BOOKING_SERVICE_ID, u.FULLNAME AS NAME
       FROM payments p
       LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY
       WHERE p.BOOKING_ID = ?
       ORDER BY p.PAYMENT_DATE DESC, p.IDNo DESC`, [bookingId]
    );

    // Master Billing (one bill per group): the main booking's breakdown is the GROUP's - the other rooms' services, extended
    // nights, penalties and the payments made for them are part of it (labelled with the room).
    const master = await getMasterGroupMates(bookingId);
    if (master.allMates && master.allMates.length) {
      // charges: of the rooms that stay (a cancelled room: only its fee); money: of every room
      const allIds = master.allMates.map((x) => x.id);
      const mateIds = master.mates.length ? master.mates.map((x) => x.id) : [0];
      // a cancelled MAIN room while other rooms stay: its own services and extended nights are not charged
      const [[mainRow]] = await pool.promise().query('SELECT COALESCE(IS_CANCELLED, 0) AS cancelled FROM booking WHERE IDNo = ?', [bookingId]);
      if (master.mates.length && Number(mainRow && mainRow.cancelled) === 1) {
        booking.TOTAL_AMOUNT = (parseFloat(booking.TOTAL_AMOUNT) || 0) - (parseFloat(booking.SERVICES_TOTAL) || 0) - (parseFloat(booking.EXTENSIONS_TOTAL) || 0);
        booking.SERVICES_TOTAL = 0;
        booking.EXTENSIONS_TOTAL = 0;
        services.length = 0;
        extensions.length = 0;
      }
      const [mateSvc] = await pool.promise().query(
        `SELECT CASE WHEN bs.SERVICE_ID = -1 AND bs.CUSTOM_NAME IS NOT NULL THEN bs.CUSTOM_NAME ELSE s.SERVICE_NAME END AS SERVICE_NAME,
                bs.QTY, bs.TOTAL_COST, bs.STATUS, bs.ACTIVE, bs.EDITED_DT, bs.EDITED_BY, bs.REMARKS, bs.IDNo AS BOOKING_SERVICE_ID, r.ROOM_NUMBER
           FROM booking_service bs
           LEFT JOIN services s ON bs.SERVICE_ID = s.IDNo
           JOIN booking mb ON mb.IDNo = bs.BOOKING_ID
           LEFT JOIN room r ON r.IDNo = mb.ROOM_ID
          WHERE bs.BOOKING_ID IN (?) AND bs.ACTIVE = 1 ORDER BY bs.BOOKING_ID, bs.IDNo`, [mateIds]);
      const [mateExt] = await pool.promise().query(
        `SELECT be.EXTEND_DATE, be.QTY, be.COST, be.PAYMENT_STATUS, be.ACTIVE, be.EDITED_DT, be.EDITED_BY, be.REMARKS, r.ROOM_NUMBER
           FROM booking_extension be
           JOIN booking mb ON mb.IDNo = be.BOOKING_ID
           LEFT JOIN room r ON r.IDNo = mb.ROOM_ID
          WHERE be.BOOKING_ID IN (?) AND be.ACTIVE = 1 AND be.QTY > 0 ORDER BY be.BOOKING_ID, be.EXTEND_DATE`, [mateIds]);
      const [matePen] = await pool.promise().query(
        `SELECT COALESCE(SUM(bill.CANCELLATION_PENALTY), 0) AS pen FROM billing bill WHERE bill.BOOKING_ID IN (?) AND bill.ACTIVE = 1`, [allIds]);
      const [matePay] = await pool.promise().query(
        `SELECT p.IDNo, p.AMOUNT_PAID, p.PAYMENT_METHOD, p.PAYMENT_TYPE, p.PAYMENT_DATE, p.REMARKS, p.BOOKING_SERVICE_ID, p.SETTLED_DATE, u.FULLNAME AS NAME, r.ROOM_NUMBER
           FROM payments p
           LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY
           JOIN booking mb ON mb.IDNo = p.BOOKING_ID
           LEFT JOIN room r ON r.IDNo = mb.ROOM_ID
          WHERE p.BOOKING_ID IN (?) AND p.PAYMENT_TYPE IN ('service', 'extended', 'cancellation_fee', 'refund')
          ORDER BY p.PAYMENT_DATE DESC, p.IDNo DESC`, [allIds]);

      let extraTotal = 0;
      mateSvc.forEach((m) => { extraTotal += parseFloat(m.TOTAL_COST) || 0; services.push(Object.assign({}, m, { SERVICE_NAME: `${m.SERVICE_NAME || 'Service'} · Room ${m.ROOM_NUMBER || ''}` })); });
      mateExt.forEach((m) => { extraTotal += (parseFloat(m.COST) || 0) * (parseInt(m.QTY, 10) || 0); extensions.push(m); });
      const penalty = parseFloat(matePen[0] && matePen[0].pen) || 0;
      extraTotal += penalty;
      const isCredit = (x) => ['credit', 'marker'].includes(String(x.PAYMENT_METHOD || '').toLowerCase()) && !x.SETTLED_DATE;
      let extraPaid = 0;
      matePay.forEach((m) => { if (!isCredit(m)) extraPaid += parseFloat(m.AMOUNT_PAID) || 0; payments.push(Object.assign({}, m, { REMARKS: m.REMARKS ? `${m.REMARKS} (Room ${m.ROOM_NUMBER})` : `Room ${m.ROOM_NUMBER}` })); });

      booking.SERVICES_TOTAL = (parseFloat(booking.SERVICES_TOTAL) || 0) + mateSvc.reduce((t2, m) => t2 + (parseFloat(m.TOTAL_COST) || 0), 0);
      booking.CANCELLATION_PENALTY = (parseFloat(booking.CANCELLATION_PENALTY) || 0) + penalty;
      booking.TOTAL_AMOUNT = (parseFloat(booking.TOTAL_AMOUNT) || 0) + extraTotal;
      booking.TOTAL_PAID = (parseFloat(booking.TOTAL_PAID) || 0) + extraPaid;
      booking.BALANCE = booking.TOTAL_AMOUNT - booking.TOTAL_PAID - (parseFloat(booking.DISCOUNT_AMOUNT) || 0);
    }

    return { booking, services, extensions, payments };
  },

  // Get group booking breakdown - for all bookings in a group
  groupBookingBreakdown: async (bookingId, propertyId) => {
    // First, get the group_id from the booking
    const [groupInfo] = await pool.promise().query(
      `SELECT GROUP_BOOKING_ID FROM booking WHERE IDNo = ? AND PROPERTY_ID = ? AND ACTIVE = 1`,
      [bookingId, propertyId]
    );

    const groupId = groupInfo[0]?.GROUP_BOOKING_ID;

    if (!groupId) {
      // Not a group booking, return null
      return null;
    }

    // Get all bookings in the group
    const [allBookings] = await pool.promise().query(
      `SELECT IDNo AS BOOKING_ID FROM booking WHERE GROUP_BOOKING_ID = ? AND ACTIVE = 1 ORDER BY IDNo`,
      [groupId]
    );

    const bookingIds = allBookings.map(b => b.BOOKING_ID);

    // Get group booking details
    const [groupDetails] = await pool.promise().query(
      `SELECT 
        gb.IDNo AS GROUP_ID,
        gb.GROUP_NAME,
        gb.GROUP_DISCOUNT,
        gb.GROUP_RESERVATION_FEE
      FROM group_booking gb
      WHERE gb.IDNo = ?`,
      [groupId]
    );

    const groupInfoRow = groupDetails[0];

    // Get breakdown for all bookings in the group
    const [rows] = await pool.promise().query(
      `SELECT 
         b.IDNo AS BOOKING_ID,
         b.GROUP_BOOKING_ID,
         b.CONFIRMATION_NUMBER,
         c.NAME AS GUEST_NAME,
         r.ROOM_NUMBER,
         rt.NAME AS ROOM_TYPE,
         bill.ROOM_CHARGE,
         bill.QTY,
         bill.AMENITIES_CHARGE,
         bill.SERVICES_CHARGE,
         bill.LATE_CHECKOUT_CHARGE,
         bill.CANCELLATION_PENALTY,
         bill.RESERVATION_FEE,
         bill.DISCOUNT_AMOUNT,
         bill.PAYMENT_STATUS AS ROOM_PAYMENT_STATUS,
         bill.IDNo AS BILLING_ID,
         COALESCE(bill.ROOM_CHARGE * bill.QTY, 0) AS ROOM_TOTAL,
         COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0) AS SERVICES_TOTAL,
         COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0) AS EXTENSIONS_TOTAL,
         (
           COALESCE(bill.ROOM_CHARGE * bill.QTY, 0) +
           COALESCE(bill.AMENITIES_CHARGE, 0) +
           COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) +
           COALESCE(bill.CANCELLATION_PENALTY, 0) +
           COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0) +
           COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
         ) AS TOTAL_AMOUNT,
         COALESCE((SELECT SUM(p.AMOUNT_PAID) FROM payments p WHERE p.BOOKING_ID = b.IDNo AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)), 0) AS TOTAL_PAID,
         (
           COALESCE(bill.ROOM_CHARGE * bill.QTY, 0) +
           COALESCE(bill.AMENITIES_CHARGE, 0) +
           COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) +
           COALESCE(bill.CANCELLATION_PENALTY, 0) +
           COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0) +
           COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
         ) - COALESCE((SELECT SUM(p.AMOUNT_PAID) FROM payments p WHERE p.BOOKING_ID = b.IDNo AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)), 0) - COALESCE(bill.DISCOUNT_AMOUNT, 0) AS BALANCE
       FROM booking b
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
       LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo
       WHERE b.GROUP_BOOKING_ID = ? AND b.ACTIVE = 1
       ORDER BY r.ROOM_NUMBER, b.IDNo`,
      [groupId]
    );

    // Get all services for all bookings in the group
    const [services] = await pool.promise().query(
      `SELECT s.SERVICE_NAME, bs.QTY, bs.TOTAL_COST, bs.STATUS, bs.ACTIVE, bs.EDITED_DT, bs.EDITED_BY, bs.REMARKS, bs.IDNo AS BOOKING_SERVICE_ID, bs.BOOKING_ID, u.FULLNAME AS EDITED_BY_NAME, r.ROOM_NUMBER
       FROM booking_service bs
       JOIN booking b ON bs.BOOKING_ID = b.IDNo
       JOIN services s ON bs.SERVICE_ID = s.IDNo
       LEFT JOIN user_info u ON u.IDNo = bs.EDITED_BY
       LEFT JOIN room r ON b.ROOM_ID = r.IDNo
       WHERE b.GROUP_BOOKING_ID = ? AND bs.ACTIVE = 1
       ORDER BY r.ROOM_NUMBER, b.IDNo, bs.IDNo`, [groupId]
    );

    // Get all extensions for all bookings in the group
    const [extensions] = await pool.promise().query(
      `SELECT be.EXTEND_DATE, be.QTY, be.COST, be.PAYMENT_STATUS, be.ACTIVE, be.EDITED_DT, be.EDITED_BY, be.REMARKS, u.FULLNAME AS EDITED_BY_NAME, b.IDNo AS BOOKING_ID, r.ROOM_NUMBER
       FROM booking_extension be
       JOIN booking b ON be.BOOKING_ID = b.IDNo
       LEFT JOIN user_info u ON u.IDNo = be.EDITED_BY
       LEFT JOIN room r ON b.ROOM_ID = r.IDNo
       WHERE b.GROUP_BOOKING_ID = ?
       ORDER BY r.ROOM_NUMBER, b.IDNo, be.IDNo`, [groupId]
    );

    // Get all payments for all bookings in the group
    const [payments] = await pool.promise().query(
      `SELECT p.AMOUNT_PAID, p.PAYMENT_METHOD, p.PAYMENT_TYPE, p.PAYMENT_DATE, p.REMARKS, p.BOOKING_SERVICE_ID, p.BOOKING_ID, u.FULLNAME AS NAME, r.ROOM_NUMBER
       FROM payments p
       JOIN booking b ON p.BOOKING_ID = b.IDNo
       LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY
       LEFT JOIN room r ON b.ROOM_ID = r.IDNo
       WHERE b.GROUP_BOOKING_ID = ?
       ORDER BY p.PAYMENT_DATE DESC, p.IDNo DESC`, [groupId]
    );

    return {
      isGroup: true,
      groupId: groupInfoRow?.GROUP_ID,
      groupName: groupInfoRow?.GROUP_NAME,
      groupDiscount: groupInfoRow?.GROUP_DISCOUNT || 0,
      groupReservationFee: groupInfoRow?.GROUP_RESERVATION_FEE || 0,
      bookings: rows,
      services,
      extensions,
      payments
    };
  },

  // ------------------------------------------------------------------
  // FO-controlled payment shifts. Shift 1/2/3 are no longer fixed clock
  // hours - the front office ends a shift manually (End Shift button)
  // and the next one opens immediately. A shift's totals/table rows
  // are computed by filtering existing payments rows (receipts included)
  // by PAYMENT_DATE falling within [STARTED_AT, ENDED_AT].
  // ------------------------------------------------------------------

  // Hotel day rolls over at 6 AM, not midnight (same convention as the
  // late-check-in rollback logic in bookingModel.js).
  _businessDateFor: (d) => {
    const businessDay = new Date(d);
    if (businessDay.getHours() < 6) businessDay.setDate(businessDay.getDate() - 1);
    const y = businessDay.getFullYear();
    const m = String(businessDay.getMonth() + 1).padStart(2, '0');
    const day = String(businessDay.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  // 'YYYY-MM-DD' of a DATE column value (the driver may hand back a Date or a string).
  _dateKey: (v) => {
    if (!v) return null;
    if (typeof v === 'string') return v.slice(0, 10);
    const d = new Date(v);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  _addDays: (key, n) => {
    const [y, m, d] = key.split('-').map(Number);
    const x = new Date(y, m - 1, d + n);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  },

  // The hotel day that is running NOW is the business date of the shift that is still open (not the calendar date):
  // Shift 3 of Nov 11 keeps Nov 11 until the front office ends it, even at 2 AM of Nov 12. Returns that date and the moment
  // its first shift started, so "today" = every payment since then.
  getCurrentBusinessDay: async (propertyId) => {
    const current = await paymentsModel.getCurrentShift(propertyId);
    const businessDate = paymentsModel._dateKey(current.BUSINESS_DATE);
    const [rows] = await pool.promise().query(
      `SELECT MIN(STARTED_AT) AS startedAt FROM payment_shifts WHERE BUSINESS_DATE = ? AND PROPERTY_ID = ?`,
      [businessDate, propertyId]
    );
    return { businessDate, startedAt: (rows[0] && rows[0].startedAt) || current.STARTED_AT, current };
  },

  // A past hotel day picked on the Payments page ("Today" + a date): from its first shift's start to its last shift's end.
  // A day with no shifts on record falls back to the plain hotel day, 6 AM to 6 AM.
  getBusinessDayWindow: async (businessDate, propertyId) => {
    const [rows] = await pool.promise().query(
      `SELECT MIN(STARTED_AT) AS startedAt, MAX(ENDED_AT) AS endedAt FROM payment_shifts
       WHERE BUSINESS_DATE = ? AND PROPERTY_ID = ? AND (ENDED_AT IS NULL OR ENDED_AT > STARTED_AT)`,
      [businessDate, propertyId]
    );
    const r = rows[0] || {};
    return {
      startedAt: r.startedAt || `${businessDate} 06:00:00`,
      endedAt: r.endedAt || `${paymentsModel._addDays(businessDate, 1)} 06:00:00`
    };
  },

  // Total / Cash / Non-cash collected in a period (the one card shown for every Payments filter but "Today").
  // Same sources and exclusions as getShiftTotals, so a period adds up the same way the shift cards do.
  // `dateSql(col)` gives the period's condition on a date column; `dateParams` are its placeholders' values.
  getPeriodTotals: async (dateSql, dateParams, propertyId) => {
    const collectedCase = `CASE WHEN p.PAYMENT_METHOD NOT IN ('credit', 'marker') OR p.SETTLED_DATE IS NOT NULL THEN p.AMOUNT_PAID ELSE 0 END`;
    const payCond = dateSql ? `AND ${dateSql('p.PAYMENT_DATE')}` : '';
    const recCond = dateSql ? `AND ${dateSql('PAYMENT_DATE')}` : '';

    const [paymentRows] = await pool.promise().query(
      `SELECT
         COALESCE(SUM(${collectedCase}), 0) AS total,
         COALESCE(SUM(CASE WHEN p.PAYMENT_METHOD = 'cash' THEN (${collectedCase}) ELSE 0 END), 0) AS cash
       FROM payments p
       JOIN booking b ON b.IDNo = p.BOOKING_ID
       WHERE b.PROPERTY_ID = ?
         AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')
         ${payCond}`,
      [propertyId, ...dateParams]
    );

    const [receiptRows] = await pool.promise().query(
      `SELECT
         COALESCE(SUM(AMOUNT_PAID), 0) AS total,
         COALESCE(SUM(CASE WHEN PAYMENT_METHOD = 'cash' THEN AMOUNT_PAID ELSE 0 END), 0) AS cash
       FROM payments
       WHERE PAYMENT_TYPE = 'receipt' AND PROPERTY_ID = ? ${recCond}`,
      [propertyId, ...dateParams]
    );

    const total = parseFloat(paymentRows[0].total) + parseFloat(receiptRows[0].total);
    const cash = parseFloat(paymentRows[0].cash) + parseFloat(receiptRows[0].cash);
    return { total, cash, nonCash: total - cash };
  },

  // Real time window [STARTED_AT, ENDED_AT] for a given shift number on a
  // given business date, or null if that shift hasn't happened (yet) that
  // day. Used to filter the payments table to just that shift's rows.
  // DESC + LIMIT 1 in case shift numbers ever repeat within one business
  // date (more than 3 cutoffs in a day).
  getShiftWindow: async (shiftNumber, businessDate, propertyId) => {
    const [rows] = await pool.promise().query(
      `SELECT STARTED_AT, ENDED_AT FROM payment_shifts
       WHERE SHIFT_NUMBER = ? AND BUSINESS_DATE = ? AND PROPERTY_ID = ? AND (ENDED_AT IS NULL OR ENDED_AT > STARTED_AT)
       ORDER BY IDNo DESC LIMIT 1`,
      [shiftNumber, businessDate, propertyId]
    );
    return rows[0] || null;
  },

  // Scheduled end of each shift (hour of day): Shift 1 7AM-1PM, Shift 2 1PM-10PM, Shift 3 10PM-7AM (the times on the shift cards).
  // While the system is being rolled out the shifts move on BY THEMSELVES at these times; the End Shift button still works to end one earlier.
  _SHIFT_END_HOUR: { 1: 13, 2: 22, 3: 7 },

  // The first scheduled end after the moment the shift started (a Shift 3 that began at 10PM ends at 7AM the next morning).
  _scheduledEnd: (shift) => {
    const hour = paymentsModel._SHIFT_END_HOUR[shift.SHIFT_NUMBER];
    if (hour === undefined) return null;
    const start = new Date(shift.STARTED_AT);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), hour, 0, 0, 0);
    if (end <= start) end.setDate(end.getDate() + 1);
    return end;
  },

  // Business date of the shift that follows `closed`: Shift 1 is a NEW hotel day, Shift 2 / 3 stay on the same day.
  _nextBusinessDate: (closed, nextShiftNumber) => {
    const closedDate = paymentsModel._dateKey(closed.BUSINESS_DATE);
    return nextShiftNumber === 1 ? paymentsModel._addDays(closedDate, 1) : closedDate;
  },

  // Closes every open shift whose scheduled end has already passed, each at its exact scheduled time (so the payment windows are
  // right even if nobody opened the page at that moment), and opens the next one from that same moment. Returns the shift open now.
  _autoAdvanceShifts: async (shift, propertyId) => {
    let current = shift;
    for (let guard = 0; guard < 120; guard++) {
      const end = paymentsModel._scheduledEnd(current);
      if (!end || end > new Date()) break;
      const [closeRes] = await pool.promise().query(
        `UPDATE payment_shifts SET ENDED_AT = ?, ENDED_BY = NULL WHERE IDNo = ? AND ENDED_AT IS NULL`,
        [end, current.IDNo]
      );
      if (!closeRes.affectedRows) { // somebody else (the End Shift button, another request) closed it first: use what is open now
        const [again] = await pool.promise().query(
          `SELECT * FROM payment_shifts WHERE ENDED_AT IS NULL AND PROPERTY_ID = ? ORDER BY IDNo DESC LIMIT 1`, [propertyId]);
        if (!again.length) break;
        current = again[0];
        continue;
      }
      const nextNo = (current.SHIFT_NUMBER % 3) + 1;
      const [ins] = await pool.promise().query(
        `INSERT INTO payment_shifts (SHIFT_NUMBER, BUSINESS_DATE, STARTED_AT, PROPERTY_ID) VALUES (?, ?, ?, ?)`,
        [nextNo, paymentsModel._nextBusinessDate(current, nextNo), end, propertyId]
      );
      const [rows] = await pool.promise().query(`SELECT * FROM payment_shifts WHERE IDNo = ?`, [ins.insertId]);
      current = rows[0];
    }
    return current;
  },

  // Returns the currently open shift for the given property, auto-creating
  // Shift 1 if none is open yet (e.g. first payment of a fresh business
  // day). Each property tracks its own independent shift timeline -
  // without PROPERTY_ID here, ending one property's shift would end
  // whichever shift happened to be globally "current", including another
  // property's.
  // Shift changes of one property happen one at a time: while one request was closing a shift and opening the next,
  // another saw no open shift and started a second "Shift 1", which counted the same money again.
  _shiftTurns: {},
  _inTurn: (propertyId, work) => {
    const turn = (paymentsModel._shiftTurns[propertyId] || Promise.resolve()).catch(() => {}).then(work);
    paymentsModel._shiftTurns[propertyId] = turn;
    return turn;
  },

  getCurrentShift: (propertyId) => paymentsModel._inTurn(propertyId, () => paymentsModel._openShift(propertyId)),

  _openShift: async (propertyId) => {
    const [openRows] = await pool.promise().query(
      `SELECT * FROM payment_shifts WHERE ENDED_AT IS NULL AND PROPERTY_ID = ? ORDER BY IDNo DESC`,
      [propertyId]
    );
    // only one shift is open: an extra one (left by the problem above) is emptied, so it counts nothing
    if (openRows.length > 1) {
      await pool.promise().query(
        `UPDATE payment_shifts SET ENDED_AT = STARTED_AT WHERE ENDED_AT IS NULL AND PROPERTY_ID = ? AND IDNo < ?`,
        [propertyId, openRows[0].IDNo]
      );
    }
    if (openRows.length > 0) return paymentsModel._autoAdvanceShifts(openRows[0], propertyId);

    const now = new Date();
    const businessDate = paymentsModel._businessDateFor(now);
    // Back-dated to the start of the business day (6 AM - the same
    // hotel-day rollover _businessDateFor uses) rather than NOW().
    // Shift 1 auto-creates lazily, whenever this is first called for a
    // fresh business date (e.g. the FO opening the Payments page) - using
    // NOW() here would leave any payment collected earlier that day
    // (before that first call) permanently outside every shift's window.
    // Shifts 2/3 and the next day's Shift 1 don't have this problem since
    // endCurrentShiftAndOpenNext() opens them at the exact moment of an
    // explicit End Shift click, which is correctly NOW().
    const startedAt = `${businessDate} 06:00:00`;
    const [result] = await pool.promise().query(
      `INSERT INTO payment_shifts (SHIFT_NUMBER, BUSINESS_DATE, STARTED_AT, PROPERTY_ID) VALUES (1, ?, ?, ?)`,
      [businessDate, startedAt, propertyId]
    );
    const [rows] = await pool.promise().query(`SELECT * FROM payment_shifts WHERE IDNo = ?`, [result.insertId]);
    return rows[0];
  },

  // Closes the currently open shift and immediately opens the next one
  // (shift number cycles 1 -> 2 -> 3 -> 1; a fresh cycle is a new business
  // day, regardless of what the 6 AM rule alone would compute, since
  // Shift 3 is explicitly the "night shift" that always hands off to the
  // next day's Shift 1). One click, both steps, no separate "start shift"
  // action for the FO to remember. Scoped to one property's shift
  // timeline - ending Pool Villa's shift never touches the Main Hotel's.
  endCurrentShiftAndOpenNext: (endedByUserId, propertyId) => paymentsModel._inTurn(propertyId, async () => {
    const current = await paymentsModel._openShift(propertyId);

    await pool.promise().query(
      `UPDATE payment_shifts SET ENDED_AT = NOW(), ENDED_BY = ? WHERE IDNo = ? AND ENDED_AT IS NULL`,
      [endedByUserId || null, current.IDNo]
    );

    const nextShiftNumber = (current.SHIFT_NUMBER % 3) + 1;
    // The business date follows the shifts, not the clock: ending Shift 3 at 2 AM still closes Nov 11, and only the NEXT Shift 1 is Nov 12.
    const nextDate = paymentsModel._nextBusinessDate(current, nextShiftNumber);
    const [result] = await pool.promise().query(
      `INSERT INTO payment_shifts (SHIFT_NUMBER, BUSINESS_DATE, STARTED_AT, PROPERTY_ID) VALUES (?, ?, NOW(), ?)`,
      [nextShiftNumber, nextDate, propertyId]
    );
    const [rows] = await pool.promise().query(`SELECT * FROM payment_shifts WHERE IDNo = ?`, [result.insertId]);
    return { closed: current, opened: rows[0] };
  }),

  // Totals collected during a given shift window (Total / Cash / Non-cash),
  // combining booking payments (`payments`) and standalone receipts
  // (`payments` with PAYMENT_TYPE = 'receipt') - same two sources the sales-summary cards combine.
  getShiftTotals: async (shift) => {
    const endExpr = shift.ENDED_AT ? '?' : 'NOW()';
    const windowParams = shift.ENDED_AT ? [shift.STARTED_AT, shift.ENDED_AT] : [shift.STARTED_AT];

    const collectedCase = `CASE WHEN p.PAYMENT_METHOD NOT IN ('credit', 'marker') OR p.SETTLED_DATE IS NOT NULL THEN p.AMOUNT_PAID ELSE 0 END`;

    const [paymentRows] = await pool.promise().query(
      `SELECT
         COALESCE(SUM(${collectedCase}), 0) AS total,
         COALESCE(SUM(CASE WHEN p.PAYMENT_METHOD = 'cash' THEN (${collectedCase}) ELSE 0 END), 0) AS cash
       FROM payments p
       JOIN booking b ON b.IDNo = p.BOOKING_ID
       WHERE p.PAYMENT_DATE >= ? AND p.PAYMENT_DATE < ${endExpr}
         AND b.PROPERTY_ID = ?
         AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')`,
      [...windowParams, shift.PROPERTY_ID]
    );

    const [receiptRows] = await pool.promise().query(
      `SELECT
         COALESCE(SUM(AMOUNT_PAID), 0) AS total,
         COALESCE(SUM(CASE WHEN PAYMENT_METHOD = 'cash' THEN AMOUNT_PAID ELSE 0 END), 0) AS cash
       FROM payments
       WHERE PAYMENT_TYPE = 'receipt' AND PAYMENT_DATE >= ? AND PAYMENT_DATE < ${endExpr} AND PROPERTY_ID = ?`,
      [...windowParams, shift.PROPERTY_ID]
    );

    const total = parseFloat(paymentRows[0].total) + parseFloat(receiptRows[0].total);
    const cash = parseFloat(paymentRows[0].cash) + parseFloat(receiptRows[0].cash);

    return { total, cash, nonCash: total - cash };
  },

  // Every collected payment inside one shift window, one line each, for the shift / whole-day print.
  // Same sources and exclusions as getShiftTotals (booking payments + standalone receipts), so the printed
  // total always equals the number on the shift card.
  getShiftPaymentLines: async (shift) => {
    const endExpr = shift.ENDED_AT ? '?' : 'NOW()';
    const windowParams = shift.ENDED_AT ? [shift.STARTED_AT, shift.ENDED_AT] : [shift.STARTED_AT];
    const [pay] = await pool.promise().query(
      `SELECT p.PAYMENT_DATE AS paidAt, c.NAME AS name, r.ROOM_NUMBER AS roomNumber, b.CONFIRMATION_NUMBER AS code,
              p.PAYMENT_METHOD AS method, p.AMOUNT_PAID AS amount, u.FULLNAME AS processedBy, p.REMARKS AS remarks
       FROM payments p
       JOIN booking b ON b.IDNo = p.BOOKING_ID
       LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN user_info u ON u.IDNo = p.ENCODED_BY
       WHERE p.PAYMENT_DATE >= ? AND p.PAYMENT_DATE < ${endExpr}
         AND b.PROPERTY_ID = ?
         AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit')
         AND (p.PAYMENT_METHOD NOT IN ('credit', 'marker') OR p.SETTLED_DATE IS NOT NULL)
       ORDER BY p.PAYMENT_DATE ASC, p.IDNo ASC`,
      [...windowParams, shift.PROPERTY_ID]
    );
    const [rec] = await pool.promise().query(
      `SELECT p.PAYMENT_DATE AS paidAt, pr.RECEIVED_FROM AS name, pr.ROOM_NO AS roomNumber, pr.RECEIPT_NO AS code,
              p.PAYMENT_METHOD AS method, p.AMOUNT_PAID AS amount, pr.RECEIVED_BY AS processedBy, p.REMARKS AS remarks
       FROM payments p
       LEFT JOIN payment_receipt pr ON pr.PAYMENT_ID = p.IDNo
       WHERE p.PAYMENT_TYPE = 'receipt' AND p.PAYMENT_DATE >= ? AND p.PAYMENT_DATE < ${endExpr} AND p.PROPERTY_ID = ?
       ORDER BY p.PAYMENT_DATE ASC, p.IDNo ASC`,
      [...windowParams, shift.PROPERTY_ID]
    );
    return [...pay, ...rec]
      .map((l) => ({ ...l, amount: parseFloat(l.amount) || 0 }))
      .sort((a, b) => new Date(a.paidAt) - new Date(b.paidAt));
  },

  // Closed + open shifts for a given business date, most recent first,
  // each with its own totals attached (used to fill in a shift card that
  // isn't the currently-open one, e.g. Shift 1 after Shift 2 has opened).
  getShiftsForBusinessDate: async (businessDate, propertyId) => {
    const [rows] = await pool.promise().query(
      `SELECT * FROM payment_shifts WHERE BUSINESS_DATE = ? AND PROPERTY_ID = ? AND (ENDED_AT IS NULL OR ENDED_AT > STARTED_AT)
        ORDER BY IDNo DESC`,
      [businessDate, propertyId]
    );
    const withTotals = [];
    for (const shift of rows) {
      const totals = await paymentsModel.getShiftTotals(shift);
      withTotals.push({ ...shift, ...totals });
    }
    return withTotals;
  }
};

module.exports = paymentsModel;


