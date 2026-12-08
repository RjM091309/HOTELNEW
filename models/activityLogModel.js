// ========================================
// ACTIVITY LOG / AUDIT TRAIL MODEL
// ========================================
// Central writer for the `activity_log` table. Every CRUD (write) operation
// across the system funnels through here so there is a single audit trail.
//
// Design rules:
//  - log() MUST NEVER throw. Audit logging is a side effect; if it fails it
//    should only warn, never break the user's request.
//  - OLD_DATA / NEW_DATA are stored as JSON text (LONGTEXT) so it works on
//    both MySQL and older MariaDB without a native JSON column.

const { queryDatabasePromise } = require('../config/database');
const ipGeo = require('../helpers/ipGeo');

// Activity Log viewer: column key (sent by the page) -> what it sorts on. Anything else sorts by newest first.
const SORTABLE = {
  description: 'al.DESCRIPTION',
  source: 'al.MODULE',
  amount: 'al.AMOUNT',
  action: 'al.ACTION',
  user: 'PROCESSED_BY',
  ip: 'al.IP_ADDRESS',
  location: 'al.COUNTRY',
  date: 'al.IDNo'
};
// who did it: the account's current name, else the name written with the row (failed sign-ins have only that)
const ACTOR_SQL = "COALESCE(ui.FULLNAME, al.USER_NAME, 'System')";

class ActivityLogModel {
  // Serialize any value to a string safe for a LONGTEXT column.
  static _toText(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return value.slice(0, 4000000);
    try {
      return JSON.stringify(value);
    } catch (e) {
      return String(value);
    }
  }

  static _clip(value, len) {
    if (value === null || value === undefined) return null;
    return String(value).slice(0, len);
  }

