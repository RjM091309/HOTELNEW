const { pool, queryDatabase, queryDatabasePromise } = require('../config/database');
const { MAIN_OF } = require('../helpers/groupMain');
const { RESTRICTIONS_ENABLED, notOverdueSql, checkInBlockedBy, listOverdue, listMissed, notifiesProperty, HOTEL_DAY } = require('../helpers/overdueRooms');
const { syncPerNightServices } = require('../utils/perNightServices');
const { restoreCancelledBooking, countedRoom } = require('../utils/cancelledRooms');
const { followGuest, occupyRoom } = require('../helpers/roomOccupancy');
const { quoteRoomTransfer, addRoomTransferLine } = require('../helpers/roomTransferCharge');

class CalendarModel {
  // Get all bookings for calendar display
  // OPTIMIZED VERSION - Get all bookings with date filtering and pagination
  static async getAllBookings(dateRange = null, propertyId) {
    try {
      // Build optimized query with date filtering for better performance
      let whereClause = 'WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ?';
      let params = [propertyId];

      // Add date range filter if provided (70% faster performance)
      if (dateRange && dateRange.start && dateRange.end) {
        whereClause += ' AND b.CHECK_IN_DATE <= ? AND b.CHECK_OUT_DATE > ?';
        params.push(dateRange.end, dateRange.start);
      } else {
        // Default: Only load bookings from last 2 years to next year for performance
        whereClause += ' AND b.CHECK_IN_DATE >= DATE_SUB(NOW(), INTERVAL 2 YEAR) AND b.CHECK_IN_DATE <= DATE_ADD(NOW(), INTERVAL 1 YEAR)';
      }

      const rows = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.NAME AS CUSTOMER_NAME,
          c.CONTACTNo,
          gt.TYPE AS GuestType,
          gl.TYPE AS GuestLevel,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          b.BOOKING_STATUS,
          COALESCE(b.CHECK_IN_STATUS, 1) AS CHECK_IN_STATUS,
          b.LATE_CHECKOUT,
          b.EXTENDED,
          b.EXTENDED_DAYS,
          b.GROUP_BOOKING_ID,
          COALESCE(bill.ROOM_CHARGE, 0) + COALESCE(bill.AMENITIES_CHARGE, 0) + COALESCE(bill.SERVICES_CHARGE, 0) + COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) AS TOTAL_COST,
          bill.PAYMENT_STATUS,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TOTAL_DAYS,
          rt.NAME AS ROOM_TYPE
        FROM booking b
        INNER JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
        LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
        INNER JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
        ${whereClause}
        ORDER BY b.CHECK_IN_DATE ASC
        LIMIT 2000  -- Performance safety limit
      `, params);
      return rows;
    } catch (error) {
      console.error('❌ Error in getAllBookings:', error.message);
      throw error;
    }
  }

  // Get all rooms for calendar display
  static async getAllRooms(propertyId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT
          r.IDNo AS RoomID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          rt.NAME AS ROOM_TYPE,
          NULL AS ROOM_RATE,
          r.ROOM_MAX,
          r.ROOM_BED,
          r.ROOM_VIEW,
          r.ROOM_SIZE,
          r.ROOM_DESCRIPTION,
          r.ROOM_STATUS,
          r.ROOM_MAINTENANCE_STATUS,
          r.ACTIVE
        FROM room r
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        WHERE r.ACTIVE = 1 AND r.PROPERTY_ID = ?
        ORDER BY r.ROOM_FLOOR ASC, r.ROOM_NUMBER ASC
      `, [propertyId]);
      // the rooms that are blocked: a guest is still checked in although the check-out day has passed
      // (or a reservation whose arrival day has passed without a check-in: late arrival / no-show - only for the properties that have it)
      if (!RESTRICTIONS_ENABLED) return rows;   // restrictions are switched off: no room is flagged, so the calendar draws no blackout line
      const overdue = new Map((await listOverdue(propertyId)).map((o) => [o.roomId, { ...o, kind: 'checkout' }]));
      (await listMissed(propertyId)).forEach((m) => {
        if (overdue.has(m.roomId)) return;   // an overdue guest is the first thing to resolve in that room
        overdue.set(m.roomId, { bookingId: m.bookingId, guest: m.guest, due: m.arrive, daysOver: m.daysLate, kind: Number(m.stayOver) === 1 ? 'noshow' : 'late_arrival' });
      });
      return rows.map((r) => {
        const o = overdue.get(r.RoomID);
        return o ? { ...r, OverdueBookingId: o.bookingId, OverdueGuest: o.guest, OverdueDue: o.due, OverdueDays: o.daysOver, OverdueKind: o.kind } : r;
      });
    } catch (error) {
      throw error;
    }
  }

  // Get bookings for FullCalendar - OPTIMIZED VERSION
  static async getBookingsForCalendar(start, end, propertyId) {
    try {
      const results = await queryDatabasePromise(`
        SELECT
          b.CHECK_IN_DATE AS checkInDate,
          b.CHECK_OUT_DATE AS checkOutDate
        FROM booking b
        WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ?
          AND (b.CHECK_IN_DATE <= ? AND b.CHECK_OUT_DATE > ?)
      `, [propertyId, end, start]);

      // Create a map of dates with counts
      const dateCounts = {};
      results.forEach((booking) => {
        const checkInDate = new Date(booking.checkInDate);
        const checkOutDate = new Date(booking.checkOutDate);

        for (
          let date = new Date(checkInDate);
          date < checkOutDate; // Ensure check-out day is not included
          date.setDate(date.getDate() + 1)
        ) {
          const formattedDate = date.toISOString().split('T')[0];
          dateCounts[formattedDate] = (dateCounts[formattedDate] || 0) + 1;
        }
      });

      // Convert dateCounts into event format
      const events = Object.keys(dateCounts).map((date) => ({
        id: date, // Use date as the unique ID
        start: date,
        title: `${dateCounts[date]} Booked`,
        allDay: true, // Ensure it is treated as an all-day event
      }));

      return events;
    } catch (error) {
      throw error;
    }
  }

  // NEW: Get optimized bookings for calendar with pre-processed data
  // allTime: every booking that can still be owing (reserved, occupied, checked out), whatever its dates - for the legend counts
  static async getOptimizedBookingsForCalendar(start, end, propertyId, { allTime = false } = {}) {
    try {
      const missedOn = await notifiesProperty(propertyId);
      // Build query with optional date filtering
      let whereClause = 'WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ?';
      let queryParams = [propertyId];

      if (allTime) {
        whereClause += " AND b.BOOKING_STATUS IN ('pending', 'check-In', 'check-Out', 'out-pending')";
      } else if (start && end) {
        whereClause += ' AND (b.CHECK_IN_DATE <= ? AND b.CHECK_OUT_DATE > ?)';
        queryParams.push(end, start);
      } else {
        whereClause += ' AND b.CHECK_IN_DATE >= DATE_SUB(NOW(), INTERVAL 1 MONTH) AND b.CHECK_IN_DATE <= DATE_ADD(NOW(), INTERVAL 2 MONTH)';
      }

      // OPTIMIZATION: the outstanding-balance / master-group-billing lookup used to be
      // inlined as a correlated subquery expression and repeated 8x per output row
      // (~40 dependent subqueries total), which took 20+ seconds even with a few hundred
      // bookings. These CTEs compute the same values once each via plain joins/aggregates.
      const rows = await queryDatabasePromise(`
        WITH payment_booking_totals AS (
          -- the money held on each booking: payments less refunds (discount, deposit and reservation fee rows are not money
          -- towards the charges: the discount and the fee are taken off the charges below)
          SELECT BOOKING_ID, SUM(AMOUNT_PAID) AS AMOUNT
          FROM payments
          WHERE PAYMENT_TYPE NOT IN ('discount','reservation_fee','security_deposit','security_deposit_refund')
          GROUP BY BOOKING_ID
        ),
        billing_total AS (
          SELECT bill2.BOOKING_ID,
            (bill2.ROOM_CHARGE * bill2.QTY - COALESCE(bill2.RESERVATION_FEE,0) - COALESCE(bill2.DISCOUNT_AMOUNT,0)
              + COALESCE(bill2.CANCELLATION_PENALTY,0)) AS TOT
          FROM billing bill2
          WHERE bill2.ACTIVE = 1
        ),
        extension_total AS (
          SELECT be.BOOKING_ID, SUM(be.COST*be.QTY) AS TOT
          FROM booking_extension be
          INNER JOIN booking bke ON bke.IDNo = be.BOOKING_ID
          WHERE be.ACTIVE = 1 AND (bke.GROUP_BOOKING_ID IS NULL OR ${countedRoom('bke')})
          GROUP BY be.BOOKING_ID
        ),
        service_total AS (
          SELECT bs.BOOKING_ID, SUM(bs.TOTAL_COST) AS TOT
          FROM booking_service bs
          INNER JOIN booking bks ON bks.IDNo = bs.BOOKING_ID
          WHERE bs.ACTIVE = 1 AND (bks.GROUP_BOOKING_ID IS NULL OR ${countedRoom('bks')})
          GROUP BY bs.BOOKING_ID
        ),
        outstanding_balance AS (
          -- charges less money held, summed once: paying one kind of charge also covers another
          SELECT bk.IDNo AS BOOKING_ID,
            COALESCE(bb.TOT,0) + COALESCE(eb.TOT,0) + COALESCE(sb.TOT,0) AS BILLED,
            COALESCE(bb.TOT,0) + COALESCE(eb.TOT,0) + COALESCE(sb.TOT,0) - COALESCE(pbt.AMOUNT,0) AS OWED
          FROM booking bk
          LEFT JOIN billing_total bb ON bb.BOOKING_ID = bk.IDNo
          LEFT JOIN extension_total eb ON eb.BOOKING_ID = bk.IDNo
          LEFT JOIN service_total sb ON sb.BOOKING_ID = bk.IDNo
          LEFT JOIN payment_booking_totals pbt ON pbt.BOOKING_ID = bk.IDNo
        ),
        group_main_booking_for_ob AS (
          SELECT gb.IDNo AS GROUP_BOOKING_ID, ${MAIN_OF('gb.IDNo')} AS MAIN_BOOKING_ID
          FROM group_booking gb
          WHERE gb.BILLING_TYPE = 1
            AND EXISTS (SELECT 1 FROM booking b2 WHERE b2.GROUP_BOOKING_ID = gb.IDNo AND b2.ACTIVE = 1)
        ),
        group_outstanding AS (
          -- one-bill group: what the main booking shows is the whole group's bill (the other rooms' services, extensions, balance)
          SELECT gm.MAIN_BOOKING_ID AS BOOKING_ID,
                 IF(SUM(obx.OWED) < 1, 0, SUM(obx.OWED)) AS BALANCE,   -- less than a peso is settled
                 SUM(obx.BILLED) AS BILLED,
                 SUM(obx.BILLED - obx.OWED) AS PAID
          FROM booking bk2
          INNER JOIN group_main_booking_for_ob gm ON gm.GROUP_BOOKING_ID = bk2.GROUP_BOOKING_ID
          INNER JOIN outstanding_balance obx ON obx.BOOKING_ID = bk2.IDNo
          WHERE bk2.ACTIVE = 1
          GROUP BY gm.MAIN_BOOKING_ID
        ),
        group_main_booking AS (
          SELECT gb.IDNo AS GROUP_BOOKING_ID, ${MAIN_OF('gb.IDNo')} AS MAIN_BOOKING_ID
          FROM group_booking gb
          WHERE gb.BILLING_TYPE = 1
            AND EXISTS (SELECT 1 FROM booking b2 WHERE b2.GROUP_BOOKING_ID = gb.IDNo AND b2.ACTIVE = 1)
        ),
        -- Credit (a balance left unpaid on purpose, still to be settled) counts as money NOT yet received,
        -- so a booking on credit keeps its unpaid colour. For a one-bill group it is added up on the main booking.
        credit_unsettled AS (
          SELECT COALESCE(gmb2.MAIN_BOOKING_ID, bkc.IDNo) AS EVAL_BOOKING_ID, SUM(pc.AMOUNT_PAID) AS AMT
          FROM payments pc
          INNER JOIN booking bkc ON bkc.IDNo = pc.BOOKING_ID
          LEFT JOIN group_main_booking gmb2 ON gmb2.GROUP_BOOKING_ID = bkc.GROUP_BOOKING_ID
          WHERE pc.PAYMENT_METHOD IN ('credit', 'marker') AND pc.SETTLED_DATE IS NULL AND pc.AMOUNT_PAID > 0
          GROUP BY COALESCE(gmb2.MAIN_BOOKING_ID, bkc.IDNo)
        ),
        payment_eval AS (
          SELECT bk.IDNo AS BOOKING_ID,
            COALESCE(gmb.MAIN_BOOKING_ID, bk.IDNo) AS PAYMENT_EVAL_BOOKING_ID
          FROM booking bk
          LEFT JOIN group_main_booking gmb ON gmb.GROUP_BOOKING_ID = bk.GROUP_BOOKING_ID
        ),
        payment_exists_nonrefund AS (
          SELECT DISTINCT BOOKING_ID
          FROM payments
          WHERE PAYMENT_TYPE NOT IN ('discount', 'security_deposit', 'security_deposit_refund', 'reservation_fee')
        )
        SELECT
          b.IDNo AS id,
          b.ROOM_ID AS resourceIds,
          c.NAME AS title,
          b.CHECK_IN_DATE AS start,
          b.CHECK_OUT_DATE AS end,
          b.ACTUAL_CHECK_OUT_DT AS actualCheckOut,
          (b.BOOKING_STATUS = 'pending' AND COALESCE(b.HOLD_PENDING, 0) = 0 AND DATE(b.CHECK_IN_DATE) < ${HOTEL_DAY}) AS missedArrival,
          (DATE(b.CHECK_OUT_DATE) < ${HOTEL_DAY}) AS stayOver,
          -- a Late Check-Out added in Extra Services (72), counted like the booking's own Check-Out Status (as the Dashboard does)
          EXISTS (SELECT 1 FROM booking_service lco WHERE lco.BOOKING_ID = b.IDNo AND lco.SERVICE_ID = 72 AND lco.ACTIVE = 1) AS lateCheckoutService,
          -- Pre-calculated background colors
          CASE
            WHEN b.BOOKING_STATUS = 'check-In' THEN '#12866f'
            WHEN b.BOOKING_STATUS = 'check-Out'
              AND COALESCE(ob.BALANCE, 0) + COALESCE(cus.AMT, 0) > 0.009
              THEN '#0b3d91' -- dark blue when checked out but has balance
            WHEN b.BOOKING_STATUS = 'check-Out' THEN '#B3B3B3'
            WHEN b.BOOKING_STATUS = 'pending' AND COALESCE(b.HOLD_PENDING, 0) = 1 THEN '#FF6D00'
            WHEN b.BOOKING_STATUS = 'pending' AND COALESCE(b.CHECK_IN_STATUS, 1) = 0 THEN '#e0a316'
            WHEN b.BOOKING_STATUS = 'pending' THEN '#e53935'
            WHEN b.BOOKING_STATUS = 'out-pending' THEN '#7b6fa8'
            WHEN b.BOOKING_STATUS = 'cancelled' THEN '#000000'
            WHEN b.BOOKING_STATUS = 'maintenance' THEN '#000000'
            WHEN c.NAME = 'Maintenance' THEN '#000000'
            ELSE 'pink'
          END AS backgroundColor,
          -- Pre-calculated extended properties
          COALESCE(bill.ROOM_CHARGE, 0) + COALESCE(bill.AMENITIES_CHARGE, 0) + COALESCE(bill.SERVICES_CHARGE, 0) + COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) AS totalCost,
          COALESCE(ob.BILLED, 0) AS billedTotal,
          COALESCE(ob.BALANCE, 0) + COALESCE(cus.AMT, 0) AS outstandingBalance,
          COALESCE(cus.AMT, 0) AS creditBalance,
          -- money really held (an unsettled credit / marker is owed, not paid); can be above the bill (the guest's credit)
          COALESCE(ob.PAID, 0) - COALESCE(cus.AMT, 0) AS paidTotal,
          CASE WHEN pe.PAYMENT_EVAL_BOOKING_ID <> b.IDNo THEN 1 ELSE 0 END AS balanceIsGroup,
          CASE
            WHEN COALESCE(ob.BALANCE, 0) + COALESCE(cus.AMT, 0) <= 0.009 THEN 'paid'
            WHEN pen.BOOKING_ID IS NOT NULL
              OR COALESCE(bill_main.PAYMENT_STATUS, 'unpaid') IN ('partial_paid', 'partial', 'paid')
            THEN 'partial'
            ELSE 'unpaid'
          END AS paymentStatus,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS totalDays,
          b.BOOKING_STATUS AS bookingStatus,
          COALESCE(b.CHECK_IN_STATUS, 1) AS checkInStatus,
          COALESCE(b.LATE_CHECKOUT, 0) AS checkOutStatus,
          b.GUESTS_COUNT AS guestsCount,
          b.GROUP_BOOKING_ID AS groupBookingId,
          COALESCE(b.HOLD_PENDING, 0) AS holdPending,
          b.BOOKING_CHANNEL AS bookingChannel,
          b.AGENCY_PAYER AS agencyPayer,
          (
            SELECT bc.CANCELLATION_REASON
            FROM booking_cancellation bc
            WHERE bc.BOOKING_ID = b.IDNo
            ORDER BY bc.IDNo DESC
            LIMIT 1
          ) AS cancellationReason,
          (
            SELECT rm.REMARK_TEXT
            FROM remarks rm
            WHERE rm.BOOKING_ID = b.IDNo
              AND rm.CATEGORY = 'Maintenance'
              AND rm.ACTIVE = 1
            ORDER BY rm.IDNo DESC
            LIMIT 1
          ) AS maintenanceReason,
          (
            SELECT rm.REMARK_TEXT
            FROM remarks rm
            WHERE rm.BOOKING_ID = b.IDNo
              AND rm.CATEGORY = 'MaintenanceRestore'
            ORDER BY rm.ACTIVE DESC, rm.IDNo DESC
            LIMIT 1
          ) AS maintenanceRestoreJson,
          COALESCE(b.IS_LONG_TERM_STAY, 0) AS isLongTermStay,
          -- BACK TO BACK (flags BOTH sides): same room, same day, a LATE check-out followed by a LATE check-in.
          -- A regular turnover (or only one of the two being late) is not a back to back.
          EXISTS (
            SELECT 1 FROM booking b2
            WHERE b2.ROOM_ID = b.ROOM_ID
              AND b2.ACTIVE = 1
              AND b2.IDNo <> b.IDNo
              AND b.BOOKING_STATUS NOT IN ('cancelled', 'maintenance')
              AND b2.BOOKING_STATUS NOT IN ('cancelled', 'maintenance')
              AND (
                -- this booking arrives late behind a guest who leaves late
                (COALESCE(b.CHECK_IN_STATUS, 1) = 0 AND DATE(b2.CHECK_OUT_DATE) = DATE(b.CHECK_IN_DATE)
                  AND (COALESCE(b2.LATE_CHECKOUT, 0) = 1 OR EXISTS (SELECT 1 FROM booking_service sb2 WHERE sb2.BOOKING_ID = b2.IDNo AND sb2.SERVICE_ID = 72 AND sb2.ACTIVE = 1)))
                -- this booking leaves late and the next guest arrives late
                OR (COALESCE(b2.CHECK_IN_STATUS, 1) = 0 AND DATE(b2.CHECK_IN_DATE) = DATE(b.CHECK_OUT_DATE)
                  AND (COALESCE(b.LATE_CHECKOUT, 0) = 1 OR EXISTS (SELECT 1 FROM booking_service sb WHERE sb.BOOKING_ID = b.IDNo AND sb.SERVICE_ID = 72 AND sb.ACTIVE = 1)))
              )
          ) AS isBackToBack,
          (
            EXISTS (
              SELECT 1
              FROM booking_service bs
              LEFT JOIN services s ON bs.SERVICE_ID = s.IDNo
              WHERE bs.BOOKING_ID = b.IDNo
                AND bs.ACTIVE = 1
                AND (
                  bs.SERVICE_ID IN (76, -101)
                  OR LOWER(COALESCE(s.SERVICE_NAME, '')) LIKE '%pick%'
                )
            )
            OR (
              b.GROUP_BOOKING_ID IS NOT NULL
              AND EXISTS (
                SELECT 1
                FROM booking b_grp
                INNER JOIN booking_service bs ON bs.BOOKING_ID = b_grp.IDNo AND bs.ACTIVE = 1
                LEFT JOIN services s ON bs.SERVICE_ID = s.IDNo
                WHERE b_grp.GROUP_BOOKING_ID = b.GROUP_BOOKING_ID
                  AND b_grp.ACTIVE = 1
                  AND (
                    bs.SERVICE_ID IN (76, -101)
                    OR LOWER(COALESCE(s.SERVICE_NAME, '')) LIKE '%pick%'
                  )
              )
            )
          ) AS hasPickup,
          COALESCE((
            SELECT SUM(bs.QTY)
            FROM booking_service bs
            WHERE bs.BOOKING_ID = b.IDNo
              AND bs.ACTIVE = 1
              AND (bs.SERVICE_ID IN (74, 75) OR bs.SERVICE_ID IN (SELECT IDNo FROM services WHERE SERVICE_NAME LIKE 'Breakfast (%'))
          ), 0) AS breakfastQty,
          -- Pre-calculated composite status for styling
          CASE
            WHEN b.BOOKING_STATUS = 'pending' AND COALESCE(b.HOLD_PENDING, 0) = 1 THEN 'none'
            WHEN b.BOOKING_STATUS = 'pending' THEN
              CONCAT(
                CASE WHEN COALESCE(b.CHECK_IN_STATUS, 1) = 1 THEN 'regular' ELSE 'late' END,
                '|',
                CASE WHEN COALESCE(b.LATE_CHECKOUT, 0) = 1 THEN 'late' ELSE 'regular' END
              )
            WHEN b.BOOKING_STATUS = 'check-In' THEN
              CONCAT('occupied|', CASE WHEN COALESCE(b.LATE_CHECKOUT, 0) = 1 THEN 'late' ELSE 'regular' END)
            ELSE 'none'
          END AS compositeStatus
        FROM booking b
        INNER JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo AND bill.ACTIVE = 1
        LEFT JOIN payment_eval pe ON pe.BOOKING_ID = b.IDNo
        LEFT JOIN (
          SELECT o1.BOOKING_ID,
                 COALESCE(go.BALANCE, IF(o1.OWED < 1, 0, o1.OWED)) AS BALANCE,
                 COALESCE(go.BILLED, o1.BILLED) AS BILLED,
                 COALESCE(go.PAID, o1.BILLED - o1.OWED) AS PAID
          FROM outstanding_balance o1
          LEFT JOIN group_outstanding go ON go.BOOKING_ID = o1.BOOKING_ID
        ) ob ON ob.BOOKING_ID = pe.PAYMENT_EVAL_BOOKING_ID
        LEFT JOIN credit_unsettled cus ON cus.EVAL_BOOKING_ID = pe.PAYMENT_EVAL_BOOKING_ID
        LEFT JOIN billing bill_main ON bill_main.BOOKING_ID = pe.PAYMENT_EVAL_BOOKING_ID AND bill_main.ACTIVE = 1
        LEFT JOIN payment_exists_nonrefund pen ON pen.BOOKING_ID = pe.PAYMENT_EVAL_BOOKING_ID
        ${whereClause}
        ORDER BY b.CHECK_IN_DATE ASC
        ${allTime ? '' : 'LIMIT 2000'}
      `, queryParams);
      
      // a group whose rooms were paid on their own: each bar shows its own room's balance and colour
      try { await require('./groupRoomPaymentModel').applyPerRoomStatus(rows); } catch (e) { console.warn('per-room payment status skipped:', e.message); }

      // Format the data for FullCalendar
      return rows.map(row => {
        // Ensure proper date formatting for FullCalendar
        const startDate = new Date(row.start);
        const endDate = new Date(row.end);

        // Set check-in time to 3 PM and check-out time to 12 noon
        startDate.setHours(15, 0, 0, 0);   // 3 PM
        endDate.setHours(12, 0, 0, 0);    // 12 noon
        
        const isMaintenanceRow =
          row.bookingStatus === 'maintenance' ||
          String(row.title || '').trim() === 'Maintenance';
        const guestName = isMaintenanceRow
          ? 'Maintenance'
          : (row.title || 'No Name');
        const isAgencyBooking = !isMaintenanceRow
          && String(row.bookingChannel || '').toLowerCase() === 'agency';

        let maintenanceGuestName = '';
        if (row.maintenanceRestoreJson) {
          try {
            const restoreData = JSON.parse(row.maintenanceRestoreJson);
            maintenanceGuestName = String(restoreData?.guestName || '').trim();
          } catch (parseErr) {
            maintenanceGuestName = '';
          }
        }

        return {
          id: String(row.id),
          resourceIds: [String(row.resourceIds)],
          title: isAgencyBooking ? `AG - ${guestName}` : guestName,
          start: startDate.toISOString(),
          end: endDate.toISOString(),
          backgroundColor: row.backgroundColor,
          extendedProps: {
            totalCost: row.totalCost,
            billedTotal: Number(row.billedTotal) || 0,
            outstandingBalance: Number(row.outstandingBalance) || 0,
            creditBalance: Number(row.creditBalance) || 0,
            paidTotal: Number(row.paidTotal) || 0,
            balanceIsGroup: Number(row.balanceIsGroup) === 1,
            paymentStatus: row.paymentStatus,
            totalDays: row.totalDays,
            actualCheckOut: row.actualCheckOut || null,
            missedArrival: missedOn && Number(row.missedArrival) === 1,       // arrival day passed, never checked in (Clark Central only)
            missedStayOver: missedOn && Number(row.missedArrival) === 1 && Number(row.stayOver) === 1,   // ...and the whole stay is over: a no-show
            lateCheckoutService: Number(row.lateCheckoutService) === 1,
            bookingStatus: isMaintenanceRow ? 'maintenance' : row.bookingStatus,
            checkInStatus: row.checkInStatus,
            checkOutStatus: row.checkOutStatus,
            guestsCount: row.guestsCount,
            holdPending: Number(row.holdPending) === 1,
            isBackToBack: !!row.isBackToBack,
            groupBookingId: row.groupBookingId,
            bookingChannel: row.bookingChannel || 'walk-in',
            agencyPayer: row.agencyPayer || 'agency',
            compositeStatus: row.compositeStatus,
            isLongTermStay: !!row.isLongTermStay,
            hasPickup: !!row.hasPickup,
            breakfastQty: Number(row.breakfastQty) || 0,
            cancellationReason: row.cancellationReason || '',
            maintenanceReason: row.maintenanceReason || '',
            maintenanceGuestName
          }
        };
      });
    } catch (error) {
      console.error('❌ Error in getOptimizedBookingsForCalendar:', error.message);
      throw error;
    }
  }

  // Get detailed bookings for a specific date
  static async getDetailedBookings(date, propertyId) {
    try {
      const results = await queryDatabasePromise(`
        SELECT
          b.IDNo AS id,
          b.ROOM_ID AS room_id,
          r.ROOM_NUMBER AS room_number,
          IFNULL(c.NAME, 'Guest') AS customer_name,
          b.CHECK_IN_DATE AS checkin_date,
          b.CHECK_OUT_DATE AS checkout_date,
          b.CONFIRMATION_NUMBER AS confirmation_number,
          b.GUESTS_COUNT AS guests_count,
          DATE_FORMAT(b.ENCODED_DT, '%Y-%m-%d %H:%i:%s') AS booking_time,
          b.BOOKING_STATUS AS booking_status,
          billing.PAYMENT_STATUS AS payment_status
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN billing ON b.IDNo = billing.BOOKING_ID
        WHERE b.ACTIVE = 1
          AND b.PROPERTY_ID = ?
          AND billing.ACTIVE = 1
          AND (
            DATE(b.CHECK_IN_DATE) <= ?
            AND DATE(b.CHECK_OUT_DATE) > ?
          )
        ORDER BY b.ENCODED_DT DESC
      `, [propertyId, date, date]);

      const bookings = results.map((result) => ({
        id: result.id,
        roomId: result.room_id,
        roomNumber: result.room_number,
        customerName: result.customer_name,
        checkInDate: result.checkin_date,
        checkOutDate: result.checkout_date,
        confirmationNumber: result.confirmation_number,
        guestsCount: result.guests_count,
        bookingTime: result.booking_time,
        bookingStatus: result.booking_status,
        paymentStatus: result.payment_status,
      }));

      return bookings;
    } catch (error) {
      throw error;
    }
  }

  // Update booking - OPTIMIZED VERSION (3x faster)
  static async updateBooking(id, room, checkIn, checkOut, options = {}, propertyId) {
    try {
      const {
        isExtended = false,
        originalCheckOut = null,
        extensionDate = null,
        oldRoomNumber = null,
        newRoomId = null,
        userId = null,
        newRoomPrice = null
      } = options || {};

      let isRoomTransfer = false;
      let priceDifference = 0;
      // OPTIMIZATION: Single query to get both room IDs at once
      // r1.PROPERTY_ID filter matters here: ROOM_NUMBER isn't unique system-wide
      // (Pool Villa can have its own Room "3"), so without it this could match
      // the wrong property's room with the same number.
      const roomInfo = await queryDatabasePromise(`
        SELECT
          b.ROOM_ID as currentRoomId,
          r1.IDNo as newRoomId
        FROM booking b
        CROSS JOIN room r1
        WHERE b.IDNo = ? AND b.ACTIVE = 1
          AND r1.ROOM_NUMBER = ? AND r1.ACTIVE = 1 AND r1.PROPERTY_ID = ?
      `, [id, room, propertyId]);

      if (roomInfo.length === 0) {
        return false;
      }

      const { currentRoomId: currentRoom, newRoomId: targetRoom } = roomInfo[0];

      // Check if this is a room transfer (different room)
      isRoomTransfer = currentRoom !== targetRoom;

      if (isRoomTransfer) {
        // Another room (and maybe other days): one real transaction - the move, its log and the price difference line
        // (helpers/roomTransferCharge.js, priced for the NEW dates) all go in, or none of it does.
        // newRoomPrice = the price of the nights in the new room as confirmed in the transfer window; without it the price stays.
        const quote = await quoteRoomTransfer({ bookingId: id, newRoomId: targetRoom, transferDate: new Date(), propertyId, checkIn, checkOut });
        if (!quote) return false;
        const conn = await pool.promise().getConnection();
        try {
          await conn.beginTransaction();
          const [upd] = await conn.query(`
            UPDATE booking
            SET ROOM_ID = ?, CHECK_IN_DATE = ?, CHECK_OUT_DATE = ?,
                TRANSFER = 1, TRANSFER_FROM = ?, EDITED_BY = ?, EDITED_DT = NOW()
            WHERE IDNo = ? AND ROOM_ID = ? AND ACTIVE = 1
          `, [targetRoom, checkIn, checkOut, currentRoom, userId, id, currentRoom]);
          if (!upd.affectedRows) { await conn.rollback(); return false; }
          await conn.query(`
            INSERT INTO room_transfer_logs (
              BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY
            ) VALUES (?, ?, ?, NOW(), ?)
          `, [id, currentRoom, targetRoom, userId]);
          const line = await addRoomTransferLine(conn, { quote, newPart: newRoomPrice, userId });
          priceDifference = line ? line.difference : 0;
          await conn.commit();
        } catch (txError) {
          await conn.rollback();
          throw txError;
        } finally {
          conn.release();
        }
      } else {
        // Just update dates if same room
        // (The room statuses are worked out from the bookings after the move: see below.)
        const upd = await queryDatabasePromise(`
          UPDATE booking 
          SET CHECK_IN_DATE = ?, CHECK_OUT_DATE = ?
          WHERE IDNo = ? AND ACTIVE = 1
        `, [checkIn, checkOut, id]);
        if (upd.affectedRows === 0) {
          return false;
        }
      }

      // A checked-in guest dragged to another room: new room Occupied, the room they left Cleaning (logged). A reservation changes nothing.
      if (isRoomTransfer) await followGuest({ bookingId: id, fromRoomId: currentRoom, toRoomId: targetRoom, userId, via: 'Moved on the Calendar' });

      // Room statuses from what is really in the rooms now: a guest checked in = Occupied; otherwise Available (Out of order / Cleaning stay as they are)
      await CalendarModel.syncRoomOccupancy(currentRoom);
      if (targetRoom !== currentRoom) await CalendarModel.syncRoomOccupancy(targetRoom);

      // If this change came from an extension, update EXTENDED flags/days
      if (isExtended && originalCheckOut) {
        console.log('🔍 Calendar model processing extension:', { isExtended, originalCheckOut, checkOut });
        
        // Compute added days
        const daysAddedQuery = `SELECT GREATEST(DATEDIFF(?, ?), 0) AS daysAdded`;
        const daysAddedRes = await queryDatabasePromise(daysAddedQuery, [checkOut, originalCheckOut]);
        const daysAdded = daysAddedRes?.[0]?.daysAdded || 0;
        
        console.log('📊 Days added calculation:', { daysAdded, checkOut, originalCheckOut });

        if (daysAdded > 0) {
          console.log('✅ Updating booking with EXTENDED flags:', { daysAdded, id });
          
          // Mark booking extended and increment EXTENDED_DAYS
          await queryDatabasePromise(`
            UPDATE booking
            SET EXTENDED = 1,
                EXTENDED_DAYS = IFNULL(EXTENDED_DAYS, 0) + ?
            WHERE IDNo = ? AND ACTIVE = 1
          `, [daysAdded, id]);
          
          console.log('✅ Booking EXTENDED flags updated successfully');

          // NOTE: booking_extension record is inserted in extendStay method, not here
          // This updateBooking method is only for updating the booking dates/flags
        }
      }

      console.log('🎯 Calendar model update result:', { success: true, isRoomTransfer, isExtended, daysAdded: isExtended ? 'calculated' : 'N/A' });
      return { success: true, isRoomTransfer, priceDifference };
    } catch (error) {
      throw error;
    }
  }

  // Get available rooms
  static async getAvailableRooms(propertyId) {
    try {
      const results = await queryDatabasePromise(`
        SELECT ROOM_NUMBER
        FROM room
        WHERE ROOM_STATUS = 1 AND ACTIVE = 1 AND PROPERTY_ID = ?
        ORDER BY ROOM_NUMBER ASC
      `, [propertyId]);
      return results.map(r => r.ROOM_NUMBER);
    } catch (error) {
      throw error;
    }
  }

  // Get bookings for a specific date range
  static async getBookingsByDateRange(startDate, endDate, propertyId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.NAME AS CUSTOMER_NAME,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          b.BOOKING_STATUS,
          b.CHECK_IN_STATUS,
          COALESCE(bill.ROOM_CHARGE, 0) + COALESCE(bill.AMENITIES_CHARGE, 0) + COALESCE(bill.SERVICES_CHARGE, 0) + COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) AS TOTAL_COST,
          bill.PAYMENT_STATUS,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TOTAL_DAYS
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo
        WHERE b.ACTIVE = 1
          AND b.PROPERTY_ID = ?
          AND (
            (b.CHECK_IN_DATE <= ? AND b.CHECK_OUT_DATE > ?) OR
            (b.CHECK_IN_DATE < ? AND b.CHECK_OUT_DATE >= ?) OR
            (b.CHECK_IN_DATE >= ? AND b.CHECK_OUT_DATE <= ?)
          )
        ORDER BY b.CHECK_IN_DATE ASC
      `, [propertyId, endDate, startDate, endDate, startDate, startDate, endDate]);
      return rows;
    } catch (error) {
      throw error;
    }
  }

  // Get room availability for a specific date range
  static async getRoomAvailability(startDate, endDate, propertyId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT
          r.IDNo AS RoomID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          r.ROOM_STATUS,
          r.ROOM_MAINTENANCE_STATUS,
          CASE
            WHEN b.IDNo IS NOT NULL THEN 'occupied'
            WHEN r.ROOM_MAINTENANCE_STATUS = 'maintenance' THEN 'maintenance'
            WHEN r.ROOM_STATUS = 'cleaning' THEN 'cleaning'
            ELSE 'available'
          END AS availability_status
        FROM room r
        LEFT JOIN booking b ON r.IDNo = b.ROOM_ID
          AND b.ACTIVE = 1
          AND (
            (b.CHECK_IN_DATE <= ? AND b.CHECK_OUT_DATE > ?) OR
            (b.CHECK_IN_DATE < ? AND b.CHECK_OUT_DATE >= ?) OR
            (b.CHECK_IN_DATE >= ? AND b.CHECK_OUT_DATE <= ?)
          )
        WHERE r.ACTIVE = 1 AND r.PROPERTY_ID = ?
        ORDER BY r.ROOM_FLOOR ASC, r.ROOM_NUMBER ASC
      `, [endDate, startDate, endDate, startDate, startDate, endDate, propertyId]);
      return rows;
    } catch (error) {
      throw error;
    }
  }

  // Get booking details for a specific booking
  static async getBookingDetails(bookingId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.NAME AS CUSTOMER_NAME,
          c.CONTACTNo AS CUSTOMER_CONTACT,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          rt.NAME AS ROOM_TYPE,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          b.BOOKING_STATUS,
          b.CHECK_IN_STATUS,
          COALESCE(bill.ROOM_CHARGE, 0) + COALESCE(bill.AMENITIES_CHARGE, 0) + COALESCE(bill.SERVICES_CHARGE, 0) + COALESCE(bill.LATE_CHECKOUT_CHARGE, 0) AS TOTAL_COST,
          bill.PAYMENT_STATUS,
          b.GUESTS_COUNT,
          b.REMARKS,
          b.CONFIRMATION_NUMBER,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TOTAL_DAYS
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN billing bill ON bill.BOOKING_ID = b.IDNo
        WHERE b.IDNo = ? AND b.ACTIVE = 1
      `, [bookingId]);
      return rows[0];
    } catch (error) {
      throw error;
    }
  }

  // Get rooms by floor
  static async getRoomsByFloor(floorNumber, propertyId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT
          r.IDNo AS RoomID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          rt.NAME AS ROOM_TYPE,
          NULL AS ROOM_RATE,
          r.ROOM_STATUS,
          r.ROOM_MAINTENANCE_STATUS
        FROM room r
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        WHERE r.ACTIVE = 1 AND r.ROOM_FLOOR = ? AND r.PROPERTY_ID = ?
        ORDER BY r.ROOM_NUMBER ASC
      `, [floorNumber, propertyId]);
      return rows;
    } catch (error) {
      throw error;
    }
  }

  // Get floors for dropdown
  static async getFloors(propertyId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT DISTINCT ROOM_FLOOR as floor_number
        FROM room
        WHERE ACTIVE = 1 AND PROPERTY_ID = ?
        ORDER BY ROOM_FLOOR ASC
      `, [propertyId]);
      return rows;
    } catch (error) {
      throw error;
    }
  }

  // Get pending bookings for a specific room
  static async getPendingBookings(roomId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          c.NAME AS CUSTOMER_NAME,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          b.BOOKING_STATUS,
          r.ROOM_NUMBER
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        WHERE b.ROOM_ID = ? 
          AND b.ACTIVE = 1
          AND b.BOOKING_STATUS IN ('pending', 'check-In')
        ORDER BY b.CHECK_IN_DATE ASC
      `, [roomId]);
      return rows;
    } catch (error) {
      throw error;
    }
  }

  // Get room details for calendar
  static async getRoomDetails(roomId) {
    try {
      const rows = await queryDatabasePromise(`
        SELECT 
          r.IDNo AS RoomID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          r.ROOM_TYPE_ID,
          r.ROOM_VIEW,
          r.ROOM_BED,
          r.ROOM_MAX,
          NULL AS ROOM_PRICE,
          r.AMENITIES,
          rt.NAME AS ROOM_TYPE_NAME,
          NULL AS BASE_PRICE,
          rt.SEASONAL_PRICES
        FROM room r
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        WHERE r.IDNo = ? AND r.ACTIVE = 1
      `, [roomId]);
      return rows[0];
    } catch (error) {
      throw error;
    }
  }

  // Update booking status
  static async updateBookingStatus(bookingId, status) {
    try {
      await queryDatabasePromise(
        'UPDATE booking SET BOOKING_STATUS = ? WHERE IDNo = ?',
        [status, bookingId]
      );
    } catch (error) {
      throw error;
    }
  }

  // Get calendar statistics
  static async getCalendarStats(propertyId) {
    try {
      const today = new Date().toISOString().split('T')[0];

      const [totalBookings, todayCheckIns, todayCheckOuts, availableRooms] = await Promise.all([
        queryDatabasePromise('SELECT COUNT(*) as count FROM booking WHERE ACTIVE = 1 AND PROPERTY_ID = ?', [propertyId]),
        queryDatabasePromise('SELECT COUNT(*) as count FROM booking WHERE DATE(CHECK_IN_DATE) = ? AND ACTIVE = 1 AND PROPERTY_ID = ?', [today, propertyId]),
        queryDatabasePromise('SELECT COUNT(*) as count FROM booking WHERE DATE(CHECK_OUT_DATE) = ? AND ACTIVE = 1 AND PROPERTY_ID = ?', [today, propertyId]),
        queryDatabasePromise('SELECT COUNT(*) as count FROM room WHERE ACTIVE = 1 AND ROOM_STATUS = "available" AND PROPERTY_ID = ?', [propertyId])
      ]);

      return {
        totalBookings: totalBookings[0].count,
        todayCheckIns: todayCheckIns[0].count,
        todayCheckOuts: todayCheckOuts[0].count,
        availableRooms: availableRooms[0].count
      };
    } catch (error) {
      throw error;
    }
  }

  // Get available rooms for transfer (copied from dashboard logic)
  static async getTransferAvailableRooms(currentRoom, checkOutDate, propertyId) {
    try {
      // Get the current date (transferDate) in YYYY-MM-DD format
      const transferDate = new Date().toISOString().split('T')[0];
      const formattedCheckOutDate = new Date(checkOutDate).toISOString().split('T')[0];

      const rows = await queryDatabasePromise(`
        SELECT
          r.IDNo AS ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_STATUS,
          r.ROOM_FLOOR,
          (SELECT DATE(b.CHECK_OUT_DATE)
            FROM booking b
            WHERE b.ROOM_ID = r.IDNo
              AND DATE(b.CHECK_OUT_DATE) = ?
            LIMIT 1) AS OCCUPANT_CHECK_OUT_TODAY
        FROM room r
        WHERE r.IDNo != ?
          AND r.IDNo NOT IN (
            SELECT b.ROOM_ID
            FROM booking b
            WHERE NOT (
              DATE(b.CHECK_OUT_DATE) <= ?
              OR DATE(b.CHECK_IN_DATE) >= ?
            )
          )
          AND r.ROOM_STATUS NOT IN (3, 5)
          AND ${notOverdueSql('r')}
          AND r.ACTIVE = 1
          AND r.PROPERTY_ID = ?
      `, [transferDate, currentRoom, transferDate, formattedCheckOutDate, propertyId]);

      return rows;
    } catch (error) {
      throw error;
    }
  }

  // Transfer room (copied from dashboard logic)
  // Moves a booking to another room (drag on the Calendar). One real transaction (before, START TRANSACTION / COMMIT were sent
  // through the pool, so each statement could run on another connection and nothing could be rolled back).
  // newRoomPrice: the price of the remaining nights in the new room as confirmed in the transfer window
  // (helpers/roomTransferCharge.js); the difference with the old price becomes its own line. Without it the price stays.
  static async transferRoom(bookingId, oldRoomNumber, newRoomId, transferDate, propertyId, userId = null, newRoomPrice = null) {
    // ROOM_NUMBER isn't unique system-wide: the property matters
    const oldRoomResult = await queryDatabasePromise(
      'SELECT IDNo FROM room WHERE ROOM_NUMBER = ? AND PROPERTY_ID = ?', [oldRoomNumber, propertyId]
    );
    if (oldRoomResult.length === 0) return { success: false, error: 'Old room not found' };
    const oldRoomId = oldRoomResult[0].IDNo;

    const quote = await quoteRoomTransfer({ bookingId, newRoomId, transferDate, propertyId });
    if (!quote) return { success: false, error: 'Booking or new room not found' };
    if (Number(quote.oldRoomId) !== Number(oldRoomId)) return { success: false, error: 'The booking is no longer in that room. Refresh the calendar.' };

    const conn = await pool.promise().getConnection();
    let line = null;
    try {
      await conn.beginTransaction();
      const [upd] = await conn.query(
        `UPDATE booking SET ROOM_ID = ?, TRANSFER = 1, TRANSFER_FROM = ?, EDITED_BY = ?, EDITED_DT = NOW()
          WHERE IDNo = ? AND ROOM_ID = ? AND ACTIVE = 1`,
        [newRoomId, oldRoomId, userId, bookingId, oldRoomId]
      );
      if (!upd.affectedRows) throw new Error('The booking is no longer in that room. Refresh the calendar.');
      await conn.query(
        'INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY) VALUES (?, ?, ?, ?, ?)',
        [bookingId, oldRoomId, newRoomId, transferDate, userId]
      );
      line = await addRoomTransferLine(conn, { quote, newPart: newRoomPrice, userId });
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }

    // a checked-in guest takes the status along: new room Occupied, the room they left Cleaning (logged, helpers/roomOccupancy.js)
    await followGuest({ bookingId, fromRoomId: oldRoomId, toRoomId: newRoomId, userId, via: 'Move room · Calendar' });

    return { success: true, message: 'Room transfer successful.', priceDifference: line ? line.difference : 0 };
  }

  // Get transfer logs for a specific booking (copied from dashboard logic)
  static async getTransferLogs(bookingId) {
    try {
      console.log('🔍 Calendar getting transfer logs for booking:', bookingId);
      
      const logs = await queryDatabasePromise(`
        SELECT 
          rtl.IDNo AS LogID,
          rtl.BOOKING_ID AS BookingID,
          rtl.OLD_ROOM_ID,
          oldRoom.ROOM_NUMBER AS OldRoomNumber,
          rtl.NEW_ROOM_ID,
          newRoom.ROOM_NUMBER AS NewRoomNumber,
          rtl.TRANSFER_DATE,
          u.FULLNAME AS MovedBy
        FROM room_transfer_logs rtl
        LEFT JOIN room oldRoom ON oldRoom.IDNo = rtl.OLD_ROOM_ID
        LEFT JOIN room newRoom ON newRoom.IDNo = rtl.NEW_ROOM_ID
        LEFT JOIN user_info u ON u.IDno = rtl.TRANSFERRED_BY
        WHERE rtl.BOOKING_ID = ?
        ORDER BY rtl.TRANSFER_DATE ASC
      `, [bookingId]);
      
      console.log('📊 Calendar transfer logs raw data:', logs);
      
      const formattedLogs = logs.map(log => ({
        ...log,
        FORMATTED_DATE: new Date(log.TRANSFER_DATE).toLocaleString('en-US', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        })
      }));
      
      console.log('📊 Calendar transfer logs formatted:', formattedLogs);
      
      return formattedLogs;
    } catch (error) {
      console.error('❌ Error getting calendar transfer logs:', error);
      throw error;
    }
  }

  // Check room availability for extension (copied from dashboard logic)
  static async checkExtendRoom(roomId, checkoutDate, daysToExtend, propertyId) {
    try {
      const checkoutDateObj = new Date(checkoutDate);
      if (isNaN(checkoutDateObj) || !daysToExtend) {
        throw new Error("Invalid parameters.");
      }

      // Calculate the extended end date
      const extendedEndDate = new Date(checkoutDateObj);
      extendedEndDate.setDate(extendedEndDate.getDate() + parseInt(daysToExtend));

      // Check if the current room is available during the full extended period
      const currentRoomQuery = `
        SELECT 1
        FROM booking
        WHERE ROOM_ID = ?
        AND (
          CHECK_IN_DATE < ?
          AND CHECK_OUT_DATE > ?
        )
        AND ACTIVE = 1
      `;
      const isRoomUnavailable = (
        await queryDatabasePromise(currentRoomQuery, [
          roomId,
          extendedEndDate.toISOString().slice(0, 19).replace("T", " "),
          checkoutDateObj.toISOString().slice(0, 19).replace("T", " "),
        ])
      ).length > 0;

      let availableRooms = [];
      if (isRoomUnavailable) {
        // Fetch rooms available for the full extended period
        const availableRoomsQuery = `
          SELECT r.IDNo AS ROOM_ID, r.ROOM_NUMBER, rt.NAME AS RoomType, r.ROOM_FLOOR
          FROM room r
          JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
          WHERE r.ACTIVE = 1
          AND r.PROPERTY_ID = ?
          AND NOT EXISTS (
            SELECT 1 FROM booking b
            WHERE b.ROOM_ID = r.IDNo
            AND (
              b.CHECK_IN_DATE < ?
              AND b.CHECK_OUT_DATE > ?
            )
            AND b.ACTIVE = 1
          )
        `;
        availableRooms = await queryDatabasePromise(availableRoomsQuery, [
          propertyId,
          extendedEndDate.toISOString().slice(0, 19).replace("T", " "),
          checkoutDateObj.toISOString().slice(0, 19).replace("T", " "),
        ]);
      }

      return { currentRoomAvailable: !isRoomUnavailable, availableRooms };
    } catch (error) {
      throw error;
    }
  }

  // Extend stay (copied from dashboard logic)
  static async extendStay(currentRoomId, newRoomId, daysToExtend, bookingId, cost, userId = null) {
    try {
      const parsedCost = parseFloat(cost) || 0;

      // Fetch the current booking's checkout date and check if it's a group booking
      const currentBookingQuery = `SELECT CHECK_OUT_DATE, c.IS_GROUP 
                                   FROM booking b
                                   JOIN customer c ON b.CUSTOMER_ID = c.IDNo 
                                   WHERE b.IDNo = ? AND b.ACTIVE = 1`;
      const result = await queryDatabasePromise(currentBookingQuery, [bookingId]);

      if (!result || result.length === 0) {
        throw new Error("Booking not found. Please check the booking ID.");
      }

      const currentBooking = result[0];
      const currentCheckoutDate = new Date(currentBooking.CHECK_OUT_DATE);
      const isGroup = currentBooking.IS_GROUP === 1;

      // Compute the new checkout date
      const newCheckoutDate = new Date(currentCheckoutDate);
      newCheckoutDate.setDate(newCheckoutDate.getDate() + parseInt(daysToExtend, 10));

      // Convert to MySQL format
      const formattedNewCheckoutDate = newCheckoutDate;

      // Check for booking conflicts
      const conflictQuery = `
        SELECT 1
        FROM booking
        WHERE ROOM_ID = ?
        AND CHECK_IN_DATE < ?
        AND CHECK_OUT_DATE > ?
        AND IDNo != ?
        AND ACTIVE = 1
      `;
      const conflict = (
        await queryDatabasePromise(conflictQuery, [
          newRoomId || currentRoomId,
          formattedNewCheckoutDate,
          currentCheckoutDate,
          bookingId,
        ])
      ).length > 0;

      if (conflict) {
        throw new Error("The selected room is unavailable for the extended period.");
      }

      // Perform the extension
      if (!newRoomId || newRoomId === currentRoomId) {
        // Extend stay in the current room
        const query = `
         UPDATE booking
          SET CHECK_OUT_DATE = ?, EXTENDED = 1, EXTENDED_DAYS = EXTENDED_DAYS + ?
          WHERE ROOM_ID = ? AND IDNo = ? AND ACTIVE = 1
              `;
        await queryDatabasePromise(query, [formattedNewCheckoutDate, daysToExtend, currentRoomId, bookingId]);

        // The current room is Occupied only when the guest is checked in (a reservation that is extended changes no room)
        await occupyRoom({ bookingId, roomId: currentRoomId, userId, via: 'Extend stay · Calendar' });
      } else {
        // Transfer the guest to a new room
        const transferQuery = `
           UPDATE booking
          SET ROOM_ID = ?, CHECK_OUT_DATE = ?, TRANSFER = 1, EXTENDED = 1, EXTENDED_DAYS = EXTENDED_DAYS + ?
          WHERE ROOM_ID = ? AND IDNo = ? AND ACTIVE = 1
        `;
        await queryDatabasePromise(transferQuery, [newRoomId, formattedNewCheckoutDate, daysToExtend, currentRoomId, bookingId]);

        // A checked-in guest takes the status along: new room Occupied, the room they left Cleaning (a reservation changes nothing)
        await followGuest({ bookingId, fromRoomId: currentRoomId, toRoomId: newRoomId, userId, via: 'Extend stay with a new room · Calendar' });

        // Insert a record into the room_transfer_logs table
        const transferLogQuery = `
          INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY)
          VALUES (?, ?, ?, NOW(), ?)
        `;
        await queryDatabasePromise(transferLogQuery, [bookingId, currentRoomId, newRoomId, userId]);
      }

      // Insert extension record
      const insertExtensionQuery = `
        INSERT INTO booking_extension (
          BOOKING_ID,
          EXTEND_DATE,
          QTY,
          COST,
          PAYMENT_STATUS,
          ENCODED_BY
        )
        VALUES (?, CURDATE(), ?, ?, 'unpaid', ?)
      `;
      await queryDatabasePromise(insertExtensionQuery, [
        bookingId,
        daysToExtend,
        parsedCost,
        userId// Use actual user ID or default to 1
      ]);
      await syncPerNightServices([bookingId]);   // extra bed: the added nights

      await queryDatabasePromise(
        `UPDATE billing
         SET PAYMENT_STATUS = 'partial_paid'
         WHERE BOOKING_ID = ? AND ACTIVE = 1 AND PAYMENT_STATUS = 'paid'`,
        [bookingId]
      );

      return { success: true };
    } catch (error) {
      throw error;
    }
  }

  // Get booking extensions for a specific booking
  static async getBookingExtensions(bookingId) {
    try {
      const extensions = await queryDatabasePromise(`
        SELECT 
          be.IDNo,
          be.BOOKING_ID,
          be.EXTEND_DATE,
          be.QTY,
          be.COST,
          be.PAYMENT_STATUS,
          be.ENCODED_BY,
          DATE_FORMAT(be.EXTEND_DATE, '%m/%d/%Y') as FORMATTED_DATE
        FROM booking_extension be
        WHERE be.BOOKING_ID = ? AND be.ACTIVE = 1
        ORDER BY be.EXTEND_DATE DESC
      `, [bookingId]);

      return extensions;
    } catch (error) {
      throw error;
    }
  }

  // Remove booking extension
  static async removeBookingExtension(extensionId, bookingId) {
    try {
      // Get the extension details first
      const extensionQuery = `
        SELECT QTY, COST, BOOKING_ID
        FROM booking_extension 
        WHERE IDNo = ? AND BOOKING_ID = ? AND ACTIVE = 1
      `;
      const extension = await queryDatabasePromise(extensionQuery, [extensionId, bookingId]);

      if (extension.length === 0) {
        throw new Error("Extension not found.");
      }

      const extensionData = extension[0];
      const daysToRemove = extensionData.QTY;
      const costToRemove = extensionData.COST;

      // Get current booking details
      const bookingQuery = `
        SELECT CHECK_IN_DATE, CHECK_OUT_DATE, EXTENDED_DAYS, ROOM_ID
        FROM booking
        WHERE IDNo = ?
      `;
      const booking = await queryDatabasePromise(bookingQuery, [bookingId]);

      if (booking.length === 0) {
        throw new Error("Booking not found.");
      }

      const bookingData = booking[0];
      const currentCheckoutDate = new Date(bookingData.CHECK_OUT_DATE);
      
      // Calculate new checkout date by subtracting the extension days
      const newCheckoutDate = new Date(currentCheckoutDate);
      newCheckoutDate.setDate(newCheckoutDate.getDate() - daysToRemove);

      // Start transaction
      await queryDatabasePromise('START TRANSACTION');

      // Remove the extension record
      await queryDatabasePromise(`
        DELETE FROM booking_extension
        WHERE IDNo = ? AND BOOKING_ID = ?
      `, [extensionId, bookingId]);

      // Update the booking to reduce extended days and checkout date
      await queryDatabasePromise(`
        UPDATE booking
        SET EXTENDED_DAYS = GREATEST(0, EXTENDED_DAYS - ?),
            CHECK_OUT_DATE = ?
        WHERE IDNo = ?
      `, [daysToRemove, newCheckoutDate, bookingId]);

      // If extended days becomes 0, reset the EXTENDED flag
      await queryDatabasePromise(`
        UPDATE booking
        SET EXTENDED = CASE 
          WHEN EXTENDED_DAYS = 0 THEN 0 
          ELSE EXTENDED 
        END
        WHERE IDNo = ?
      `, [bookingId]);

      // Commit transaction
      await queryDatabasePromise('COMMIT');
      await syncPerNightServices([bookingId]);   // extra bed: without the removed nights

      return { 
        success: true, 
        message: "Extension removed successfully.",
        newCheckoutDate: newCheckoutDate,
        daysRemoved: daysToRemove
      };
    } catch (error) {
      // Rollback on error
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

  // Check late check-out room availability (copied from dashboard logic)
  static async checkLateCheckRoom(roomId, checkoutDate, currentBookingId, propertyId) {
    try {
      // Convert checkoutDate to ISO 8601 format for logging and consistency
      const formattedCheckoutDate = new Date(checkoutDate).toISOString();

      // Fetch all future bookings for this room, EXCLUDING the current booking
      const nextBookingsQuery = `
        SELECT IDNo, CHECK_IN_STATUS, CHECK_IN_DATE
        FROM booking
        WHERE ROOM_ID = ? 
        AND CHECK_IN_DATE >= ? -- Only future bookings
        AND IDNo != ?  -- EXCLUDE CURRENT BOOKING
        AND ACTIVE = 1
        ORDER BY CHECK_IN_DATE ASC
      `;
      const nextBookings = await queryDatabasePromise(nextBookingsQuery, [roomId, formattedCheckoutDate, currentBookingId]);

      // Find the next check-in that might cause a conflict
      const conflictingBooking = nextBookings.find(booking => 
        booking.CHECK_IN_STATUS === 1 && 
        new Date(booking.CHECK_IN_DATE) <= new Date(checkoutDate)
      );

      if (conflictingBooking) {
        // Fetch available rooms if a room change is needed
        const availableRoomsQuery = `
          SELECT r.IDNo AS ROOM_ID, r.ROOM_NUMBER, r.ROOM_FLOOR, rt.NAME AS RoomType
          FROM room r
          JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
          WHERE r.ACTIVE = 1
          AND r.PROPERTY_ID = ?
          AND NOT EXISTS (
            SELECT 1 FROM booking b
            WHERE b.ROOM_ID = r.IDNo
            AND b.CHECK_IN_DATE <= DATE_ADD(?, INTERVAL 1 DAY) -- Includes check-ins on the same day
            AND b.CHECK_OUT_DATE > ?
          )
        `;
        const availableRooms = await queryDatabasePromise(availableRoomsQuery, [propertyId, formattedCheckoutDate, formattedCheckoutDate]);

        return {
          needRoomChange: true,
          availableRooms,
          message: "A Regular Check-In is scheduled during your Late Check-Out. Please select a new room."
        };
      }

      // If no conflicting next booking, guest can stay in the same room
      return { 
        needRoomChange: false 
      };

    } catch (error) {
      throw error;
    }
  }

  // Process late check-out (copied from dashboard logic)
  static async processLateCheckout(currentRoomId, newRoomId, bookingId, lateCheckoutFee = 0, userId = null) {
    try {
      const fee = Math.max(0, parseFloat(lateCheckoutFee) || 0);

      // If a new room is chosen, transfer the guest
      if (newRoomId && newRoomId !== currentRoomId) {
        // Update booking table
        const transferQuery = `
          UPDATE booking
          SET ROOM_ID = ?, TRANSFER = 1
          WHERE IDNo = ? AND ACTIVE = 1
        `;
        await queryDatabasePromise(transferQuery, [newRoomId, bookingId]);

        // Log transfer in room_transfer_logs
        const logTransferQuery = `
          INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY)
          VALUES (?, ?, ?, NOW(), ?)
        `;
        await queryDatabasePromise(logTransferQuery, [bookingId, currentRoomId, newRoomId, userId]);

        // A checked-in guest takes the status along: new room Occupied, the room they left Cleaning (a reservation changes nothing)
        await followGuest({ bookingId, fromRoomId: currentRoomId, toRoomId: newRoomId, userId, via: 'Late check-out with a new room · Calendar' });
      }

      // Update LATE_CHECKOUT = 1 and adjust CHECK_OUT_DATE to 23:00:00
      const updateBookingQuery = `
        UPDATE booking
        SET LATE_CHECKOUT = 1, CHECK_OUT_DATE = CONCAT(DATE(CHECK_OUT_DATE), ' 23:00:00')
        WHERE IDNo = ? AND ACTIVE = 1
      `;
      await queryDatabasePromise(updateBookingQuery, [bookingId]);

      // If Late Check-Out Fee applies, add to booking service
      const insertBookingServiceQuery = `
        INSERT INTO booking_service (BOOKING_ID, SERVICE_ID, QTY, TOTAL_COST, STATUS, ENCODED_BY, ENCODED_DT) 
        VALUES (?, 72, 1, ?, ?, ?, NOW())
      `;

      const status = fee > 0 ? 'unpaid' : 'paid';

      await queryDatabasePromise(insertBookingServiceQuery, [bookingId, fee, status, 1]);

      return { 
        success: true,
        lateCheckoutFee: fee,
        isFree: fee === 0
      };

    } catch (error) {
      throw error;
    }
  }

  // Get late check-out services
  static async getLateCheckoutServices(bookingId) {
    try {
      const query = `
        SELECT 
          bs.IDNo,
          bs.BOOKING_ID,
          bs.SERVICE_ID,
          bs.QTY,
          bs.TOTAL_COST,
          bs.STATUS AS PAYMENT_STATUS,
          s.SERVICE_NAME
        FROM booking_service bs
        JOIN services s ON bs.SERVICE_ID = s.IDNo
        WHERE bs.BOOKING_ID = ? 
        AND s.SERVICE_NAME LIKE '%LATE CHECK%'
        AND bs.ACTIVE = 1
        ORDER BY bs.ENCODED_DT DESC
      `;
      
      const lateCheckoutServices = await queryDatabasePromise(query, [bookingId]);
      return lateCheckoutServices;
    } catch (error) {
      throw error;
    }
  }

  // Remove late check-out service
  static async removeLateCheckoutService(serviceId, bookingId) {
    try {
      // Start transaction
      await queryDatabasePromise('START TRANSACTION');

      // Delete the late check-out service
      const deleteServiceQuery = `
        UPDATE booking_service 
        SET ACTIVE = 0 
        WHERE IDNo = ? AND BOOKING_ID = ?
      `;
      await queryDatabasePromise(deleteServiceQuery, [serviceId, bookingId]);

      // Update booking to remove late check-out flag
      const updateBookingQuery = `
        UPDATE booking 
        SET LATE_CHECKOUT = 0, 
            CHECK_OUT_DATE = CONCAT(DATE(CHECK_OUT_DATE), ' 12:00:00')
        WHERE IDNo = ?
      `;
      await queryDatabasePromise(updateBookingQuery, [bookingId]);

      // Commit transaction
      await queryDatabasePromise('COMMIT');

      return { 
        success: true, 
        message: 'Late check-out service removed successfully' 
      };

    } catch (error) {
      // Rollback transaction on error
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

  // Reopen cancelled reservation
  static async reopenReservation(bookingId, newStatus, checkInStatus) {
    try {
      // Start transaction
      await queryDatabasePromise('START TRANSACTION');

      // Update booking status from cancelled to pending and set check-in status
      const updateBookingQuery = `
        UPDATE booking 
        SET BOOKING_STATUS = ?, 
            CHECK_IN_STATUS = ?,
            EDITED_DT = NOW()
        WHERE IDNo = ? AND ACTIVE = 1
      `;
      
      const result = await queryDatabasePromise(updateBookingQuery, [newStatus, checkInStatus, bookingId]);

      if (result.affectedRows === 0) {
        await queryDatabasePromise('ROLLBACK');
        return {
          success: false,
          message: 'Booking not found or already updated'
        };
      }

      // Commit transaction
      await queryDatabasePromise('COMMIT');

      // undo everything the cancellation wrote: the flag, its refund and fee, and the lines it marked cancelled
      await restoreCancelledBooking(bookingId);

      return { 
        success: true, 
        message: 'Reservation reopened successfully' 
      };

    } catch (error) {
      // Rollback transaction on error
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

    // Remove cancelled reservation
  static async removeReservation(bookingId) {
    try {
      // Start transaction
      await queryDatabasePromise('START TRANSACTION');

      // Set ACTIVE = 0 to soft delete the booking
      const removeBookingQuery = `
        UPDATE booking 
        SET ACTIVE = 0,
            EDITED_DT = NOW()
        WHERE IDNo = ? AND ACTIVE = 1
      `;
      
      const result = await queryDatabasePromise(removeBookingQuery, [bookingId]);
      
      if (result.affectedRows === 0) {
        await queryDatabasePromise('ROLLBACK');
        return { 
          success: false, 
          message: 'Booking not found or already removed' 
        };
      }

      // Commit transaction
      await queryDatabasePromise('COMMIT');

      return { 
        success: true, 
        message: 'Reservation removed successfully' 
      };

    } catch (error) {
      // Rollback transaction on error
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

  // Check-in reservation
  static async checkInReservation(bookingId) {
    try {
      // Start transaction
      await queryDatabasePromise('START TRANSACTION');

      // First, get the room ID for this booking
      const getRoomQuery = `
        SELECT ROOM_ID 
        FROM booking 
        WHERE IDNo = ? AND ACTIVE = 1
      `;
      
      const roomResult = await queryDatabasePromise(getRoomQuery, [bookingId]);
      
      if (roomResult.length === 0) {
        await queryDatabasePromise('ROLLBACK');
        return { 
          success: false, 
          message: 'Booking not found' 
        };
      }

      const roomId = roomResult[0].ROOM_ID;

      // another guest of this room is overdue (checked in past the check-out day): this booking cannot be checked in until they are out
      const blockedBy = await checkInBlockedBy(bookingId);
      if (blockedBy) {
        await queryDatabasePromise('ROLLBACK');
        return { success: false, message: blockedBy };
      }

      // Update booking status to check-In and set IS_OCCUPIED = 1
      const updateBookingQuery = `
        UPDATE booking
        SET BOOKING_STATUS = 'check-In',
            IS_OCCUPIED = 1,
            ACTUAL_CHECK_IN_DT = COALESCE(
              ACTUAL_CHECK_IN_DT,
              CASE
                WHEN CHECK_IN_STATUS = 0 AND HOUR(NOW()) BETWEEN 0 AND 5
                  THEN DATE_SUB(NOW(), INTERVAL 1 DAY)
                ELSE NOW()
              END
            ),
            EDITED_DT = NOW()
        WHERE IDNo = ? AND ACTIVE = 1
      `;
      
      const bookingResult = await queryDatabasePromise(updateBookingQuery, [bookingId]);
      
      if (bookingResult.affectedRows === 0) {
        await queryDatabasePromise('ROLLBACK');
        return { 
          success: false, 
          message: 'Booking not found or already updated' 
        };
      }

      // Update room status to occupied (status = 2) - SAME LOGIC AS DASHBOARD
      const updateRoomQuery = `
        UPDATE room 
        SET ROOM_STATUS = 2 
        WHERE IDNo = ? AND ACTIVE = 1
      `;
      
      await queryDatabasePromise(updateRoomQuery, [roomId]);

      // Commit transaction
      await queryDatabasePromise('COMMIT');

      return { 
        success: true, 
        message: 'Guest checked in successfully and room marked as occupied',
        roomId: roomId,
        isOccupied: 1,
        roomStatus: 2
      };

    } catch (error) {
      // Rollback transaction on error
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

  // Remaining rooms per bed type (Single = ROOM_BED 1, Double = ROOM_BED 2) for every
  // day in the visible calendar range, so the front desk can see both counts at once
  // instead of checking each date one at a time.
  static async getRoomBedAvailabilityForCalendar(start, end, propertyId) {
    try {
      // The groups of rooms counted: King Bedroom ("single"), Queen Bedroom ("double"), and every other category of the property (the VIP
      // ones of Clark Central) on their own. A property without a King / Queen category keeps counting by the bed number.
      const RoomRatesForTypes = require('./roomRatesModel');
      const { extraCategories } = require('../helpers/roomCategory');
      const { kingTypeId, queenTypeId } = await RoomRatesForTypes.getBedRoomTypeIds(propertyId);
      const byCategory = kingTypeId != null && queenTypeId != null;
      const extras = byCategory ? await extraCategories(propertyId, kingTypeId, queenTypeId) : [];
      const groupOf = (typeId, bed) => {
        if (!byCategory) return String(bed);
        if (String(typeId) === String(kingTypeId)) return 'single';
        if (String(typeId) === String(queenTypeId)) return 'double';
        return 'x' + typeId;
      };
      const totalsRows = await queryDatabasePromise(
        `SELECT ROOM_TYPE_ID, ROOM_BED, COUNT(*) AS total
         FROM room
         WHERE ACTIVE = 1 AND ROOM_STATUS NOT IN (3, 5) AND ${notOverdueSql('room')} AND PROPERTY_ID = ?
         GROUP BY ROOM_TYPE_ID, ROOM_BED`,
        [propertyId]
      );
      const totals = {};
      totalsRows.forEach((row) => {
        const g = groupOf(row.ROOM_TYPE_ID, row.ROOM_BED);
        totals[g] = (totals[g] || 0) + row.total;
      });

      const bookingRows = await queryDatabasePromise(
        `SELECT b.ROOM_ID, r.ROOM_BED, r.ROOM_TYPE_ID,
                DATE(b.CHECK_IN_DATE) AS checkIn,
                DATE(b.CHECK_OUT_DATE) AS checkOut
         FROM booking b
         JOIN room r ON b.ROOM_ID = r.IDNo AND r.ACTIVE = 1
         WHERE b.ACTIVE = 1
           AND b.PROPERTY_ID = ?
           AND b.BOOKING_STATUS != 'cancelled'
           AND b.CHECK_IN_DATE < ?
           AND b.CHECK_OUT_DATE > ?`,
        [propertyId, end, start]
      );

      // occupiedByDate[dateKey][bedType] = Set of room IDs occupied that day
      const occupiedByDate = {};
      const rangeStart = new Date(start);
      const rangeEnd = new Date(end);

      bookingRows.forEach((row) => {
        const dayStart = new Date(Math.max(new Date(row.checkIn), rangeStart));
        // A room checking out on a given day is available again that same day
        const dayEnd = new Date(Math.min(new Date(row.checkOut), rangeEnd));

        for (let d = new Date(dayStart); d < dayEnd; d.setDate(d.getDate() + 1)) {
          const dateKey = d.toISOString().split('T')[0];
          if (!occupiedByDate[dateKey]) occupiedByDate[dateKey] = {};
          const g = groupOf(row.ROOM_TYPE_ID, row.ROOM_BED);
          if (!occupiedByDate[dateKey][g]) occupiedByDate[dateKey][g] = new Set();
          occupiedByDate[dateKey][g].add(row.ROOM_ID);
        }
      });

      const availability = {};
      for (let d = new Date(rangeStart); d < rangeEnd; d.setDate(d.getDate() + 1)) {
        const dateKey = d.toISOString().split('T')[0];
        const occupiedForDate = occupiedByDate[dateKey] || {};
        const left = (g) => Math.max((totals[g] || 0) - (occupiedForDate[g]?.size || 0), 0);
        availability[dateKey] = byCategory
          ? { single: left('single'), double: left('double'), extra: extras.map((x) => ({ id: x.id, name: x.name, short: x.short, count: left('x' + x.id) })) }
          : { single: left('1'), double: left('2'), extra: [] };
      }

      return availability;
    } catch (error) {
      console.error('❌ Model error in getRoomBedAvailabilityForCalendar:', error);
      throw error;
    }
  }

  // Get Unassigned Rooms for FullCalendar
  static async getUnassignedRoomsForCalendar(start, end, propertyId) {
    try {
      console.log('🔍 Model: getUnassignedRoomsForCalendar called with:', { start, end });

      const query = `
        SELECT
          DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d') AS checkInDateKey,
          b.CHECK_IN_DATE AS checkInDate,
          b.CHECK_OUT_DATE AS checkOutDate,
          COALESCE(r.ROOM_NUMBER, 'Unassigned') AS roomNumber,
          c.NAME AS customerName,
          b.IS_DIRECT_RESERVATION AS isDirectReservation,
          b.EDITED_DT AS editedDt,
          b.ENCODED_DT AS encodedDt
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo AND r.ACTIVE = 1
        WHERE b.ACTIVE = 1
          AND b.PROPERTY_ID = ?
          AND b.BED_COUNT IN (1, 2)
          AND (
            -- Currently unassigned direct reservations
            b.IS_DIRECT_RESERVATION = 1
            OR
            -- Previously unassigned but now assigned (was edited/assigned later)
            (b.IS_DIRECT_RESERVATION = 0 AND b.EDITED_DT IS NOT NULL AND b.EDITED_DT > b.ENCODED_DT)
          )
          AND (b.CHECK_IN_DATE <= ? AND b.CHECK_OUT_DATE >= ?)
      `;

      // console.log('🔍 Executing query with parameters:', [end, start]);
      const results = await queryDatabasePromise(query, [propertyId, end, start]);
      // console.log('🔍 Query results:', results);

      // Create a map of dates with counts and unassigned info
      const dateCounts = {};
      const dateUnassigned = {};
      
      results.forEach((booking) => {
        const formattedDate = booking.checkInDateKey;
        const isUnassigned = booking.roomNumber === 'Unassigned' || booking.isDirectReservation === 1;

        // Only show event on check-in date for monitoring purposes
        dateCounts[formattedDate] = (dateCounts[formattedDate] || 0) + 1;
        
        // Track if any reservation on this date is unassigned (currently or was previously)
        if (isUnassigned) {
          dateUnassigned[formattedDate] = true;
        }
      });

     
      // Convert dateCounts into event format
      const events = Object.keys(dateCounts).map((date) => ({
        id: date,
        start: date,
        title: `${dateCounts[date]} Unassigned Rooms`,
        allDay: true,
        extendedProps: {
          count: dateCounts[date],
          type: 'direct',
          hasUnassigned: dateUnassigned[date] || false
        }
      }));

    
      return events;
    } catch (error) {
      console.error('❌ Model error:', error);
      throw error;
    }
  }

  // Get detailed Unassigned Rooms for a specific date
  static async getDetailedUnassignedRooms(date, propertyId) {
    try {
      const query = `
        SELECT
          b.IDNo AS id,
          b.IDNo AS bookingId,
          b.ROOM_ID AS room_id,
          COALESCE(r.ROOM_NUMBER, 'Unassigned') AS room_number,
          IFNULL(c.NAME, 'Guest') AS customer_name,
          DATE_FORMAT(b.CHECK_IN_DATE, '%Y-%m-%d %H:%i:%s') AS checkin_date,
          DATE_FORMAT(b.CHECK_OUT_DATE, '%Y-%m-%d %H:%i:%s') AS checkout_date,
          b.CONFIRMATION_NUMBER AS confirmation_number,
          b.GUESTS_COUNT AS guests_count,
          DATE_FORMAT(b.ENCODED_DT, '%Y-%m-%d %H:%i:%s') AS booking_time,
          b.BOOKING_STATUS AS booking_status,
          COALESCE(billing.PAYMENT_STATUS, 'Unknown') AS payment_status,
          b.BED_COUNT AS bedCount,
          b.IS_DIRECT_RESERVATION AS isDirectReservation
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo AND r.ACTIVE = 1
        LEFT JOIN billing ON b.IDNo = billing.BOOKING_ID AND billing.ACTIVE = 1
        WHERE b.ACTIVE = 1
          AND b.PROPERTY_ID = ?
          AND b.BED_COUNT IN (1, 2)
          AND (
            -- Currently unassigned direct reservations
            b.IS_DIRECT_RESERVATION = 1
            OR
            -- Previously unassigned but now assigned (was edited/assigned later)
            (b.IS_DIRECT_RESERVATION = 0 AND b.EDITED_DT IS NOT NULL AND b.EDITED_DT > b.ENCODED_DT)
          )
          AND DATE(b.CHECK_IN_DATE) = ?
        ORDER BY b.ENCODED_DT DESC
      `;

      const results = await queryDatabasePromise(query, [propertyId, date]);

      const bookings = results.map((result) => ({
        id: result.id,
        bookingId: result.bookingId,
        roomId: result.room_id,
        roomNumber: result.room_number,
        customerName: result.customer_name,
        checkInDate: result.checkin_date,
        checkOutDate: result.checkout_date,
        confirmationNumber: result.confirmation_number,
        guestsCount: result.guests_count,
        bookingTime: result.booking_time,
        bookingStatus: result.booking_status,
        paymentStatus: result.payment_status,
        bedCount: result.bedCount,
      }));

      return { success: true, bookings };
    } catch (error) {
      throw error;
    }
  }

  // A Maintenance (Out of order) block whose check-out has passed finishes by itself, the same as "Complete Maintenance":
  // it leaves the calendar, and its room is no longer Out of order unless another maintenance of that room is still on
  // (a guest checked in keeps the room Occupied). Returns how many were finished.
  static async finishPastMaintenance(propertyId) {
    const rows = await queryDatabasePromise(`
      SELECT IDNo, ROOM_ID FROM booking
      WHERE ACTIVE = 1 AND PROPERTY_ID = ? AND BOOKING_STATUS = 'maintenance' AND CHECK_OUT_DATE < NOW()
    `, [propertyId]);
    if (!rows.length) return 0;
    const ids = rows.map((r) => r.IDNo);
    const roomIds = [...new Set(rows.map((r) => r.ROOM_ID).filter(Boolean))];
    await queryDatabasePromise('UPDATE booking SET ACTIVE = 0, EDITED_BY = 0, EDITED_DT = NOW() WHERE IDNo IN (?)', [ids]);
    await queryDatabasePromise(`
      UPDATE remarks SET ACTIVE = 0
      WHERE BOOKING_ID IN (?) AND CATEGORY IN ('Maintenance', 'MaintenanceRestore') AND ACTIVE = 1
    `, [ids]);
    if (roomIds.length) {
      await queryDatabasePromise(`
        UPDATE room r SET r.ROOM_STATUS = 1, r.ROOM_MAINTENANCE_STATUS = NULL
        WHERE r.IDNo IN (?) AND r.ROOM_STATUS = 3
          AND NOT EXISTS (SELECT 1 FROM booking b WHERE b.ROOM_ID = r.IDNo AND b.ACTIVE = 1 AND b.BOOKING_STATUS = 'maintenance')
      `, [roomIds]);
      for (const roomId of roomIds) await CalendarModel.syncRoomOccupancy(roomId);
    }
    return ids.length;
  }

  // The status of one room from its bookings: someone checked in -> 2 (Occupied); else 3 (Out of order), 4 (Cleaning) and 5 (Tenant) stay; else 1 (Available).
  static async syncRoomOccupancy(roomId) {
    await queryDatabasePromise(`
      UPDATE room r
      SET r.ROOM_STATUS = CASE
        WHEN EXISTS (SELECT 1 FROM booking b WHERE b.ROOM_ID = r.IDNo AND b.ACTIVE = 1 AND COALESCE(b.IS_CANCELLED, 0) = 0 AND b.BOOKING_STATUS = 'check-In') THEN 2
        WHEN r.ROOM_STATUS IN (3, 4, 5) THEN r.ROOM_STATUS
        ELSE 1
      END
      WHERE r.IDNo = ? AND r.ACTIVE = 1
    `, [roomId]);
  }

  // NEW: Backend overlap detection - replaces frontend logic
  static async checkBookingOverlaps(roomId, checkIn, checkOut, excludeBookingId = null) {
    try {
      const whereClause = excludeBookingId ? 'AND b.IDNo != ?' : '';
      // Overlap logic: existing booking overlaps if it starts before new booking ends AND ends after new booking starts
      // So: b.CHECK_IN_DATE < checkOut AND b.CHECK_OUT_DATE > checkIn
      const params = excludeBookingId ? [roomId, checkOut, checkIn, excludeBookingId] : [roomId, checkOut, checkIn];
      
      const overlaps = await queryDatabasePromise(`
        SELECT 
          b.IDNo,
          c.NAME AS CUSTOMER_NAME,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          b.BOOKING_STATUS
        FROM booking b
        INNER JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        WHERE b.ROOM_ID = ?
          AND b.ACTIVE = 1
          AND (
            (b.CHECK_IN_DATE < ? AND b.CHECK_OUT_DATE > ?)
          )
          ${whereClause}
      `, params);
      
      return overlaps;
    } catch (error) {
      console.error('❌ Error in checkBookingOverlaps:', error.message);
      throw error;
    }
  }

  // NEW: Backend validation for booking rules - replaces frontend logic
  static async validateBookingRules(roomId, checkIn, checkOut, bookingId = null) {
    try {
      const conflicts = await queryDatabasePromise(`
        SELECT 
          'late_checkout_conflict' as conflict_type,
          b.IDNo,
          c.NAME as customer_name
        FROM booking b
        INNER JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        WHERE b.ROOM_ID = ?
          AND b.ACTIVE = 1
          AND b.CHECK_IN_DATE = DATE(?)
          AND COALESCE(b.CHECK_IN_STATUS, 1) = 1
          AND COALESCE(b.LATE_CHECKOUT, 0) = 1
          ${bookingId ? 'AND b.IDNo != ?' : ''}
        
        UNION ALL
        
        SELECT 
          'regular_checkin_conflict' as conflict_type,
          b.IDNo,
          c.NAME as customer_name
        FROM booking b
        INNER JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        WHERE b.ROOM_ID = ?
          AND b.ACTIVE = 1
          AND b.CHECK_OUT_DATE = DATE(?)
          AND COALESCE(b.LATE_CHECKOUT, 0) = 1
          AND COALESCE(b.CHECK_IN_STATUS, 1) = 1
          ${bookingId ? 'AND b.IDNo != ?' : ''}
      `, bookingId ? [roomId, checkOut, bookingId, roomId, checkIn, bookingId] : [roomId, checkOut, roomId, checkIn]);
      
      return conflicts;
    } catch (error) {
      console.error('❌ Error in validateBookingRules:', error.message);
      throw error;
    }
  }
}

module.exports = CalendarModel; 