  // Coerce to a positive integer id, else null.
  static _toId(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = parseInt(value, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // Human labels for snapshot fields (used by the before/after diff).
  static get FIELD_LABELS() {
    return {
      guestName: 'Guest',
      roomNumber: 'Room',
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      nights: 'Nights',
      bookingStatus: 'Booking Status',
      checkInStatus: 'Check-in Status',
      guests: 'Guests',
      bedCount: 'Bed Type',
      remarks: 'Remarks',
      roomRate: 'Room Rate',
      discount: 'Discount',
      reservationFee: 'Reservation Fee',
      paymentStatus: 'Payment Status',
      totalCost: 'Total Cost',
      paidAmount: 'Paid Amount',
      balance: 'Balance',
      securityDeposit: 'Security Deposit',
      extended: 'Extended',
      extendedDays: 'Extended Days',
      lateCheckout: 'Late Check-out',
      holdPending: 'Hold Pending',
      servicesTotal: 'Extra Services Total'
    };
  }

  /**
   * Flat, human-meaningful snapshot of a booking + its billing/payments totals.
   * Used to diff "before vs after" for edit actions. Never throws.
   */
  static async snapshotForAudit(bookingId) {
    const id = this._toId(bookingId);
    if (!id) return null;
    try {
      const rows = await queryDatabasePromise(
        `SELECT
           c.NAME                                   AS guestName,
           r.ROOM_NUMBER                            AS roomNumber,
           DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d')  AS checkIn,
           DATE_FORMAT(b.CHECK_OUT_DATE, '%Y-%m-%d') AS checkOut,
           DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS nights,
           b.BOOKING_STATUS                         AS bookingStatus,
           b.CHECK_IN_STATUS                        AS checkInStatus,
           b.GUESTS_COUNT                           AS guests,
           b.BED_COUNT                              AS bedCount,
           b.REMARKS                                AS remarks,
           b.EXTENDED                               AS extended,
           b.EXTENDED_DAYS                          AS extendedDays,
           b.LATE_CHECKOUT                          AS lateCheckout,
           b.HOLD_PENDING                           AS holdPending,
           COALESCE(bill.ROOM_CHARGE, 0)            AS roomRate,
           COALESCE(bill.DISCOUNT_AMOUNT, 0)        AS discount,
           COALESCE(bill.RESERVATION_FEE, 0)        AS reservationFee,
           COALESCE(bill.AMENITIES_CHARGE, 0) + COALESCE(bill.SERVICES_CHARGE, 0) AS servicesTotal,
           COALESCE(bill.PAYMENT_STATUS, 'unpaid')  AS paymentStatus,
           (COALESCE(bill.ROOM_CHARGE, 0) * COALESCE(bill.QTY, 1)
             + COALESCE(bill.AMENITIES_CHARGE, 0) + COALESCE(bill.SERVICES_CHARGE, 0)
             + COALESCE(bill.LATE_CHECKOUT_CHARGE, 0)
             - COALESCE(bill.DISCOUNT_AMOUNT, 0) - COALESCE(bill.RESERVATION_FEE, 0)) AS totalCost,
           COALESCE((SELECT SUM(p.AMOUNT_PAID) FROM payments p
              WHERE p.BOOKING_ID = b.IDNo
                AND p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'security_deposit_refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)), 0) AS paidAmount,
           COALESCE((SELECT SUM(sd.AMOUNT) FROM security_deposits sd
              WHERE sd.BOOKING_ID = b.IDNo AND sd.ACTIVE = 1 AND sd.STATUS = 'held'), 0) AS securityDeposit
         FROM booking b
         LEFT JOIN customer c   ON c.IDNo = b.CUSTOMER_ID
         LEFT JOIN room r       ON r.IDNo = b.ROOM_ID
         LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
         WHERE b.IDNo = ?
         LIMIT 1`,
        [id]
      );
      if (!rows || !rows[0]) return null;
      const snap = rows[0];
      // Derived: balance = total - paid.
      snap.balance = Number(snap.totalCost || 0) - Number(snap.paidAmount || 0);
      return snap;
    } catch (err) {
      console.error('⚠️ ActivityLog.snapshotForAudit failed:', err.message);
      return null;
    }
  }

  /**
   * Room number + current guest for a room-centric action (no booking id).
   * roomKey may be a room IDNo or a room number. Never throws.
   */
  static async roomContext(roomKey, propertyId = null) {
    if (roomKey === null || roomKey === undefined || roomKey === '') return null;
    try {
      const key = String(roomKey);
      const rows = await queryDatabasePromise(
        `SELECT
           r.ROOM_NUMBER AS roomNumber,
           r.ROOM_STATUS AS roomStatus,
           (SELECT c.NAME
              FROM booking b
              JOIN customer c ON c.IDNo = b.CUSTOMER_ID
             WHERE b.ROOM_ID = r.IDNo AND b.ACTIVE = 1
               AND CURDATE() >= DATE(b.CHECK_IN_DATE)
               AND CURDATE() <  DATE(b.CHECK_OUT_DATE)
             ORDER BY b.IDNo DESC LIMIT 1) AS guestName,
           (SELECT b2.IDNo
              FROM booking b2
             WHERE b2.ROOM_ID = r.IDNo AND b2.ACTIVE = 1
               AND CURDATE() >= DATE(b2.CHECK_IN_DATE)
               AND CURDATE() <  DATE(b2.CHECK_OUT_DATE)
             ORDER BY b2.IDNo DESC LIMIT 1) AS bookingId
         FROM room r
         WHERE (r.IDNo = ? OR r.ROOM_NUMBER = ?)
           AND (? IS NULL OR r.PROPERTY_ID = ?)
         ORDER BY (r.IDNo = ?) DESC
         LIMIT 1`,
        [key, key, propertyId || null, propertyId || null, key]
      );
      return rows && rows[0] ? rows[0] : null;
    } catch (err) {
      console.error('⚠️ ActivityLog.roomContext failed:', err.message);
      return null;
    }
  }

  // Numeric room-status code -> readable name.
  static roomStatusName(code) {
    const map = { 1: 'Available', 2: 'Occupied', 3: 'Out of order', 4: 'Cleaning', 5: 'Tenant' };
    return map[Number(code)] || (code != null ? String(code) : null);
  }

  /**
   * Bookings that "Move to Occupied" is about to affect (checked-in, not yet
   * occupied). Call this BEFORE the bulk update. Never throws.
   */
  static async pendingCheckInsSnapshot() {
    try {
      const rows = await queryDatabasePromise(
        `SELECT b.IDNo AS bookingId, c.NAME AS guest, r.ROOM_NUMBER AS room
           FROM booking b
           LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
           LEFT JOIN room r     ON r.IDNo = b.ROOM_ID
          WHERE b.BOOKING_STATUS = 'check-In'
            AND b.IS_OCCUPIED = 0
            AND b.ACTIVE = 1
          ORDER BY r.ROOM_NUMBER`
      );
      return rows || [];
    } catch (err) {
      console.error('⚠️ ActivityLog.pendingCheckInsSnapshot failed:', err.message);
      return [];
    }
  }

  // Normalize a value for equality comparison in the diff.
  static _normForDiff(v) {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === 'number') return String(v);
    return String(v).trim();
  }

  /**
   * Compare two flat snapshots -> [{ field, label, from, to }] for changed keys only.
   */
  static diffSnapshots(before, after) {
    if (!before || !after) return [];
    const labels = this.FIELD_LABELS;
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const changes = [];
    for (const k of keys) {
      if (this._normForDiff(before[k]) !== this._normForDiff(after[k])) {
        changes.push({
          field: k,
          label: labels[k] || k,
          from: before[k] === undefined ? null : before[k],
          to: after[k] === undefined ? null : after[k]
        });
      }
    }
    return changes;
  }

  /**
   * Insert one audit-trail entry.
   * @param {Object} entry
   * @param {string} entry.action        Required. e.g. CREATE, UPDATE, DELETE, CHECK_IN, ROOM_TRANSFER
   * @param {string} [entry.module]      e.g. 'calendar', 'booking', 'room'
   * @param {string|number} [entry.bookingId]  related booking.IDNo (auto-derived from entityId when entityType='booking')
   * @param {string} [entry.entityType]  e.g. 'booking', 'booking_extension'
   * @param {string|number} [entry.entityId]
   * @param {string} [entry.description]
   * @param {*} [entry.oldData]          Snapshot before the change
   * @param {*} [entry.newData]          Snapshot / payload of the change
   * @param {'SUCCESS'|'FAILED'} [entry.status]
   * @param {string} [entry.errorMessage]
   * @param {number} [entry.amount]     peso amount involved, when applicable
   * @param {number} [entry.userId]
   * @param {string} [entry.userName]
   * @param {string} [entry.ipAddress]  where the request came from (utils/activityLogger getRequestMeta)
   * @param {string} [entry.userAgent]  the browser / app; the country and city are looked up from the IP
   *
   * Note: entityType/entityId are accepted for backwards-compat but are only
   * used to derive BOOKING_ID; endpoint / HTTP method are not kept.
   */
  static async log(entry = {}) {
    try {
      const {
        action,
        module = 'general',
        bookingId = null,
        entityType = null,
        entityId = null,
        description = null,
        amount = null,
        oldData = null,
        newData = null,
        status = 'SUCCESS',
        errorMessage = null,
        userId = null,
        userName = null,
        propertyId = null,
        ipAddress = null,
        userAgent = null
      } = entry;

      if (!action) {
        console.warn('⚠️ ActivityLog.log called without an action, skipping');
        return;
      }

      // Resolve BOOKING_ID: explicit wins, otherwise reuse a numeric entityId
      // when the affected entity IS the booking.
      const resolvedBookingId =
        this._toId(bookingId) ||
        (String(entityType || '').toLowerCase() === 'booking' ? this._toId(entityId) : null);

      // Amount: explicit, else a monetary delta carried in newData.amount.
      let amt = null;
      const rawAmt = amount != null ? amount : (newData && typeof newData === 'object' ? newData.amount : null);
      if (rawAmt != null && rawAmt !== '') {
        const n = parseFloat(String(rawAmt).replace(/[, ]/g, ''));
        if (Number.isFinite(n)) amt = n;
      }

      // Property: the booking's own property wins (so a log always follows its
      // booking); otherwise the property the request was made under; else NULL = general.
      let resolvedPropertyId = this._toId(propertyId);
      if (resolvedBookingId) {
        const rows = await queryDatabasePromise('SELECT PROPERTY_ID FROM booking WHERE IDNo = ? LIMIT 1', [resolvedBookingId]);
        if (rows && rows[0] && rows[0].PROPERTY_ID) resolvedPropertyId = rows[0].PROPERTY_ID;
      }

      // country / city of the address (cached per IP; a lookup that fails or is slow just leaves them empty).
      // The row keeps the time of the action itself: the seconds the first lookup of a new address took are taken off NOW().
      const startedAt = Date.now();
      const ip = this._clip(ipAddress, 45);
      const geo = ip ? await ipGeo.lookup(ip) : null;
      const waited = Math.max(0, Math.round((Date.now() - startedAt) / 1000));

      await queryDatabasePromise(
        `INSERT INTO activity_log
           (ENCODED_DT, MODULE, ACTION, BOOKING_ID, DESCRIPTION, AMOUNT,
            STATUS, ERROR_MESSAGE, USER_ID, USER_NAME, OLD_DATA, NEW_DATA, PROPERTY_ID,
            IP_ADDRESS, USER_AGENT, COUNTRY, CITY)
         VALUES (NOW() - INTERVAL ? SECOND, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          waited,
          this._clip(module, 50),
          this._clip(action, 60),
          resolvedBookingId,
          this._clip(description, 500),
          amt,
          status === 'FAILED' ? 'FAILED' : 'SUCCESS',
          this._clip(errorMessage, 500),
          userId || null,
          this._clip(userName, 150),
          this._toText(oldData),
          this._toText(newData),
          resolvedPropertyId,
          ip,
          this._clip(userAgent, 255),
          geo ? this._clip(geo.country, 80) : null,
          geo ? this._clip(geo.city, 120) : null
        ]
      );
    } catch (err) {
      // Swallow - auditing must never break the main flow.
      console.error('⚠️ ActivityLog insert failed:', err.message);
    }
  }

  /**
   * WHERE clause for the Activity Log viewer (admin only). Every filter is a bound parameter.
   * A property sees its own rows, plus the sign-ins / sign-outs of the web login (they belong to no property).
   * f.dateFrom / f.dateTo are Date objects (the page sends Manila calendar days, see the controller).
   */
  static _viewerWhere(f = {}) {
    const where = [];
    const params = [];
    where.push("(al.PROPERTY_ID = ? OR (al.PROPERTY_ID IS NULL AND al.MODULE = 'auth'))");
    params.push(this._toId(f.propertyId) || 0);   // no property: nothing
    if (f.module) { where.push('al.MODULE = ?'); params.push(String(f.module)); }
    if (f.action) { where.push('al.ACTION = ?'); params.push(String(f.action)); }
    if (f.status) { where.push('al.STATUS = ?'); params.push(String(f.status).toUpperCase() === 'FAILED' ? 'FAILED' : 'SUCCESS'); }
    if (f.user) { where.push(`${ACTOR_SQL} = ?`); params.push(String(f.user)); }
    if (f.country) {
      if (f.country === '__none__') where.push("(al.COUNTRY IS NULL OR al.COUNTRY = '')");
      else { where.push('al.COUNTRY = ?'); params.push(String(f.country)); }
    }
    if (f.ip) { where.push('al.IP_ADDRESS LIKE ?'); params.push(String(f.ip).replace(/[%_\\]/g, '\\$&') + '%'); }
    const bookingIdNum = this._toId(f.bookingId);
    if (bookingIdNum) { where.push('al.BOOKING_ID = ?'); params.push(bookingIdNum); }
    if (f.dateFrom instanceof Date && !isNaN(f.dateFrom)) { where.push('al.ENCODED_DT >= ?'); params.push(f.dateFrom); }
    if (f.dateTo instanceof Date && !isNaN(f.dateTo)) { where.push('al.ENCODED_DT < ?'); params.push(f.dateTo); }
    if (f.search) {
      const like = '%' + String(f.search).replace(/[%_\\]/g, '\\$&') + '%';
      where.push(`(al.DESCRIPTION LIKE ? OR al.BOOKING_ID LIKE ? OR ${ACTOR_SQL} LIKE ?
                   OR c.NAME LIKE ? OR r.ROOM_NUMBER LIKE ? OR al.IP_ADDRESS LIKE ?
                   OR al.COUNTRY LIKE ? OR al.CITY LIKE ? OR al.ACTION LIKE ?)`);
      params.push(like, like, like, like, like, like, like, like, like);
    }
    return { clause: 'WHERE ' + where.join(' AND '), params };
  }

  static get _viewerFrom() {
    return `FROM activity_log al
         LEFT JOIN user_info ui ON ui.IDno = al.USER_ID
         LEFT JOIN booking  b  ON b.IDNo = al.BOOKING_ID
         LEFT JOIN customer c  ON c.IDNo = b.CUSTOMER_ID
         LEFT JOIN room     r  ON r.IDNo = b.ROOM_ID`;
  }

  /**
   * One page of the Activity Log viewer: { total, filtered, rows }.
   * total = every row of the property, filtered = rows matching the filters, rows = this page.
   * f.orderBy is a key of SORTABLE, f.orderDir 'asc' | 'desc'; f.limit up to 20000 (the Excel export).
   */
  static async getLogPage(f = {}) {
    const from = this._viewerFrom;
    const { clause, params } = this._viewerWhere(f);
    const base = this._viewerWhere({ propertyId: f.propertyId });
    const sortCol = SORTABLE[f.orderBy] || 'al.IDNo';
    const dir = String(f.orderDir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const order = sortCol === 'al.IDNo' ? `al.IDNo ${dir}` : `${sortCol} ${dir}, al.IDNo DESC`;
    const limit = Math.min(Math.max(parseInt(f.limit, 10) || 25, 1), 20000);
    const offset = Math.max(parseInt(f.offset, 10) || 0, 0);

    const [totalRows, filteredRows, rows] = await Promise.all([
      queryDatabasePromise(`SELECT COUNT(*) AS n FROM activity_log al ${base.clause}`, base.params),
      queryDatabasePromise(`SELECT COUNT(*) AS n ${from} ${clause}`, params),
      queryDatabasePromise(
        `SELECT
           al.IDNo, al.ENCODED_DT, al.MODULE, al.ACTION, al.BOOKING_ID,
           al.DESCRIPTION, al.AMOUNT, al.STATUS, al.ERROR_MESSAGE,
           al.USER_ID, al.USER_NAME, al.NEW_DATA,
           al.IP_ADDRESS, al.USER_AGENT, al.COUNTRY, al.CITY,
           ${ACTOR_SQL} AS PROCESSED_BY,
           c.NAME  AS BOOKING_GUEST_NAME,
           r.ROOM_NUMBER AS BOOKING_ROOM_NUMBER
         ${from}
         ${clause}
         ORDER BY ${order}
         LIMIT ${limit} OFFSET ${offset}`,
        params
      )
    ]);
    return { total: Number(totalRows[0]?.n || 0), filtered: Number(filteredRows[0]?.n || 0), rows: rows || [] };
  }

  // Values for the viewer's filter dropdowns, from the property's own rows (same scope as getLogPage).
  static async getFilterOptions(propertyId) {
    try {
      const { clause, params } = this._viewerWhere({ propertyId });
      const from = 'FROM activity_log al LEFT JOIN user_info ui ON ui.IDno = al.USER_ID';
      const [modules, actions, users, countries] = await Promise.all([
        queryDatabasePromise(`SELECT DISTINCT al.MODULE AS v ${from} ${clause} ORDER BY v`, params),
        queryDatabasePromise(`SELECT DISTINCT al.ACTION AS v ${from} ${clause} ORDER BY v`, params),
        queryDatabasePromise(`SELECT DISTINCT ${ACTOR_SQL} AS v ${from} ${clause} ORDER BY v`, params),
        queryDatabasePromise(`SELECT DISTINCT al.COUNTRY AS v ${from} ${clause} AND al.COUNTRY IS NOT NULL AND al.COUNTRY <> '' ORDER BY v`, params)
      ]);
      const vals = (rows) => rows.map((r) => r.v).filter(Boolean);
      return { modules: vals(modules), actions: vals(actions), users: vals(users), countries: vals(countries) };
    } catch (err) {
      console.error('⚠️ ActivityLog.getFilterOptions failed:', err.message);
      return { modules: [], actions: [], users: [], countries: [] };
    }
  }
}

module.exports = ActivityLogModel;
