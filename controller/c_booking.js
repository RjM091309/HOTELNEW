const BookingModel = require('../models/bookingModel');
const { applyGuestCreditToServices } = require('../helpers/applyGuestCredit');
const GroupRoomPayment = require('../models/groupRoomPaymentModel');
const { queryDatabasePromise: queryDb } = require('../config/database');
const { loadPropertyLogoDataUri, loadPropertyInfo } = require('../helpers/propertyBranding');
const moment = require('moment');

class BookingController {
  // Render the main booking page
  static async renderBookingPage(req, res) {
    try {
      // Get user from JWT token (set by middleware)
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/booking', {
        title: 'Bookings',
        subTitle: 'Bookings',
        activePage: 'booking',
        user: user
      });
    } catch (error) {
      console.error('Error rendering booking page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  // Render the check-in notifier page
  static async renderCheckInNotifierPage(req, res) {
    try {
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/check_in_notifier', {
        title: 'Check-in Notifier',
        subTitle: 'Check-in Notifier',
        activePage: 'check-in-notifier',
        user
      });
    } catch (error) {
      console.error('Error rendering check-in notifier page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  static async getCheckInNotifierData(req, res) {
    try {
      const filter = req.query.filter || 'all';
      const rows = await BookingModel.getUpcomingCheckIns(filter);
      res.json({ success: true, data: rows });
    } catch (error) {
      console.error('Error fetching check-in notifier data:', error);
      res.status(500).json({ success: false, message: 'Failed to load upcoming check-ins' });
    }
  }

  static async notifyCheckInSelections(req, res) {
    try {
      const { bookingIds, filter } = req.body || {};
      const ids = (Array.isArray(bookingIds) ? bookingIds : [])
        .map((id) => parseInt(id, 10))
        .filter((id) => Number.isInteger(id) && id > 0);

      if (!ids.length) {
        return res.status(400).json({
          success: false,
          message: 'Select at least one booking to notify.'
        });
      }

      const encodedBy = req.user?.userId || null;
      const result = await BookingModel.logCheckInNotifications(ids, filter || 'all', encodedBy);

      res.json({
        success: true,
        message: `Notification logged for ${result.logged} booking(s).`,
        logged: result.logged,
        total: result.total
      });
    } catch (error) {
      console.error('Error logging check-in notifications:', error);
      res.status(500).json({ success: false, message: 'Failed to log notifications' });
    }
  }

  // Render the Breakfast list page
  static async renderBreakfastListPage(req, res) {
    try {
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/breakfast_list', {
        title: 'Breakfast List',
        subTitle: 'Breakfast List',
        activePage: 'breakfast-list',
        user
      });
    } catch (error) {
      console.error('Error rendering breakfast list page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  static async renderQuotationPage(req, res) {
    try {
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      // Pool Villa quotes by season x category x guest count (pool_villa_rates),
      // not by room type - hand the rate card to the page as a staff reference.
      const isPoolVilla = !!res.locals.isGuestPricing;
      const poolVillaRates = isPoolVilla ? await require('../models/poolVillaRatesModel').getAll() : null;

      // Opened from a booking's print menu: pre-fill the quotation with that booking's guest, room, dates and rate
      let prefill = null;
      const qBookingId = parseInt(req.query.bookingId, 10);
      if (qBookingId) {
        try {
          const d = await BookingModel.getBookingDetails(qBookingId, req.propertyId);
          if (d) {
            const fmt = (v) => new Date(v).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }).toUpperCase();
            const inDate = new Date(d.CHECK_IN_DATE);
            const nights = Math.max(1, Number(d.ORIGINAL_DAYS) || Math.round((new Date(d.CHECK_OUT_DATE).setHours(0, 0, 0, 0) - new Date(inDate).setHours(0, 0, 0, 0)) / 86400000));
            const outDate = new Date(inDate.getTime() + nights * 86400000);
            const rate = Number(d.ROOM_RATE) || 0;
            // the booking's extra services (and extended stay), one quotation row each
            let extras = [];
            try {
              const svc = await BookingModel.getBookingServices(qBookingId);
              extras = (svc || []).map((s) => {
                const qty = Number(s.QTY) || 1;
                const isExt = Number(s.SERVICE_ID) === -999;
                const amount = isExt ? (Number(s.TOTAL_COST) || 0) * qty : (Number(s.TOTAL_COST) || 0);
                return { name: String(s.SERVICE_NAME || 'Service').toUpperCase(), qty, unit: qty ? amount / qty : amount, amount };
              }).filter((s) => s.amount > 0);
            } catch (e) { console.error('Quotation services failed:', e.message); }
            prefill = {
              extras,
              guest: d.CustomerName || '',
              dateText: fmt(inDate) + '<br>TO<br>' + fmt(outDate),
              roomType: String(d.ROOM_TYPE || '').toUpperCase(),
              nights,
              rate,
              total: rate * nights
            };
          }
        } catch (e) { console.error('Quotation prefill failed:', e.message); }
      }

      res.render('booking/quotation', {
        prefill,
        title: 'Quotation',
        subTitle: 'Quotation',
        activePage: 'quotation',
        user,
        isPoolVilla,
        poolVillaRates
      });
    } catch (error) {
      console.error('Error rendering quotation page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  static async getBreakfastListData(req, res) {
    try {
      // 'today'   -> breakfast served this morning (guests who slept last night)
      // 'tomorrow'-> breakfast served tomorrow morning (guests staying tonight); default
      const serving = req.query.serving === 'today' ? 'today' : 'tomorrow';
      const base = new Date();
      if (serving === 'tomorrow') base.setDate(base.getDate() + 1);
      const servingDate =
        base.getFullYear() + '-' +
        String(base.getMonth() + 1).padStart(2, '0') + '-' +
        String(base.getDate()).padStart(2, '0');

      const rows = await BookingModel.getBreakfastList(servingDate, req.propertyId);

      const totals = rows.reduce((acc, r) => {
        acc.total += Number(r.BREAKFAST_COUNT) || 0;
        acc.guests += 1;
        return acc;
      }, { total: 0, guests: 0 });

      res.json({ success: true, serving, servingDate, data: rows, totals });
    } catch (error) {
      console.error('Error fetching breakfast list:', error);
      res.status(500).json({ success: false, message: 'Failed to load breakfast list' });
    }
  }

  // Render the cancelled bookings list page
  static async renderCancelledBookingPage(req, res) {
    try {
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/cancelled_booking', {
        title: 'Cancelled Bookings',
        subTitle: 'Cancelled Bookings',
        activePage: 'cancelled-booking',
        user
      });
    } catch (error) {
      console.error('Error rendering cancelled booking page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  // JSON: all cancelled bookings with general details
  static async getCancelledBookingData(req, res) {
    try {
      const rows = await BookingModel.getCancelledBookings();

      const totals = rows.reduce((acc, r) => {
        acc.count += 1;
        acc.refund += Number(r.REFUND_AMOUNT) || 0;
        acc.fee += Number(r.CANCELLATION_FEE) || 0;
        return acc;
      }, { count: 0, refund: 0, fee: 0 });

      res.json({ success: true, data: rows, totals });
    } catch (error) {
      console.error('Error fetching cancelled bookings:', error);
      res.status(500).json({ success: false, message: 'Failed to load cancelled bookings' });
    }
  }

  // Render the group booking page
  static async renderGroupBookingPage(req, res) {
    try {
      // Get user from JWT token (set by middleware)
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/group_booking', {
        title: 'Group Bookings',
        subTitle: 'Group Bookings',
        activePage: 'booking',
        user: user
      });
    } catch (error) {
      console.error('Error rendering group booking page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  // Render the agency booking page
  static async renderAgencyBookingPage(req, res) {
    try {
      // Get user from JWT token (set by middleware)
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/agency_booking', {
        title: 'Agency Bookings',
        subTitle: 'Agency Bookings',
        activePage: 'booking',
        user: user
      });
    } catch (error) {
      console.error('Error rendering agency booking page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  // Render the all booking page
  static async renderAllBookingPage(req, res) {
    try {
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/all_booking', {
        title: 'All Bookings',
        subTitle: 'All Bookings',
        activePage: 'booking',
        user: user
      });
    } catch (error) {
      console.error('Error rendering all booking page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  // Render the unpaid booking page
  static async renderUnpaidBookingPage(req, res) {
    try {
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/unpaid_booking', {
        title: 'Unpaid Bookings',
        subTitle: 'Unpaid Bookings',
        activePage: 'booking',
        user: user
      });
    } catch (error) {
      console.error('Error rendering unpaid booking page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  // Render the long-term stay booking page
  static async renderLongTermBookingPage(req, res) {
    try {
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
        PERMISSIONS: req.user.PERMISSIONS
      } : null;

      res.render('booking/long_term_booking', {
        title: 'Long-Term Stay Bookings',
        subTitle: 'Long-Term Stay Bookings',
        activePage: 'booking',
        user: user
      });
    } catch (error) {
      console.error('Error rendering long-term booking page:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        subTitle: '500 Error'
      });
    }
  }

  // Get booking data for DataTables
  static async getBookingDataEnhanced(req, res) {
    try {
      const hasPaging = typeof req.query.start !== 'undefined' && typeof req.query.length !== 'undefined';
      const start = hasPaging ? parseInt(req.query.start, 10) : null;   // pagination start
      const length = hasPaging ? parseInt(req.query.length, 10) : null; // pagination length
      const draw = req.query.draw || 1;

      // sorting setup (unchanged)
      const orderColumnIndex = parseInt(req.query.order?.[0]?.column, 10);
      const orderDirection = req.query.order?.[0]?.dir || 'asc';
      const columns = [
        'c.NAME',
        'r.ROOM_NUMBER',
        'b.CONFIRMATION_NUMBER',
        'b.CHECK_IN_DATE',
        'b.CHECK_OUT_DATE',
        'TOTAL_COST',
        'BALANCE',
        'b.BOOKING_CHANNEL',
        'b.BOOKING_STATUS'
      ];
      const orderByColumn = columns[orderColumnIndex] || 'b.ENCODED_DT';

      // date-filter logic (enhanced with custom date range)
      const filter = req.query.filter || 'all';
      const scope = (req.query.scope || '').toLowerCase(); // 'single' | 'all' | 'agency'
      const dateFrom = req.query.dateFrom;
      const dateTo = req.query.dateTo;
      let dateCondition = '';
      let channelCondition = '';
      let groupCondition = '';
      
      // Check if custom date range is provided. Only real yyyy-mm-dd values are put in the query (they used to go in as sent).
      const isDateKey = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(String(v)));
      if (filter === 'custom' && isDateKey(dateFrom) && isDateKey(dateTo)) {
        dateCondition = `AND DATE(b.ENCODED_DT) >= '${dateFrom}' AND DATE(b.ENCODED_DT) <= '${dateTo}'`;
      } else {
        switch (filter.toLowerCase()) {
          case 'today':
            dateCondition = `AND DATE(b.ENCODED_DT) = CURRENT_DATE()`;
            break;
          case 'lastmonth':
            dateCondition = `
              AND b.ENCODED_DT >= DATE_FORMAT(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH), '%Y-%m-01')
              AND b.ENCODED_DT < DATE_FORMAT(CURRENT_DATE(), '%Y-%m-01')
            `;
            break;
          case 'last3days':
            // up to the end of today (ENCODED_DT is a date and time: "<= CURRENT_DATE()" stopped at today 00:00)
            dateCondition = `
              AND b.ENCODED_DT >= DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY)
              AND b.ENCODED_DT < CURRENT_DATE() + INTERVAL 1 DAY
            `;
            break;
          case 'thisweek':
            dateCondition = `AND YEARWEEK(b.ENCODED_DT, 1) = YEARWEEK(CURRENT_DATE(), 1)`;
            break;
          case 'thismonth':
            dateCondition = `
              AND MONTH(b.ENCODED_DT) = MONTH(CURRENT_DATE())
              AND YEAR(b.ENCODED_DT)  = YEAR(CURRENT_DATE())
            `;
            break;
          case 'agency':
            channelCondition = `AND b.BOOKING_CHANNEL = 'agency'`;
            break;
          case 'agency_today':
            dateCondition = `AND DATE(b.ENCODED_DT) = CURRENT_DATE()`;
            channelCondition = `AND b.BOOKING_CHANNEL = 'agency'`;
            break;
          case 'agency_last3days':
            dateCondition = `
              AND b.ENCODED_DT >= DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY)
              AND b.ENCODED_DT < CURRENT_DATE() + INTERVAL 1 DAY
            `;
            channelCondition = `AND b.BOOKING_CHANNEL = 'agency'`;
            break;
          case 'agency_thisweek':
            dateCondition = `AND YEARWEEK(b.ENCODED_DT, 1) = YEARWEEK(CURRENT_DATE(), 1)`;
            channelCondition = `AND b.BOOKING_CHANNEL = 'agency'`;
            break;
          case 'agency_thismonth':
            dateCondition = `
              AND MONTH(b.ENCODED_DT) = MONTH(CURRENT_DATE())
              AND YEAR(b.ENCODED_DT)  = YEAR(CURRENT_DATE())
            `;
            channelCondition = `AND b.BOOKING_CHANNEL = 'agency'`;
            break;
          case 'agency_all':
            channelCondition = `AND b.BOOKING_CHANNEL = 'agency'`;
            break;
          default:
            dateCondition = '';
        }
      }

      // Check if there's a highlight parameter (specific booking ID to show)
      const highlightBookingId = req.query.highlight;
      // Flag to indicate if we should use individual calculation for group bookings
      const useIndividualCalculation = scope === 'single' && highlightBookingId && highlightBookingId !== '0' && highlightBookingId !== '';
      
      // Apply grouping scope rules
      if (scope === 'single') {
        // Single tab: only standalone bookings
        // BUT: if highlightBookingId is provided, allow that specific booking even if it's part of a group
        if (highlightBookingId && highlightBookingId !== '0' && highlightBookingId !== '') {
          // Validate and sanitize the booking ID (must be a positive integer)
          const bookingIdInt = parseInt(highlightBookingId, 10);
          if (!isNaN(bookingIdInt) && bookingIdInt > 0) {
            groupCondition = `AND (b.GROUP_BOOKING_ID IS NULL OR b.IDNo = ${bookingIdInt})`;
          } else {
            groupCondition = `AND b.GROUP_BOOKING_ID IS NULL`;
          }
        } else {
          groupCondition = `AND b.GROUP_BOOKING_ID IS NULL`;
        }
      } else if (scope === 'all') {
        // All tab: show ALL individual bookings (both non-group and all bookings in groups)
        // No group filtering - show all individual bookings
        groupCondition = '';
      } else if (scope === 'agency') {
        // Agency tab: only agency bookings (including group agency bookings)
        // Show ALL individual bookings (both non-group and all bookings in groups)
        channelCondition = `AND b.BOOKING_CHANNEL = 'agency'`;
        
        // If highlight parameter is provided, filter to show only that specific booking
        if (highlightBookingId && highlightBookingId !== '0' && highlightBookingId !== '') {
          const bookingIdInt = parseInt(highlightBookingId, 10);
          if (!isNaN(bookingIdInt) && bookingIdInt > 0) {
            // Show only this specific booking (even if it's part of a group)
            groupCondition = `AND b.IDNo = ${bookingIdInt}`;
          } else {
            // Default: show all bookings (no group filtering - show all individual bookings)
            groupCondition = '';
          }
        } else {
          // Default: show all bookings (no group filtering - show all individual bookings)
          // This means all agency bookings will show, including all individual bookings in groups
          groupCondition = '';
        }
      } else {
        groupCondition = '';
      }

      // If we are on Single scope and no explicit channel filter is applied, exclude agency rows
      if (scope === 'single' && !channelCondition) {
        channelCondition = `AND b.BOOKING_CHANNEL != 'agency'`;
      }

      // Server-side search (used by agency booking DataTable)
      const search = req.query.search || {};
      const searchValue = (typeof search === 'object' ? search.value : '') || '';
      let searchCondition = '';
      let searchParams = [];
      if (searchValue.trim()) {
        const pattern = `%${searchValue.trim()}%`;
        searchCondition = `AND (
          c.NAME LIKE ?
          OR COALESCE(a.NAME, '') LIKE ?
          OR COALESCE(r.ROOM_NUMBER, '') LIKE ?
          OR COALESCE(b.CONFIRMATION_NUMBER, '') LIKE ?
          OR b.BOOKING_CHANNEL LIKE ?
          OR b.BOOKING_STATUS LIKE ?
          OR COALESCE(b.AGENCY_PAYER, '') LIKE ?
          OR COALESCE(u.FULLNAME, '') LIKE ?
          OR COALESCE(u2.FULLNAME, '') LIKE ?
        )`;
        searchParams = [pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern];
      }

      // Get booking data from model with enhanced structure
      const result = await BookingModel.getBookingDataEnhanced({
        start,
        length,
        orderByColumn,
        orderDirection,
        dateCondition,
        channelCondition,
        groupCondition,
        searchCondition,
        searchParams,
        useIndividualCalculation, // Pass flag to use individual calculation for group bookings in single view
        propertyId: req.propertyId
      });


      res.json({
        draw,
        recordsTotal: result.totalRecords,
        recordsFiltered: result.filteredRecords,
        data: result.rows,
        isAdmin: Number(req.user?.PERMISSIONS) === 1
      });

    } catch (error) {
      console.error('Error fetching booking data:', error);
      res.status(500).json({ error: error.message });
    }
  }

  // Get booking details by ID
  static async getBookingDetails(req, res) {
    try {
      const bookingID = req.params.bookingID;

      const bookingDetails = await BookingModel.getBookingDetails(bookingID, req.propertyId);

      if (!bookingDetails) {
        return res.status(404).json({ error: 'Booking not found' });
      }

      res.json(bookingDetails);

    } catch (error) {
      console.error('Error fetching booking details:', error);
      res.status(500).json({ 
        error: 'Error fetching booking details', 
        details: error.message 
      });
    }
  }

  // Update booking status and room status
  static async updateBookingStatus(req, res) {
    try {
      const { BookingID, status, lateCheckOut } = req.body;

      if (status === 'check-Out') {
        const frozen = await require('../helpers/overdueRooms').frozenBy(BookingID);
        if (frozen) return res.status(409).json({ success: false, message: frozen });
      }

      // console.log("Received update_status request:", { BookingID, status, lateCheckOut });

      // Map BOOKING_STATUS to ROOM_STATUS
      let roomStatus;
      switch (status) {
        case 'check-In':
          roomStatus = 2; // Occupied
          break;
        case 'check-Out':
          roomStatus = 4; // Cleaning
          break;
        case 'cancelled':
          roomStatus = 1; // Available
          break;
        case 'pending':
          roomStatus = 1; // No change
          break;
        default:
          return res.status(400).json({ success: false, error: 'Invalid booking status' });
      }

      const result = await BookingModel.updateBookingStatus({
        bookingID: BookingID,
        status,
        lateCheckOut,
        roomStatus,
        propertyId: req.propertyId
      });

      res.json({ 
        success: true, 
        message: result.message 
      });

    } catch (error) {
      console.error('Error updating booking status:', error);
      res.status(500).json({ 
        success: false, 
        error: error.message 
      });
    }
  }

  // New: Checkout endpoint (supports individual or group scope)
  static async checkoutBookings(req, res) {
    try {
      const { bookingId, scope = 'individual', hasRefund = false, refundAmount = 0, penaltyAmount = 0, applyDiscount = false, checkoutDateMode = 'now', keepBookedNights = false } = req.body;
      const encodedBy = req.user?.userId;

      if (!bookingId) {
        return res.status(400).json({ success: false, message: 'bookingId is required' });
      }

      // Only two valid modes; anything else falls back to the safe default (stamp today).
      const normalizedCheckoutDateMode = checkoutDateMode === 'scheduled' ? 'scheduled' : 'now';

      let bookingIds = [bookingId];
      if (scope === 'group') {
        // Find all bookings within the same group as the provided bookingId
        const result = await BookingModel.getGroupBookingIdsByBooking(bookingId, req.propertyId);
        if (result && Array.isArray(result) && result.length > 0) {
          bookingIds = result;
        }
      }

      {
        const frozen = await require('../helpers/overdueRooms').frozenBy(bookingIds);
        if (frozen) return res.status(409).json({ success: false, message: frozen });
      }

      const out = await BookingModel.checkoutBookings({
        bookingIds,
        encodedBy,
        refundBookingId: bookingId,
        refundAmount: hasRefund ? parseFloat(refundAmount) || 0 : 0,
        penaltyAmount: parseFloat(penaltyAmount) || 0,
        applyDiscount: applyDiscount === true || applyDiscount === 'true',
        checkoutDateMode: normalizedCheckoutDateMode,
        keepBookedNights: keepBookedNights === true || keepBookedNights === 'true',
        propertyId: req.propertyId
      });
      
      // Emit Socket.IO event for calendar real-time updates
      const io = req.app.get('io');
      if (io && out && out.success) {
        try {
          // Fetch updated booking details for each checked out booking (only the rooms that were in the house)
          const updatedBookings = [];
          for (const id of (out.checkedOutIds || bookingIds)) {
            const bookingDetails = await BookingModel.getBookingDetails(id, req.propertyId);
            if (bookingDetails) {
              updatedBookings.push({
                bookingId: id,
                checkOutDate: bookingDetails.CHECK_OUT_DATE,
                bookingStatus: 'check-Out',
                ...bookingDetails
              });
            }
          }
          
          if (updatedBookings.length > 0) {
            const eventData = {
              action: 'booking-checked-out',
              message: 'Booking(s) checked out successfully',
              data: {
                bookings: updatedBookings,
                bookingIds: out.checkedOutIds || bookingIds,
                timestamp: new Date().toISOString()
              }
            };
            
            // Emit to dashboard and calendar rooms
            io.to('dashboard-room').emit('dashboard-refresh', eventData);
            io.emit('calendar-booking-updated', eventData);
            console.log('📡 Emitted booking-checked-out event for bookings:', bookingIds);
          }
        } catch (err) {
          console.error('Error emitting checkout socket event:', err);
        }
      }
      
      return res.json({ 
        success: true, 
        message: out.message, 
        data: out.days,
        refundInfo: out.refundInfo || null,
        penaltyInfo: out.penaltyInfo || null
      });
    } catch (error) {
      console.error('❌ Checkout error:', error);
      return res.status(500).json({ success: false, message: error.message || 'Checkout failed' });
    }
  }

  // Get floors for dropdown
  static async getFloorsForDropdown(req, res) {
    try {
      const floors = await BookingModel.getFloorsForDropdown(req.propertyId);
      res.json(floors);
    } catch (error) {
      console.error('Error fetching floors:', error);
      res.status(500).json({ error: 'Error fetching floors' });
    }
  }

  // Get rooms by floor
  static async getRoomsByFloor(req, res) {
    try {
      const { floor } = req.query;

      if (!floor) {
        return res.status(400).json({ error: 'Floor parameter is required' });
      }

      const rooms = await BookingModel.getRoomsByFloor(floor, req.propertyId, {
        view: req.query.view, bed: req.query.bed, type: req.query.type, checkIn: req.query.checkIn, checkOut: req.query.checkOut
      });
      res.json(rooms);
    } catch (error) {
      console.error('Error fetching rooms for floor:', error);
      res.status(500).json({ error: 'Error fetching rooms' });
    }
  }

  // The room categories of the property (King Bedroom, Queen Bedroom, VIP ones...) that have rooms that can be booked: the Bed Type choices of Add Booking
  static async getRoomTypeChoices(req, res) {
    try {
      const types = await queryDb(
        `SELECT rt.IDNo AS id, rt.NAME AS name, COUNT(*) AS rooms
           FROM room r JOIN room_type rt ON rt.IDNo = r.ROOM_TYPE_ID
          WHERE r.ACTIVE = 1 AND r.ROOM_STATUS NOT IN (3, 5) ${req.propertyId ? 'AND r.PROPERTY_ID = ?' : ''}
          GROUP BY rt.IDNo, rt.NAME ORDER BY rt.IDNo`, req.propertyId ? [req.propertyId] : []);
      res.json({ success: true, types });
    } catch (error) {
      console.error('Error fetching room type choices:', error);
      res.json({ success: false, types: [] });
    }
  }

  // Get booked dates for a room
  static async getBookedDates(req, res) {
    try {
      const { room_id } = req.query;

      if (!room_id) {
        return res.status(400).json({ error: 'Room ID is required' });
      }

      const bookedDates = await BookingModel.getBookedDates(room_id);
      res.json(bookedDates);
    } catch (error) {
      console.error('Error fetching booked dates:', error);
      res.status(500).json({ 
        error: 'Failed to fetch booked dates. Please try again later.' 
      });
    }
  }

  // Add new booking
  static async addBooking(req, res) {
    try {
      await BookingModel.fillBreakfastServiceIds(req.body);
      // console.log('Received /add_booking request with body:', JSON.stringify(req.body, null, 2));

      // Standardized variable names from the form
      const {
        room_id,
        fullname,
        number,
        address = '', // Default address to empty string if not provided
        daterange,
        maxOccupants,
        paidAmount, // New field for paid amount
        paymentMethod, // Mode of Payment (cash, card, bank...) - checked in the model
        price,
        diffindays,
        guestType,
        guestLevel,
        nationality,
        guestID,
        bookingRoute,
        checkInStatus,
        checkOutStatus,
        holdPending,
        bookingRemarks,
        agencyID,
        agencyPayer,
        // ✅ Additional for Services (breakfast)
        breakfastAdultQty,
        breakfastAdultPrice,
        breakfastAdultId,
        breakfastKidQty,
        breakfastKidPrice,
        breakfastKidId,

              // ✅ Additional for Transport
      pickupServiceId,     // should be transport ID
      pickupPrice,
      dropoffServiceId,    // should be transport ID
      dropoffPrice,
      flightNumber,        // PUAP - pick-up (arrival) flight number
      dropoffFlightNumber, // PUAP - drop-off (departure) flight number
      pickupDate,          // PUAP - actual calendar date of pick-up (if different from check-in)
      passengerCount,      // PUAP - number of passengers for pick-up/drop-off
      extraBedQty,         // Extra bed - number of beds
      extraBedPrice,       // Extra bed - price of one bed
      extraBfAdultQty,     // Extra breakfast - adults above the 2 included in the rate
      extraBfAdultPrice,   // Extra breakfast - price of one adult
      extraBfKidQty,       // Extra breakfast - kids above the 2 included in the rate
      extraBfKidPrice,     // Extra breakfast - price of one kid
      nightRates,          // price of each night of the stay (weekday / weekend)

      // ✅ Additional for Direct Reservations
      bedCount,
      directReservationFlag,
      reservationFee,
      discount,
      discountRemarks,
      seniorPwdDiscount = 0, // Senior/PWD discount amount
      seniorPwdDiscountPercent = 0, // Senior/PWD discount percentage
        lateCheckoutFee,
        isLongTermStay,
        roomChangeNote,
        isContractedRate,
        isMaintenance,
        channelBookingId
    } = req.body;
      // Pool Villa (guest pricing): the villa takes 3, 4 or 5 guests - nothing else is sold
      const isMaintenanceFlag = isMaintenance === 1 || isMaintenance === '1' || isMaintenance === true || String(isMaintenance || '').toLowerCase() === 'true';   // (a maintenance block has no guests)
      if (res.locals.isGuestPricing && !isMaintenanceFlag && ![3, 4, 5].includes(parseInt(maxOccupants, 10))) {
        return res.status(400).json({ success: false, message: 'Pool Villa takes 3, 4 or 5 guests only.' });
      }

      const isMaintenanceBooking =
        isMaintenance === 1 ||
        isMaintenance === '1' ||
        isMaintenance === true ||
        String(isMaintenance || '').toLowerCase() === 'true';

      const encodedBy = req.user.userId; // Use JWT user ID instead of session
      const date = new Date();

      if (!encodedBy) {
        return res.status(400).json({ success: false, message: 'User is not logged in' });
      }

      // PUAP: the flight numbers are optional (picked from the Flight Schedule or typed); the passengers are needed
      if ((pickupServiceId || dropoffServiceId) && !passengerCount) {
        return res.status(400).json({ success: false, message: 'Number of Passengers is required for Pick-up/Drop-off.' });
      }
      if (pickupDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(pickupDate).trim())) {
        return res.status(400).json({ success: false, message: 'Pickup Date must be a valid date.' });
      }

      // Calculate payment status based on paid amount
      const paidAmountNum = parseFloat(paidAmount) || 0;
      const roomPriceNum = parseFloat(price) || 0;
      const reservationFeeNum = parseFloat(reservationFee) || 0;
      const seniorPwdDiscountNum = parseFloat(seniorPwdDiscount) || 0;
      const discountNum = parseFloat(discount) || 0;
      const totalDiscountNum = seniorPwdDiscountNum + discountNum; // Combine both discounts
      const lateCheckoutFeeNum = parseFloat(lateCheckoutFee) || 0;

      // Calculate services costs
      const breakfastAdultCost = (parseInt(breakfastAdultQty) || 0) * (parseFloat(breakfastAdultPrice) || 0);
      const breakfastKidCost = (parseInt(breakfastKidQty) || 0) * (parseFloat(breakfastKidPrice) || 0);
      const pickupCost = parseFloat(pickupPrice) || 0;
      const dropoffCost = parseFloat(dropoffPrice) || 0;

      // Extra bed and extra breakfast: charged per night, the same way the model saves them (qty x price x nights). They are
      // part of what the guest pays: left out, a booking paid short by their amount was saved "paid" and the model then wrote
      // payment lines for them (money never received).
      const extraNights = Math.max(1, parseInt(diffindays, 10) || 1);
      const extraBedCost = Math.max(0, Math.min(9, parseInt(extraBedQty, 10) || 0)) * Math.max(0, parseFloat(extraBedPrice) || 0) * extraNights;
      const extraBfCost = (Math.max(0, Math.min(20, parseInt(extraBfAdultQty, 10) || 0)) * Math.max(0, parseFloat(extraBfAdultPrice) || 0)
        + Math.max(0, Math.min(20, parseInt(extraBfKidQty, 10) || 0)) * Math.max(0, parseFloat(extraBfKidPrice) || 0)) * extraNights;

      // Calculate total amount (matching frontend calculation)
      const roomTotal = roomPriceNum * parseInt(diffindays) || 1;
      const servicesTotal = breakfastAdultCost + breakfastKidCost + pickupCost + dropoffCost + extraBedCost + extraBfCost;
      const subtotal = roomTotal + servicesTotal + lateCheckoutFeeNum;
      // the reservation fee is money already paid: it comes off what is left to pay (as on the form and in the model)
      const totalAmount = subtotal - reservationFeeNum - totalDiscountNum; // Use combined discount

      // Determine payment status (the screens show whole pesos: a paid amount less than 1 peso short of the total settles it -
      // an average nightly rate rounded to the centavo, e.g. 2,914.56 x 11 = 32,060.16, paid 32,060.00)
      let paymentStatus;
      if (paidAmountNum <= 0) {
        paymentStatus = 'unpaid';
      } else if (paidAmountNum >= totalAmount - 0.99) {
        paymentStatus = 'paid';
      } else {
        paymentStatus = 'partial';
      }

      // console.log('Received booking data:', req.body);

      // Parse the date range first
      const dateRangeParts = daterange.split(' to ');
      const startDateStr = dateRangeParts[0].trim();
      const endDateStr = dateRangeParts[1].split('(')[0].trim();

      // Check if this is a direct reservation
      const isDirectReservation = directReservationFlag === 'true';

      // Generate confirmation number based on Hotel_Old format
      const moment = require('moment');
      const checkInDateFormatted = moment(startDateStr, 'MMM DD, YYYY').format('YYYYMMDD');
      let confirmationNumber;

      if (isDirectReservation) {
        // For direct reservations, use current time instead of room number
        const currentTime = new Date().toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit'
        }).replace(/:/g, '');
        confirmationNumber = checkInDateFormatted + 'UR' + currentTime;
      } else {
        // For regular bookings, check if room_id exists and create confirmation number
        if (!room_id) {
          return res.status(400).json({ success: false, message: 'Room ID is required for regular bookings' });
        }

        // Temporary placeholder - the model swaps 'ROOM' for the real room number.
        confirmationNumber = checkInDateFormatted + '0' + 'ROOM';
      }
      
      // Determine the final booking route
      let finalBookingRoute = bookingRoute;
      if (bookingRoute === 'direct-booking' || bookingRoute === 'direct-reservation') {
        finalBookingRoute = 'walk-in';
      }
      // console.log('Final Booking Route:', finalBookingRoute);
      // console.log('Is Direct Reservation:', isDirectReservation);

      // Convert dates to MySQL format
      const checkInDate = moment(startDateStr, 'MMM DD, YYYY').format('YYYY-MM-DD') + ' 15:00:00';

      // Hold-pending reservations have no check-in/out status yet - force
      // Regular so they don't get mislabelled as Late Check-In / Check-Out.
      const holdPendingFlag = holdPending === true || holdPending === 1 || holdPending === '1'
        || String(holdPending || '').toLowerCase() === 'true';
      // a stay that started before today's date (booked after midnight) is a Late Check-In
      const startedBeforeToday = moment(startDateStr, 'MMM DD, YYYY').isBefore(moment(), 'day');
      const effCheckInStatus = holdPendingFlag ? 1 : startedBeforeToday ? 0 : checkInStatus;
      const effCheckOutStatus = holdPendingFlag ? 0 : checkOutStatus;

      // Set checkout time based on checkOutStatus
      let checkOutTime;
      if (effCheckOutStatus == 1) {
        // Late Check Out: Set to 11:00 PM
        checkOutTime = ' 23:00:00';
      } else {
        // Regular Check Out: Set to 12:00 noon
        checkOutTime = ' 12:00:00';
      }
      const checkOutDate = moment(endDateStr, 'MMM DD, YYYY').format('YYYY-MM-DD') + checkOutTime;

      // console.log('Check-in date:', checkInDate, 'Check-out date:', checkOutDate);

      // Block if this stay checks out (12 noon) on the same day the room already
      // has an Early Check-In arriving - the early guest can be in from ~1 AM.
      if (room_id && !isMaintenanceBooking) {
        const ooo = await BookingModel.findOutOfOrderRoom({ roomIds: [room_id], propertyId: req.propertyId });
        if (ooo) return res.status(409).json({ success: false, message: ooo.message || `Room ${ooo.roomNumber} is ${ooo.label || 'Out of order'}, so it cannot be booked. Set it to Available in Rooms first.` });
      }
      if (room_id && !isMaintenanceBooking && !isDirectReservation) {
        const taken = await BookingModel.findRoomStayConflict(room_id, checkInDate, checkOutDate);
        if (taken) {
          return res.status(409).json({
            success: false,
            message: `Room ${taken.roomNumber} is already booked from ${taken.checkIn} to ${taken.checkOut} (${taken.guestName || 'another guest'}). Pick another room or dates.`
          });
        }
      }
      if (room_id && !isMaintenanceBooking) {
        const eciConflict = await BookingModel.findEarlyCheckInConflict(room_id, checkOutDate);
        if (eciConflict) {
          return res.status(409).json({
            success: false,
            message: `Room ${eciConflict.roomNumber} has an Early Check-In for ${eciConflict.guestName} on ${eciConflict.checkInDate}. ` +
                     `A booking that only checks out at 12 noon that day would overlap it. Pick another room or move the dates.`
          });
        }
      }

      // Remove commas from price and convert to a decimal number
      let numericRoomPrice = parseFloat(price.replace(',', ''));

      if (isNaN(numericRoomPrice)) {
        return res.status(400).json({ success: false, message: 'Invalid room price format' });
      }

      // Create booking with all the data
      const result = await BookingModel.addBooking({
        room_id,
        fullname,
        number,
        address,
        checkInDate,
        checkOutDate,
        finalBookingRoute,
        maxOccupants,
        confirmationNumber,
        paymentStatus,
        paidAmount,
        paymentMethod,
        diffindays,
        numericRoomPrice,
        encodedBy,
        date,
        checkInStatus: effCheckInStatus,
        checkOutStatus: effCheckOutStatus,
        holdPending,
        bookingRemarks,
        agencyID,
        agencyPayer: (finalBookingRoute === 'agency' && agencyPayer) ? agencyPayer : null,
        guestID,
        guestType,
        guestLevel,
        nationality: nationality && String(nationality).trim() !== '' ? String(nationality).trim() : null,
        breakfastAdultQty,
        breakfastAdultPrice,
        breakfastAdultId,
        breakfastKidQty,
        breakfastKidPrice,
        breakfastKidId,
        pickupServiceId,
        pickupPrice,
        dropoffServiceId,
        dropoffPrice,
        flightNumber,
        dropoffFlightNumber,
        pickupDate,
        passengerCount,
        extraBedQty,
        extraBedPrice,
        extraBfAdultQty,
        extraBfAdultPrice,
        extraBfKidQty,
        extraBfKidPrice,
        nightRates,
        // ✅ Additional for Direct Reservations
        bedCount,
        isDirectReservation,
        reservationFee,
        discount: totalDiscountNum, // Pass combined discount (seniorPwdDiscount + discount)
        discountRemarks: discountRemarks && String(discountRemarks).trim() !== '' ? String(discountRemarks).trim() : null,
        seniorPwdDiscountPercent, // Pass percentage for storage
        lateCheckoutFee,
        isLongTermStay: isLongTermStay == 1 || isLongTermStay === 'true' || isLongTermStay === true,
        roomChangeNote: roomChangeNote && String(roomChangeNote).trim() !== '' ? String(roomChangeNote).trim() : null,
        isContractedRate: isContractedRate == 1 || isContractedRate === 'true' || isContractedRate === true,
        channelBookingId: String(channelBookingId || '').trim() || null,
        propertyId: req.propertyId
      });



      if (isMaintenanceBooking && result.bookingId) {
        try {
          await BookingModel.setBookingMaintenance({
            bookingId: result.bookingId,
            reason: bookingRemarks || '',
            guestName: fullname || 'Maintenance',
            encodedBy,
            propertyId: req.propertyId
          });
        } catch (err) {
          // the block could not be made: the booking just saved for it must not stay behind as a plain (red) reservation
          await queryDb('UPDATE booking SET ACTIVE = 0 WHERE IDNo = ?', [result.bookingId]);
          throw err;
        }
      }

      // Check if check-in date is today and emit socket event
      const today = moment().format('YYYY-MM-DD');
      const checkInDateOnly = checkInDate.split(' ')[0]; // Get date part only
      
      if (checkInDateOnly === today && result.bookingId) {
        // Emit Socket.IO event for new booking with check-in today
        const io = req.app.get('io');
        if (io) {
          // Fetch booking details in dashboard format (same as getTodayCheckInDetails)
          try {
            const DashboardModel = require('../models/dashboardModel');
            const todayCheckInBookings = await DashboardModel.getTodayCheckInDetails();
            // Find the newly created booking
            const newBooking = todayCheckInBookings.find(b => b.BookingID == result.bookingId);
            
            if (newBooking) {
              const eventData = {
                action: 'new-booking-checkin-today',
                message: 'New booking with check-in today has been created',
                data: {
                  booking: newBooking,
                  bookingId: result.bookingId,
                  timestamp: new Date().toISOString()
                }
              };
              
              io.to('dashboard-room').emit('dashboard-refresh', eventData);
              console.log('📡 Emitted new-booking-checkin-today event for booking:', result.bookingId);
            }
          } catch (err) {
            console.error('Error fetching booking details for socket emission:', err);
          }
        }
      }

      res.json({
        success: true,
        message: result.message,
        confirmationNumber: result.confirmationNumber,
        bookingId: result.bookingId
      });

    } catch (error) {
      console.error('Error adding booking:', error);
      res.status(500).json({ 
        success: false, 
        message: error.message || 'Failed to create booking' 
      });
    }
  }

  // Get booking details by confirmation number
  static async getBookingByConfirmationNumber(req, res) {
    try {
      const { confirmationNumber } = req.params;

      if (!confirmationNumber) {
        return res.status(400).json({ 
          success: false, 
          message: 'Confirmation number is required' 
        });
      }

      const bookingDetails = await BookingModel.getBookingByConfirmationNumber(confirmationNumber, req.propertyId);

      if (!bookingDetails) {
        return res.status(404).json({ 
          success: false, 
          message: 'No booking found with the provided QR code.' 
        });
      }

      res.json({ 
        success: true, 
        data: bookingDetails 
      });

    } catch (error) {
      console.error('Error fetching booking details:', error);
      res.status(500).json({ 
        success: false, 
        message: 'Error fetching booking details.' 
      });
    }
  }

  // Get extra service dropdown
  static async getExtraServiceDropdown(req, res) {
    try {
      const services = await BookingModel.getExtraServiceDropdown();
      res.json(services);
    } catch (error) {
      console.error('Error fetching services:', error);
      res.status(500).json({ error: 'Error fetching services' });
    }
  }

  // Save booking services
  static async saveBookingServices(req, res) {
    try {
      const { bookingId, services } = req.body;

      if (!bookingId || !services || services.length === 0) {
        return res.status(400).json({ 
          error: 'Invalid request. Missing booking ID or services.' 
        });
      }

      // Filter out virtual services: -999 (Extended Stay), -101 (Pickup), -102 (Dropoff)
      const validServices = services.filter(s => ![-999, -101, -102].includes(parseInt(s.SERVICE_ID)));
      
      if (validServices.length === 0) {
        return res.status(400).json({ error: 'No valid services to process.' });
      }

      const result = await BookingModel.saveBookingServices({
        bookingId,
        services: validServices,
        userId: req.user.userId // Use JWT user ID instead of session
      });

      // a guest with a credit (paid above the bill): the new service is paid from it (helpers/applyGuestCredit.js)
      let creditApplied = 0;
      try {
        const credit = await applyGuestCreditToServices({ bookingId, propertyId: req.propertyId, userId: req.user.userId });
        creditApplied = credit.applied || 0;
      } catch (creditError) {
        console.error('Guest credit not applied to the new service:', creditError.message);
      }

      res.json({
        success: true,
        creditApplied,
        message: 'Booking services saved and billing updated successfully!'
      });

    } catch (error) {
      console.error('Error saving booking services:', error);
      res.status(500).json({ 
        error: error.message || 'Error saving booking services.' 
      });
    }
  }

  // Get unpaid balance for a booking
  static async getUnpaidBalance(req, res) {
    try {
      const { bookingId } = req.params;

      if (!bookingId) {
        return res.status(400).json({ 
          error: 'Booking ID is required' 
        });
      }

      const balanceData = await BookingModel.getUnpaidBalance(bookingId);

      // console.log(`✅ Processed Balance Data for Booking ID ${bookingId}:`, balanceData);
      res.json(balanceData);

    } catch (error) {
      console.error('❌ Error fetching unpaid balance:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }

  // Apply or update manual discount for an occupied booking
  static async applyDiscount(req, res) {
    try {
      const { bookingId, amount, remarks, perNight } = req.body;
      const editedBy = req.user?.userId || 'system';
      if (!bookingId) return res.status(400).json({ error: 'Missing bookingId' });
      let numericAmount = parseFloat(amount);
      if (isNaN(numericAmount) || numericAmount < 0) {
        return res.status(400).json({ error: 'Invalid discount amount' });
      }

      // Per-night discount: the entered amount is per night, so multiply by the
      // number of billed nights and tag the remark so it stays clear on receipts.
      const isPerNight = perNight === true || perNight === 'true' || perNight === '1' || perNight === 1;
      let finalRemarks = remarks || '';
      let perNightValue = null;
      let nights = 1;
      if (isPerNight && numericAmount > 0) {
        const { queryDatabasePromise } = require('../config/database');
        const rows = await queryDatabasePromise(
          `SELECT COALESCE(ORIGINAL_QTY, QTY, 1) AS nights FROM billing WHERE BOOKING_ID = ? LIMIT 1`,
          [bookingId]
        );
        nights = Math.max(1, parseInt(rows[0]?.nights, 10) || 1);
        perNightValue = numericAmount;
        numericAmount = Math.round(perNightValue * nights * 100) / 100;
        const tag = `₱${perNightValue.toLocaleString('en-US')}/night × ${nights} night${nights > 1 ? 's' : ''}`;
        finalRemarks = finalRemarks ? `${tag} — ${finalRemarks}` : tag;
      }

      const result = await BookingModel.applyDiscount({ bookingId, amount: numericAmount, remarks: finalRemarks, editedBy });
      res.json({ success: true, result: { ...result, appliedAmount: numericAmount, perNight: perNightValue, nights } });
    } catch (error) {
      console.error('❌ Failed to apply discount:', error);
      res.status(500).json({ error: 'Failed to apply discount' });
    }
  }

  // Manually set the printed receipt number shown on the billing receipt
  // (billing.RECEIPT_NO) - separate from the auto-generated
  // booking.CONFIRMATION_NUMBER, which is left untouched.
  static async updateReceiptNo(req, res) {
    try {
      const { bookingId, receiptNo } = req.body;
      const editedBy = req.user?.userId || 'system';
      if (!bookingId) return res.status(400).json({ success: false, message: 'Missing bookingId' });
      const trimmed = (receiptNo || '').toString().trim();
      if (!trimmed) return res.status(400).json({ success: false, message: 'Receipt No. cannot be empty' });

      const result = await BookingModel.updateReceiptNo({ bookingId, receiptNo: trimmed, editedBy });
      if (!result) {
        return res.status(404).json({ success: false, message: 'Billing record not found for this booking' });
      }
      res.json({ success: true, confirmationNumber: trimmed });
    } catch (error) {
      console.error('❌ Failed to update receipt no:', error);
      res.status(500).json({ success: false, message: 'Failed to update receipt no.' });
    }
  }

  // Get booking services
  static async getBookingServices(req, res) {
    try {
      const { bookingId } = req.params;

      if (!bookingId) {
        return res.status(400).json({ error: 'Booking ID is required.' });
      }

      const allServices = await BookingModel.getBookingServices(bookingId);

      res.json({
        success: true,
        data: allServices
      });

    } catch (error) {
      console.error('Error fetching booking services + extensions + transport:', error);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }

  // Update service status
  static async updateServiceStatus(req, res) {
    try {
      const { serviceId, status } = req.body;

      if (!serviceId) {
        return res.status(400).json({ 
          success: false, 
          message: "Service ID is required." 
        });
      }

      if (!status) {
        return res.status(400).json({ 
          success: false, 
          message: "Status is required." 
        });
      }

      const result = await BookingModel.updateServiceStatus(serviceId, status);

      if (!result) {
        return res.status(404).json({ 
          success: false, 
          message: "Service not found." 
        });
      }

      res.json({ 
        success: true, 
        message: "Service status updated successfully." 
      });

    } catch (error) {
      console.error('Error updating service status:', error);
      res.status(500).json({ 
        success: false, 
        message: "Failed to update service status." 
      });
    }
  }

  // Remove service
  // The group's open rooms with their service lines (for the "Remove services" window).
  static async getGroupServices(req, res) {
    try {
      const data = await BookingModel.getGroupServiceLines(req.params.bookingId, req.propertyId);
      res.json({ success: true, ...data });
    } catch (error) {
      console.error('Error loading group services:', error);
      res.status(500).json({ success: false, error: 'Could not load the group services.' });
    }
  }

  // Remove the ticked service lines of a group.
  static async removeGroupServices(req, res) {
    try {
      const { bookingId, ids, reason } = req.body;
      if (!bookingId || !Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Nothing selected.' });
      }
      if (!reason || !String(reason).trim()) {
        return res.status(400).json({ success: false, error: 'A reason is required.' });
      }
      const result = await BookingModel.removeGroupServiceLines({
        bookingId,
        propertyId: req.propertyId,
        ids,
        reason: String(reason).trim(),
        userId: req.user?.userId || null
      });
      res.json(result);
    } catch (error) {
      console.error('Error removing group services:', error);
      res.status(400).json({ success: false, error: error.message || 'Could not remove the services.' });
    }
  }

  // Master Billing: the group's single bill (for the other rooms' windows).
  // Is this booking's room blocked by a guest who is still checked in past the check-out day? (the details window shows a notice)
  static async getRoomBlock(req, res) {
    try {
      const rows = await queryDb('SELECT ROOM_ID, BOOKING_STATUS FROM booking WHERE IDNo = ? AND ACTIVE = 1 AND COALESCE(IS_CANCELLED, 0) = 0 LIMIT 1', [req.params.bookingId]);
      const row = rows[0];
      if (!row || !row.ROOM_ID || ['cancelled', 'check-Out', 'maintenance'].includes(row.BOOKING_STATUS)) return res.json({ success: true, blocked: null, lock: null });
      const { findOverdueRoom, settleLock, leaveMessage } = require('../helpers/overdueRooms');
      const hit = await findOverdueRoom({ roomIds: [row.ROOM_ID], excludeBookingId: req.params.bookingId, propertyId: req.propertyId });
      const lock = await settleLock(req.params.bookingId);
      res.json({
        success: true,
        status: row.BOOKING_STATUS,
        blocked: hit ? { roomNumber: hit.roomNumber, guest: hit.guest, bookingId: hit.bookingId, due: hit.due, kind: hit.kind, message: hit.message, leave: leaveMessage(hit) } : null,
        lock: lock ? { kind: lock.kind, message: lock.message } : null
      });
    } catch (error) {
      console.error('Error checking the room block:', error);
      res.json({ success: true, blocked: null });
    }
  }

  static async getGroupSummary(req, res) {
    try {
      const data = await BookingModel.getMasterGroupSummary(req.params.bookingId, req.propertyId);
      res.json({ success: true, ...data });
    } catch (error) {
      console.error('Error loading group summary:', error);
      res.status(500).json({ success: false, error: 'Could not load the group summary.' });
    }
  }

  // Add the same service to every other active room of the booking's group.
  static async addServiceToGroupRooms(req, res) {
    try {
      const { bookingId, service } = req.body;
      if (!bookingId || !service) {
        return res.status(400).json({ success: false, error: 'Missing booking or service.' });
      }
      const qty = parseInt(service.QUANTITY, 10);
      const cost = parseFloat(service.CUSTOM_COST);
      if (!qty || qty <= 0 || isNaN(cost) || cost < 0 || [-999, -101, -102].includes(parseInt(service.SERVICE_ID, 10))) {
        return res.status(400).json({ success: false, error: 'Invalid service.' });
      }
      const clean = {
        SERVICE_ID: parseInt(service.SERVICE_ID, 10),
        SERVICE_NAME: service.SERVICE_NAME,
        QUANTITY: qty,
        TOTAL_COST: qty * cost,
        CUSTOM_COST: cost,
        IS_CUSTOM: !!service.IS_CUSTOM || parseInt(service.SERVICE_ID, 10) === -1
      };
      const result = await BookingModel.addServiceToGroupRooms({
        bookingId,
        propertyId: req.propertyId,
        service: clean,
        userId: req.user?.userId || null
      });
      res.json(result);
    } catch (error) {
      console.error('Error adding service to group rooms:', error);
      res.status(400).json({ success: false, error: error.message || 'Error adding service to the group.' });
    }
  }

  // Take one (or N) off a custom "Extra Breakfast" line of a booking.
  static async reduceService(req, res) {
    try {
      const { bookingId, bookingServiceId, reduceBy, reason } = req.body;
      if (!bookingId || !bookingServiceId) {
        return res.status(400).json({ success: false, error: 'Missing booking or service line.' });
      }
      const result = await BookingModel.reduceExtraService({
        bookingId,
        bookingServiceId,
        reduceBy,
        reason,
        userId: req.user?.userId || null
      });
      res.json(result);
    } catch (error) {
      console.error('Error reducing service:', error);
      res.status(400).json({ success: false, error: error.message || 'Error reducing service.' });
    }
  }

  static async removeService(req, res) {
    try {
      const { bookingId, serviceId, isExtension, isTransport, removalReason, bookingServiceId } = req.body;

      if (!bookingId || serviceId === undefined) {
        return res.status(400).json({ 
          error: 'Invalid request. Missing booking ID or service ID.' 
        });
      }

      const result = await BookingModel.removeService({
        bookingId,
        serviceId,
        isExtension,
        isTransport,
        removalReason,
        bookingServiceId: bookingServiceId || null,
        userId: req.user?.userId || null
      });

      console.log('Remove service - User ID:', req.user?.userId, 'Removal reason:', removalReason);

      // what the removed line had paid (or the credit it gave back) is the guest's credit now: it pays the services still
      // owing first (helpers/applyGuestCredit.js); what is left shows as refund due
      let creditApplied = 0;
      if (!isExtension) {
        try {
          const credit = await applyGuestCreditToServices({ bookingId, propertyId: req.propertyId, userId: req.user?.userId });
          creditApplied = credit.applied || 0;
        } catch (creditError) {
          console.error('Guest credit not applied after removing a service:', creditError.message);
        }
      }

      res.json({
        success: true,
        message: result.message,
        totalCost: result.totalCost,
        creditApplied
      });

    } catch (error) {
      console.error('Error removing service:', error);
      res.status(500).json({ 
        error: error.message || 'Error removing service.' 
      });
    }
  }

  // Get billing information
  static async getBilling(req, res) {
    try {
      const { id } = req.params;

      if (!id) {
        return res.status(400).json({ 
          error: 'Booking ID is required.' 
        });
      }

      const receiptData = await BookingModel.getBilling(id, req.propertyId);

      if (!receiptData) {
        return res.status(404).json({ 
          error: 'Booking not found' 
        });
      }

      // console.log('📦 Sending billing items:', receiptData.items);
      res.json(receiptData);

    } catch (error) {
      console.error('Error fetching billing data:', error);
      res.status(500).json({ 
        error: error.message || 'Error fetching billing data' 
      });
    }
  }

  // Get notifications
  static async getNotifications(req, res) {
    try {
      const notifications = await BookingModel.getNotifications(req.propertyId);

      res.json(notifications);

    } catch (error) {
      console.error('Error fetching notifications:', error);
      res.status(500).json({ error: 'Error fetching notifications' });
    }
  }

  // Mark notifications as read
  static async markNotificationsAsRead(req, res) {
    try {
      const result = await BookingModel.markNotificationsAsRead(req.propertyId);

      res.json({ 
        success: true, 
        message: 'Notifications marked as read',
        updatedCount: result.affectedRows
      });

    } catch (error) {
      console.error('Error marking notifications as read:', error);
      res.status(500).json({ 
        success: false, 
        message: 'Failed to mark notifications as read' 
      });
    }
  }

  // Process payment
  static async processPayment(req, res) {
    try {
      const { paymentMethod, bookingId, paymentNotes, paymentAmount } = req.body;
      const encodedBy = req.user.userId; // Use JWT user ID instead of session

      if (!paymentMethod || !bookingId) {
        console.error('Missing fields:', { paymentMethod, bookingId });
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required fields.' 
        });
      }

      {
        const frozen = await require('../helpers/overdueRooms').frozenBy(bookingId);
        if (frozen) return res.status(409).json({ success: false, message: frozen });
      }

      const result = await BookingModel.processPayment({
        paymentMethod,
        bookingId,
        paymentNotes: paymentNotes || '', // Include payment notes, default to empty string
        paymentAmount: paymentAmount || null, // Include payment amount for partial payments
        encodedBy
      });

      res.json({ 
        success: true, 
        message: 'Payment and services processed successfully.' 
      });

    } catch (error) {
      console.error('Transaction Error:', error);
      res.status(500).json({ 
        error: 'Transaction failed. Payment not processed.' 
      });
    }
  }

  // POST /booking/receipt-pdf?name=... (body: the receipt's HTML as text/plain) -> the receipt as a PDF file (the "Save as PDF" of the receipt preview).
  // The page is rendered with scripts OFF and may only load files from this server (or inline data), so it cannot be used to reach anything else.
  static async receiptPdf(req, res) {
    let browser = null;
    try {
      const html = typeof req.body === 'string' ? req.body : '';
      if (!html || html.length < 50) return res.status(400).json({ success: false, message: 'Nothing to save.' });
      const { chromium } = require('playwright');
      const origin = `${req.protocol}://${req.get('host')}`;
      browser = await chromium.launch();
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();
      await page.route('**/*', (route) => {
        const u = route.request().url();
        if (u.startsWith(origin + '/') || u.startsWith('data:') || u.startsWith('about:')) return route.continue();
        return route.abort();
      });
      await page.setContent(html, { waitUntil: 'networkidle' });
      const pdf = await page.pdf({ format: 'A4', printBackground: true, margin: { top: '3mm', bottom: '3mm', left: '3mm', right: '3mm' }, preferCSSPageSize: true });
      const name = String(req.query.name || 'Billing Receipt').replace(/[^\w\- #.]/g, '').slice(0, 80) || 'Billing Receipt';
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}.pdf"`, 'Content-Length': pdf.length.toString() });
      res.send(pdf);
    } catch (error) {
      console.error('Error making the receipt PDF:', error);
      res.status(500).json({ success: false, message: 'Could not make the PDF.' });
    } finally {
      if (browser) { try { await browser.close(); } catch (e) { /* closed */ } }
    }
  }

  // GET /booking/room-bill/:id - the bill of ONE room of a group that shares one bill (and the group's, for the main room)
  static async roomBill(req, res) {
    try {
      const id = parseInt(req.params.id, 10);
      const [b] = await queryDb('SELECT IDNo FROM booking WHERE IDNo = ? AND PROPERTY_ID = ? AND ACTIVE = 1', [id, req.propertyId]);
      if (!b) return res.status(404).json({ success: false, message: 'Booking not found.' });
      res.json({ success: true, ...(await GroupRoomPayment.roomBill(id)) });
    } catch (error) {
      console.error('Error reading the room bill:', error);
      res.status(500).json({ success: false, message: 'Could not read the room bill.' });
    }
  }

  // POST /booking/pay-room { bookingId, paymentAmount, paymentMethod, paymentNotes } - the guest pays ONE room of the group (not the whole group)
  static async payRoom(req, res) {
    try {
      const { bookingId, paymentAmount, paymentMethod, paymentNotes } = req.body;
      const id = parseInt(bookingId, 10);
      if (paymentAmount != null && paymentAmount !== '' && !(parseFloat(paymentAmount) > 0)) return res.status(400).json({ success: false, message: 'Enter the amount to pay.' });
      const [b] = await queryDb('SELECT IDNo FROM booking WHERE IDNo = ? AND PROPERTY_ID = ? AND ACTIVE = 1', [id, req.propertyId]);
      if (!b) return res.status(404).json({ success: false, message: 'Booking not found.' });
      const result = await GroupRoomPayment.payRoomOnly({ bookingId: id, amount: paymentAmount, paymentMethod, paymentNotes: paymentNotes || '', encodedBy: req.user.userId });
      if (result.error) return res.status(400).json({ success: false, message: result.error });
      res.json({ success: true, message: 'Room paid.', ...result });
    } catch (error) {
      console.error('Error paying a room of a group:', error);
      res.status(500).json({ success: false, message: 'Could not save the payment.' });
    }
  }

  // GET /booking/service-balance/:id - what is left to pay on one extra service
  static async serviceBalance(req, res) {
    try {
      const bal = await BookingModel.serviceBalance(parseInt(req.params.id, 10), req.propertyId);
      if (!bal) return res.status(404).json({ success: false, message: 'That service was not found.' });
      res.json({ success: true, ...bal });
    } catch (error) {
      console.error('Error reading the service balance:', error);
      res.status(500).json({ success: false, message: 'Could not read the service balance.' });
    }
  }

  // POST /booking/pay-service { bookingServiceId, paymentAmount, paymentMethod, paymentNotes } - the guest pays ONE extra service
  static async payService(req, res) {
    try {
      const { bookingServiceId, paymentAmount, paymentMethod, paymentNotes } = req.body;
      if (!bookingServiceId) return res.status(400).json({ success: false, message: 'Pick the service to pay.' });
      const result = await BookingModel.payService({
        bookingServiceId: parseInt(bookingServiceId, 10), amount: paymentAmount, paymentMethod, paymentNotes: paymentNotes || '',
        encodedBy: req.user.userId, propertyId: req.propertyId
      });
      if (result.error) return res.status(400).json({ success: false, message: result.error });
      res.json({ success: true, message: 'Service paid.', ...result });
    } catch (error) {
      console.error('Error paying a service:', error);
      res.status(500).json({ success: false, message: 'Could not save the payment.' });
    }
  }

  // Late check-out
  static async lateCheckout(req, res) {
    try {
      const { bookingId, hours } = req.body;

      // Debugging log
      // console.log('Late Check-Out Request:', { bookingId, hours });

      if (!bookingId || !hours) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required fields.' 
        });
      }

      // Validation: Check if hours exceed 5
      if (hours > 5) {
        return res.status(400).json({
          success: false,
          message: 'Late check-out cannot exceed 5 hours.',
        });
      }

      const result = await BookingModel.lateCheckout({
        bookingId,
        hours,
        propertyId: req.propertyId
      });

      res.json({
        success: true,
        message: `Check-out extended to ${hours} hour(s)`,
      });

    } catch (error) {
      console.error('Late check-out error:', error);
      res.status(500).json({ 
        success: false, 
        message: 'Database error. Please try again later.' 
      });
    }
  }

  // Get guest types
  static async getGuestTypes(req, res) {
    try {
      const guestTypes = await BookingModel.getGuestTypes();

      res.json(guestTypes);

    } catch (error) {
      console.error('Error fetching guest types:', error);
      res.status(500).json({ 
        error: 'Error fetching guest types' 
      });
    }
  }

  // Get guest level
  static async getGuestLevel(req, res) {
    try {
      const guestLevels = await BookingModel.getGuestLevel();

      res.json(guestLevels);

    } catch (error) {
      console.error('Error fetching guest level:', error);
      res.status(500).json({ 
        error: 'Error fetching guest level' 
      });
    }
  }

  // Get pending bookings
  static async getPendingBookings(req, res) {
    try {
      const { room_id } = req.query;

      if (!room_id) {
        return res.status(400).json({ 
          error: 'Room ID is required' 
        });
      }

      const pendingBookings = await BookingModel.getPendingBookings(room_id);

      res.json(pendingBookings);

    } catch (error) {
      console.error('Error fetching pending bookings:', error);
      res.status(500).json({ 
        error: 'Failed to fetch pending bookings' 
      });
    }
  }

  // Search customer
  static async searchCustomer(req, res) {
    try {
      const query = req.query.query;

      if (!query) {
        return res.json([]);
      }

      const customers = await BookingModel.searchCustomer(query, req.propertyId);

      res.json(customers);

    } catch (error) {
      console.error('Error fetching customer data:', error);
      res.status(500).send('Internal Server Error');
    }
  }

  // Get available rooms
  static async getAvailableRooms(req, res) {
    try {
      const { startDate, endDate } = req.body;

      if (!startDate || !endDate) {
        return res.status(400).json({ 
          success: false, 
          error: 'Start date and end date are required' 
        });
      }

      const result = await BookingModel.getAvailableRooms({
        startDate,
        endDate,
        propertyId: req.propertyId
      });

      res.json({ 
        success: true, 
        rooms: result.rooms,
        unassignedBookings: result.unassignedBookings
      });

    } catch (error) {
      console.error('Database query failed:', error);
      res.status(500).json({ 
        success: false, 
        error: 'Database query failed' 
      });
    }
  }

  // Get room details
  static async getRoomDetails(req, res) {
    try {
      const { roomId } = req.body;

      if (!roomId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Room ID is required' 
        });
      }

      const roomDetails = await BookingModel.getRoomDetails(roomId, req.propertyId);

      if (!roomDetails) {
        return res.json({ 
          success: false, 
          message: 'Room not found' 
        });
      }

      res.json({ 
        success: true, 
        roomDetails 
      });

    } catch (error) {
      console.error('Database query failed:', error);
      res.json({ 
        success: false, 
        message: 'Database query failed' 
      });
    }
  }

  // Update room payment status
  static async updateRoomPaymentStatus(req, res) {
    try {
      const { bookingId, status } = req.body;

      // console.log("🔹 Received Request to Update Payment Status");
      // console.log("🔹 Booking ID:", bookingId);
      // console.log("🔹 New Status:", status);

      if (!bookingId) {
        console.error("❌ Error: Booking ID is missing.");
        return res.status(400).json({ 
          success: false, 
          message: "Booking ID is required." 
        });
      }

      const result = await BookingModel.updateRoomPaymentStatus({
        bookingId,
        status,
        propertyId: req.propertyId
      });

      // console.log("✅ Payment status updated successfully in the database.");
      // console.log("🔹 Affected Rows:", result.affectedRows);

      // Get the io instance from the app
      const io = req.app.get('io');
      
      // Emit Socket.IO event for real-time dashboard updates
      if (io) {
        io.to('dashboard-room').emit('dashboard-refresh', {
          action: 'payment-status-updated',
          message: 'Payment status updated successfully',
          data: { bookingId, status }
        });
      }

      res.json({ 
        success: true, 
        message: "Total Room Cost marked as PAID." 
      });

    } catch (error) {
      console.error("❌ Error updating room payment status:", error);
      res.status(500).json({ 
        success: false, 
        message: "Failed to update payment status." 
      });
    }
  }

  // Update extend payment status
  static async updateExtendPaymentStatus(req, res) {
    try {
      const { bookingId, status } = req.body;

      // console.log("🔹 Received Request to Update Extend Payment Status");
      // console.log("🔹 Booking ID:", bookingId);
      // console.log("🔹 New Status:", status);

      if (!bookingId) {
        console.error("❌ Error: Booking ID is missing.");
        return res.status(400).json({ 
          success: false, 
          message: "Booking ID is required." 
        });
      }

      const result = await BookingModel.updateExtendPaymentStatus({
        bookingId,
        status,
        propertyId: req.propertyId
      });

      // console.log("✅ Extend payment status updated successfully in the database.");
      // console.log("🔹 Affected Rows:", result.affectedRows);

      // Get the io instance from the app
      const io = req.app.get('io');
      
      // Emit Socket.IO event for real-time dashboard updates
      if (io) {
        io.to('dashboard-room').emit('dashboard-refresh', {
          action: 'payment-status-updated',
          message: 'Extend payment status updated successfully',
          data: { bookingId, status }
        });
      }

      res.json({ 
        success: true, 
        message: "Extend Payment Status updated successfully." 
      });

    } catch (error) {
      console.error("❌ Error updating extend payment status:", error);
      res.status(500).json({ 
        success: false, 
        message: "Failed to update extend payment status." 
      });
    }
  }

  // Find consecutive rooms
  static async findConsecutiveRooms(req, res) {
    try {
      let { startDate, endDate, neededRooms, floorNumber, bed1Needed = 0, bed2Needed = 0, bookingRoute, checkInStatus, checkOutStatus, excludeGroupBookingId } = req.body;
      const neededRoomsCount = parseInt(neededRooms, 10);
      const requiredBed1 = parseInt(bed1Needed, 10) || 0;
      const requiredBed2 = parseInt(bed2Needed, 10) || 0;
      const totalRequiredBeds = requiredBed1 + requiredBed2;
      const normalizedBookingRoute = bookingRoute || 'walk-in';

      if (!startDate || !endDate || !neededRoomsCount) {
        return res.status(400).json({ success: false, message: 'Missing parameters' });
      }

      if (totalRequiredBeds && totalRequiredBeds !== neededRoomsCount) {
        return res.status(400).json({ success: false, message: 'Bed requirement total must equal needed rooms.' });
      }

      const result = await BookingModel.findConsecutiveRooms({
        startDate,
        endDate,
        neededRooms: neededRoomsCount,
        floorNumber,
        bed1Needed: requiredBed1,
        bed2Needed: requiredBed2,
        bookingRoute: normalizedBookingRoute,
        checkInStatus,
        checkOutStatus,
        excludeGroupBookingId,
        propertyId: req.propertyId
      });

      res.json(result);

    } catch (error) {
      console.error("Error in find_consecutive_rooms:", error);
      res.status(500).json({ 
        success: false, 
        message: "Error querying available rooms" 
      });
    }
  }

  // Whole-range King/Queen availability quote for Room Checker, using the same
  // rules find_consecutive_rooms applies for Add Group Booking's actual search
  // (see BookingModel.getRangeAvailabilityCounts) - so what staff quote a guest
  // there still holds once they proceed into that modal.
  static async getRangeAvailabilityCounts(req, res) {
    try {
      const { startDate, endDate, checkInStatus, checkOutStatus, floorNumber, category, breakfast } = req.query;

      if (!startDate || !endDate) {
        return res.status(400).json({ success: false, message: 'Missing parameters' });
      }

      const result = await BookingModel.getRangeAvailabilityCounts({
        startDate,
        endDate,
        checkInStatus,
        checkOutStatus,
        floorNumber,
        category,
        breakfast,
        propertyId: req.propertyId
      });

      res.json(result);

    } catch (error) {
      console.error("Error in getRangeAvailabilityCounts:", error);
      res.status(500).json({
        success: false,
        message: "Error querying room availability"
      });
    }
  }

  // Direct availability/pricing check for specific room IDs (e.g. rooms picked by
  // dragging across the calendar's Group Select), bypassing the generic
  // find_consecutive_rooms criteria search.
  static async checkRoomsAvailability(req, res) {
    try {
      const { roomIds, startDate, endDate } = req.body;
      const parsedRoomIds = Array.isArray(roomIds)
        ? roomIds.map(id => parseInt(id, 10)).filter(id => !Number.isNaN(id))
        : [];

      if (!parsedRoomIds.length || !startDate || !endDate) {
        return res.status(400).json({ success: false, message: 'roomIds, startDate, and endDate are required.' });
      }

      const result = await BookingModel.checkRoomsAvailability({
        roomIds: parsedRoomIds,
        startDate,
        endDate,
        propertyId: req.propertyId
      });

      res.json(result);
    } catch (error) {
      console.error('Error in checkRoomsAvailability:', error);
      res.status(500).json({
        success: false,
        message: 'Error checking room availability'
      });
    }
  }

  static async findConsecutiveRoomsEdit(req, res) {
    try {
      let { startDate, endDate, neededRooms, floorNumber, bed1Needed = 0, bed2Needed = 0, bookingRoute, checkInStatus, checkOutStatus, excludeGroupBookingId, currentGroupBookingId } = req.body;
      const neededRoomsCount = parseInt(neededRooms, 10);
      const requiredBed1 = parseInt(bed1Needed, 10) || 0;
      const requiredBed2 = parseInt(bed2Needed, 10) || 0;
      const totalRequiredBeds = requiredBed1 + requiredBed2;
      const normalizedBookingRoute = bookingRoute || 'walk-in';

      if (!startDate || !endDate || !neededRoomsCount) {
        return res.status(400).json({ success: false, message: 'Missing parameters' });
      }

      if (totalRequiredBeds && totalRequiredBeds !== neededRoomsCount) {
        return res.status(400).json({ success: false, message: 'Bed requirement total must equal needed rooms.' });
      }

      const result = await BookingModel.findConsecutiveRoomsEdit({
        startDate,
        endDate,
        neededRooms: neededRoomsCount,
        floorNumber,
        bed1Needed: requiredBed1,
        bed2Needed: requiredBed2,
        bookingRoute: normalizedBookingRoute,
        checkInStatus,
        checkOutStatus,
        excludeGroupBookingId,
        currentGroupBookingId,
        propertyId: req.propertyId
      });

      res.json(result);

    } catch (error) {
      console.error("Error in find_consecutive_rooms_edit:", error);
      res.status(500).json({ 
        success: false, 
        message: "Error querying available rooms for edit" 
      });
    }
  }

  static async addGroupBooking(req, res) {
    try {
      await BookingModel.fillBreakfastServiceIds(req.body);
      const {
        selectedRooms,
        selectedRoomPrice,
        qty,
        roomNights = '',   // each room's nights (same order as selectedRooms) when the rooms check out on different days
        daterange,
        groupName,
        groupContact,
        numberOfRooms,
        paidAmount,
        bookingRoute,
        guestType,
        guestLevel,
        checkInStatus,
        checkOutStatus,
        holdPending,
        remarks,
        agencyId,
        agencyPayer,
        channelBookingId,
        breakfastAdultQty,
        breakfastAdultPrice,
        breakfastAdultId,
        breakfastKidQty,
        breakfastKidPrice,
        breakfastKidId,
        breakfastIndividual: breakfastIndividualValue,
        breakfastExtraPerRoom,
        breakfastExtraAdultPrice,
        breakfastExtraKidPrice,
        extraBedPerRoom,
        extraBedPrice,
        pickupServiceId,
        pickupPrice,
        dropoffServiceId,
        dropoffPrice,
        flightNumber,
        dropoffFlightNumber,
        passengerCount,
        discount,
        discountRemarks,
        seniorPwdDiscount = 0, // Senior/PWD discount (computed amount)
        seniorPwdDiscountPercent = 0, // Senior/PWD discount percentage
        seniorPwdRoomCount = 0, // Number of rooms with Senior/PWD discount
        individualBilling: individualBillingValue,
        perRoomDiscounts,
        directReservationFlag,
        lateCheckoutFee = 0,
        isContractedRate,
        existingGroupId = null, // ID of existing group to join (if joining)
        paymentMethod           // Mode of Payment of the money paid now (checked in the model, falls back to cash)
      } = req.body;

      // Convert individualBilling checkbox value to boolean (inverted logic)
      // If checked = individual billing, if unchecked = consolidated/master billing (default)
      console.log('🔄 Backend Controller - Received individualBillingValue:', individualBillingValue, 'Type:', typeof individualBillingValue);
      const consolidatedBilling = individualBillingValue !== 'on'; // Inverted: unchecked = consolidated
      console.log('🔄 Backend Controller - Converted to consolidatedBilling:', consolidatedBilling, '(Individual:', !consolidatedBilling, ')');
      
      // Convert individual service flag (only for Breakfast)
      const breakfastIndividual = breakfastIndividualValue === 'on';

      const encodedBy = req.user?.userId;
      if (!encodedBy) {
        return res.status(400).json({ success: false, message: 'User is not logged in' });
      }

      // PUAP: the passenger count is required whenever Pick-up or Drop-off is selected; flight numbers are optional
      if ((pickupServiceId || dropoffServiceId) && !passengerCount) {
        return res.status(400).json({ success: false, message: 'Number of Passengers is required for Pick-up/Drop-off.' });
      }

      // Calculate payment status based on paid amount for group booking
      const paidAmountNum = parseFloat(paidAmount) || 0;
      const seniorPwdDiscountNum = parseFloat(seniorPwdDiscount) || 0;
      const discountNum = parseFloat(discount) || 0;
      const totalDiscountNum = seniorPwdDiscountNum + discountNum; // Combine both discounts
      
      // For group booking, we need to calculate total from room prices
      const roomPrices = (selectedRoomPrice || '').split('|').filter(p => p.trim() !== '').map(p => parseFloat(p.replace(/,/g, '')) || 0);
      const ownNights = String(roomNights || '').trim() ? String(roomNights).split(',').map((n) => parseInt(n, 10) || 0) : [];
      const totalRoomPrice = ownNights.length === roomPrices.length
        ? roomPrices.reduce((sum, price, i) => sum + price * ownNights[i], 0)
        : roomPrices.reduce((sum, price) => sum + price, 0) * parseInt(qty);
      
      // Calculate services total
      // Breakfast is inside the room-rate tier; only the extras (beyond 2 per room) are charged.
      const bfExtras = BookingModel.groupBreakfastExtras(breakfastExtraPerRoom, breakfastExtraAdultPrice, breakfastExtraKidPrice);
      const breakfastAdultTotal = bfExtras.adultTotal;
      const breakfastKidTotal = bfExtras.kidTotal;
      const pickupTotal = parseFloat(pickupPrice) || 0;
      const dropoffTotal = parseFloat(dropoffPrice) || 0;
      const servicesTotal = breakfastAdultTotal + breakfastKidTotal + pickupTotal + dropoffTotal;
      
      // Calculate total amount (rooms + services - combined discount)
      const totalAmount = totalRoomPrice + servicesTotal - totalDiscountNum;
      
      // Determine payment status
      let paymentStatus;
      if (paidAmountNum <= 0) {
        paymentStatus = 'unpaid';
      } else if (paidAmountNum >= totalAmount) {
        paymentStatus = 'paid';
      } else {
        paymentStatus = 'partial';
      }

      console.log(`Group Booking Payment Status Calculation: Total=${totalAmount}, Paid=${paidAmountNum}, Status=${paymentStatus}`);

      const date = new Date();
      const channelBookingIdValue = String(channelBookingId || req.body.groupChannelBookingId || '').trim() || null;

      const roomIdList = (selectedRooms || '').split(',').map(id => id.trim()).filter(Boolean);
      const expectedRoomCount = parseInt(numberOfRooms, 10) || 0;
      {
        const ooo = await BookingModel.findOutOfOrderRoom({ roomIds: roomIdList, propertyId: req.propertyId, excludeGroupId: (typeof existingGroupId !== 'undefined' && existingGroupId) ? parseInt(existingGroupId, 10) : null });
        if (ooo) return res.status(409).json({ success: false, message: ooo.message || `Room ${ooo.roomNumber} is ${ooo.label || 'Out of order'}, so it cannot be booked. Set it to Available in Rooms first.` });
      }
      if (expectedRoomCount > 0 && roomIdList.length !== expectedRoomCount) {
        return res.status(400).json({
          success: false,
          message: `Room selection mismatch: expected ${expectedRoomCount} room(s) but received ${roomIdList.length}. Please re-select all rooms and try again.`
        });
      }

      // Block any selected room whose check-out day already has an Early Check-In.
      {
        const gEnd = String(daterange || '').split(' to ')[1];
        const gEndMoment = moment(gEnd ? gEnd.split('(')[0].trim() : '', 'MMM DD, YYYY');
        const gStartMoment = moment(String(daterange || '').split(' to ')[0].trim(), 'MMM DD, YYYY');
        if (gEndMoment.isValid()) {
          for (const [i, rid] of roomIdList.entries()) {
            // a room with its own nights checks out on its own day
            const outDay = ownNights.length === roomIdList.length && ownNights[i] > 0 && gStartMoment.isValid()
              ? gStartMoment.clone().add(ownNights[i], 'days') : gEndMoment;
            const eci = await BookingModel.findEarlyCheckInConflict(rid, outDay.format('YYYY-MM-DD'));
            if (eci) {
              return res.status(409).json({
                success: false,
                message: `Room ${eci.roomNumber} has an Early Check-In for ${eci.guestName} on ${eci.checkInDate}. ` +
                         `A booking that only checks out at 12 noon that day would overlap it. Remove that room or move the dates.`
              });
            }
            // the room must be free for its nights - the same check a single booking gets (before, a group saved over a
            // room already booked for those dates, e.g. from a window opened earlier, was accepted: a double booking)
            if (gStartMoment.isValid()) {
              const taken = await BookingModel.findRoomStayConflict(rid, gStartMoment.format('YYYY-MM-DD'), outDay.format('YYYY-MM-DD'));
              if (taken) {
                return res.status(409).json({
                  success: false,
                  message: `Room ${taken.roomNumber} is already booked from ${taken.checkIn} to ${taken.checkOut} (${taken.guestName || 'another guest'}). Remove that room or move the dates.`
                });
              }
            }
          }
        }
      }

      const result = await BookingModel.addGroupBooking({
        selectedRooms: roomIdList.join(','),
        selectedRoomPrice,
        qty,
        roomNights,
        daterange,
        groupName,
        groupContact,
        numberOfRooms,
        paymentStatus,
        paidAmount: paidAmountNum,
        bookingRoute,
        guestType,
        guestLevel,
        // a stay that started before today's date (booked after midnight) is a Late Check-In
        checkInStatus: !(holdPending === true || holdPending === 1 || ['1', 'true'].includes(String(holdPending || '').toLowerCase()))
          && moment(String(daterange || '').split(' to ')[0].trim(), 'MMM DD, YYYY').isBefore(moment(), 'day') ? 0 : checkInStatus,
        checkOutStatus,
        holdPending,
        remarks,
        agencyId,
        agencyPayer: (bookingRoute === 'agency' && agencyPayer) ? agencyPayer : null,
        channelBookingId: channelBookingIdValue,
        breakfastAdultQty,
        breakfastAdultPrice,
        breakfastAdultId,
        breakfastKidQty,
        breakfastKidPrice,
        breakfastKidId,
        breakfastIndividual,
        breakfastExtraPerRoom,
        breakfastExtraAdultPrice,
        breakfastExtraKidPrice,
        extraBedPerRoom,
        extraBedPrice,
        pickupServiceId,
        pickupPrice,
        dropoffServiceId,
        dropoffPrice,
        flightNumber,
        dropoffFlightNumber,
        passengerCount,
        discount: totalDiscountNum, // Pass combined discount (seniorPwdDiscount + discount)
        discountRemarks: discountRemarks && String(discountRemarks).trim() !== '' ? String(discountRemarks).trim() : null,
        seniorPwdDiscountPercent, // Pass percentage for storage
        seniorPwdRoomCount,       // Number of rooms with Senior/PWD discount
        consolidatedBilling,
        perRoomDiscounts,
        lateCheckoutFee,
        isContractedRate: isContractedRate == 1 || isContractedRate === 'true' || isContractedRate === true,
        encodedBy,
        date,
        isDirectReservation: directReservationFlag === 'true',
        existingGroupId: existingGroupId ? parseInt(existingGroupId, 10) : null, // Pass existing group ID if joining
        paymentMethod,
        propertyId: req.propertyId
      });

      return res.json(result);
    } catch (error) {
      console.error('❌ Error in addGroupBooking:', error);
      return res.status(500).json({ success: false, message: error.message || 'Error inserting group booking' });
    }
  }

  // Get group info for joining existing group
  static async getGroupInfo(req, res) {
    try {
      const { groupId } = req.params;

      if (!groupId) {
        return res.status(400).json({
          success: false,
          message: 'Group ID is required'
        });
      }

      const groupInfo = await BookingModel.getGroupInfo(groupId, req.propertyId);

      if (!groupInfo) {
        return res.status(404).json({
          success: false,
          message: 'Group not found'
        });
      }

      res.json({
        success: true,
        data: groupInfo
      });
    } catch (error) {
      console.error('Error fetching group info:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Error fetching group information'
      });
    }
  }

  // Get edit group booking details
  static async getEditGroupBooking(req, res) {
    try {
      const { groupBookingId } = req.params;

      if (!groupBookingId) {
        return res.status(400).json({
          success: false,
          message: 'Group booking ID is required'
        });
      }

      const groupBookingDetails = await BookingModel.getEditGroupBookingDetails(groupBookingId, req.propertyId);

      if (!groupBookingDetails) {
        return res.status(404).json({
          success: false,
          message: 'Group booking not found'
        });
      }

      res.json({
        success: true,
        booking: groupBookingDetails
      });

    } catch (error) {
      console.error('Error fetching edit group booking details:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching group booking details'
      });
    }
  }

  // Update group booking
  static async updateGroupBooking(req, res) {
    try {
      await BookingModel.fillBreakfastServiceIds(req.body);
      const {
        groupBookingId,
        selectedRooms,
        selectedRoomPrice,
        qty,
        daterange,
        groupName,
        groupContact,
        numberOfRooms,
        paidAmount,
        bookingRoute,
        guestType,
        guestLevel,
        checkInStatus,
        checkOutStatus,
        holdPending,
        remarks,
        agencyId,
        agencyPayer,
        channelBookingId,
        breakfastAdultQty,
        breakfastAdultPrice,
        breakfastAdultId,
        breakfastKidQty,
        breakfastKidPrice,
        breakfastKidId,
        breakfastIndividual: breakfastIndividualValue,
        breakfastExtraPerRoom,
        breakfastExtraAdultPrice,
        breakfastExtraKidPrice,
        pickupServiceId,
        pickupPrice,
        dropoffServiceId,
        dropoffPrice,
        discount,
        seniorPwdDiscount = 0, // Senior/PWD discount amount
        seniorPwdDiscountPercent = 0, // Senior/PWD discount percentage
        seniorPwdRoomCount = 0, // Number of rooms with Senior/PWD discount
        individualBilling: individualBillingValue,
        perRoomDiscounts,
        lateCheckoutFee = 0,
        isContractedRate,
        individualBookingDates = null, // Individual booking dates if they differ from main date range
        paymentMethod   // Mode of Payment of an amount added in the edit (checked in the model, falls back to cash)
      } = req.body;

      if (!groupBookingId) {
        return res.status(400).json({
          success: false,
          message: 'Group booking ID is required'
        });
      }

      const encodedBy = req.user?.userId;
      if (!encodedBy) {
        return res.status(400).json({
          success: false,
          message: 'User is not logged in'
        });
      }

      {
        const ooo = await BookingModel.findOutOfOrderRoom({ roomIds: String(selectedRooms || '').split(','), propertyId: req.propertyId, excludeGroupId: parseInt(groupBookingId, 10) || null });
        if (ooo) return res.status(409).json({ success: false, message: ooo.message || `Room ${ooo.roomNumber} is ${ooo.label || 'Out of order'}, so it cannot be booked. Set it to Available in Rooms first.` });
      }

      // Convert individual service flag (only for Breakfast)
      const breakfastIndividual = breakfastIndividualValue === 'on';

      // Compute payment status based on paidAmount and recomputed total (rooms + services - discount)
      const paidAmountNum = parseFloat(paidAmount) || 0;
      const seniorPwdDiscountNum = parseFloat(seniorPwdDiscount) || 0;
      const discountNum = parseFloat(discount) || 0;
      const totalDiscountNum = seniorPwdDiscountNum + discountNum; // Combine both discounts
      const roomPrices = (selectedRoomPrice || '').split('|').filter(p => p.trim() !== '').map(p => parseFloat(p.replace(/,/g, '')) || 0);
      const totalRoomPrice = roomPrices.reduce((sum, price) => sum + price, 0) * (parseInt(qty, 10) || 0);
      // Breakfast: with the extras sent (like Add Group Booking) only the extras above 2 per room are charged; otherwise the old way
      const bfExtraSent = breakfastExtraPerRoom !== undefined && breakfastExtraPerRoom !== null && breakfastExtraPerRoom !== '';
      const bfEx = BookingModel.groupBreakfastExtras(breakfastExtraPerRoom, breakfastExtraAdultPrice, breakfastExtraKidPrice);
      const breakfastCharge = bfExtraSent
        ? (bfEx.adultTotal + bfEx.kidTotal)
        : ((parseFloat(breakfastAdultQty) * parseFloat(breakfastAdultPrice) || 0) + (parseFloat(breakfastKidQty) * parseFloat(breakfastKidPrice) || 0));
      const servicesTotal = breakfastCharge
        + (parseFloat(pickupPrice) || 0)
        + (parseFloat(dropoffPrice) || 0);
      const lateCheckoutFeeNum = parseFloat(lateCheckoutFee) || 0;
      const totalAmount = totalRoomPrice + servicesTotal + lateCheckoutFeeNum - totalDiscountNum;
      let paymentStatus;
      if (paidAmountNum <= 0) paymentStatus = 'unpaid';
      else if (paidAmountNum >= totalAmount) paymentStatus = 'paid';
      else paymentStatus = 'partial';

      const date = new Date();

      const result = await BookingModel.updateGroupBooking({
        groupBookingId,
        selectedRooms,
        selectedRoomPrice,
        qty,
        daterange,
        individualBookingDates,
        groupName,
        groupContact,
        numberOfRooms,
        paymentStatus,
        paidAmount,
        bookingRoute,
        guestType,
        guestLevel,
        checkInStatus,
        checkOutStatus,
        holdPending,
        remarks,
        agencyId,
        agencyPayer,
        channelBookingId,
        breakfastAdultQty,
        breakfastAdultPrice,
        breakfastAdultId,
        breakfastKidQty,
        breakfastKidPrice,
        breakfastKidId,
        breakfastIndividual,
        breakfastExtraPerRoom,
        breakfastExtraAdultPrice,
        breakfastExtraKidPrice,
        pickupServiceId,
        pickupPrice,
        dropoffServiceId,
        dropoffPrice,
        discount: totalDiscountNum, // Pass combined discount (seniorPwdDiscount + discount)
        seniorPwdDiscountPercent, // Pass percentage for storage
        seniorPwdRoomCount,       // Number of rooms with Senior/PWD discount
        perRoomDiscounts,
        consolidatedBilling: individualBillingValue !== 'on', // Inverted logic: unchecked = consolidated
        lateCheckoutFee: lateCheckoutFeeNum,
        isContractedRate: isContractedRate == 1 || isContractedRate === 'true' || isContractedRate === true,
        encodedBy,
        date,
        paymentMethod,
        propertyId: req.propertyId
      });


      return res.json(result);

    } catch (error) {
      console.error('Error updating group booking:', error);
      return res.status(500).json({
        success: false,
        message: error.message || 'Error updating group booking'
      });
    }
  }

  // Get group booking data
  static async getGroupBookingData(req, res) {
    try {
      const filter = req.query.filter || 'all';
      const dateFrom = req.query.dateFrom;
      const dateTo = req.query.dateTo;
      const groupId = req.query.groupId || req.query.highlight || null;

      const groupBookingData = await BookingModel.getGroupBookingData(filter, dateFrom, dateTo, groupId, req.propertyId);

      res.json(groupBookingData);

    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ 
        error: "Database error" 
      });
    }
  }

  // Get group booking details
  static async getGroupBookingDetails(req, res) {
    try {
      const { groupId } = req.params;

      if (!groupId) {
        return res.status(400).json({ 
          error: "Group ID is required" 
        });
      }

      const details = await BookingModel.getGroupBookingDetails(groupId, req.propertyId);

      if (!details || !details.bookingDetails || details.bookingDetails.length === 0) {
        return res.status(404).json({ 
          error: "No individual bookings found for this group." 
        });
      }

      res.json(details);

    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ 
        error: "Internal Server Error" 
      });
    }
  }

  // Get group billing details
  static async getGroupBillingDetails(req, res) {
    try {
      const { groupId } = req.params;

      if (!groupId) {
        return res.status(400).json({ 
          error: "Group ID is required" 
        });
      }

      const billingDetails = await BookingModel.getGroupBillingDetails(groupId, req.propertyId);

      if (!billingDetails.roomBillingDetails.length && !billingDetails.serviceBillingDetails.length) {
        return res.status(404).json({ 
          error: "No billing records found for this group." 
        });
      }

      res.json(billingDetails);

    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ 
        error: "Database error" 
      });
    }
  }

  // Check group payment status
  static async checkGroupPaymentStatus(req, res) {
    try {
      const { groupId } = req.params;

      if (!groupId) {
        return res.status(400).json({ 
          error: "Group ID is required" 
        });
      }

      const paymentStatus = await BookingModel.checkGroupPaymentStatus(groupId, req.propertyId);

      res.json({ 
        allPaid: paymentStatus.allPaid 
      });

    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ 
        error: "Database error" 
      });
    }
  }

  // Process group payment
  static async groupPayment(req, res) {
    try {
      const { bookingIDs, amountPaid, paymentMethod, paymentNotes } = req.body;
      const encodedBy = req.user.userId;
      const PAY_METHODS = ['cash', 'bank_transfer', 'credit_card', 'korean_bank', 'agoda', 'expedia'];

      if (!bookingIDs || !(parseFloat(amountPaid) > 0) || !PAY_METHODS.includes(String(paymentMethod || '').toLowerCase())) {
        return res.status(400).json({
          success: false,
          error: "Invalid payment data.",
          message: "Enter an amount above 0 and pick how the guest pays."
        });
      }

      {
        const frozen = await require('../helpers/overdueRooms').frozenBy(Array.isArray(bookingIDs) ? bookingIDs : String(bookingIDs).split(','));
        if (frozen) return res.status(409).json({ success: false, error: frozen, message: frozen });
      }

      const result = await BookingModel.groupPayment({
        bookingIDs,
        amountPaid,
        paymentMethod: String(paymentMethod).toLowerCase(),
        paymentNotes,
        encodedBy,
        propertyId: req.propertyId
      });

      // what was really recorded (capped at what the group owes)
      res.json({
        success: true,
        applied: result.applied,
        unused: result.unused,
        message: result.message
      });

    } catch (error) {
      console.error("Transaction Error:", error);
      res.status(500).json({ 
        error: "Transaction failed. Payment not processed." 
      });
    }
  }

  // Get all bookings
  static async getBookings(req, res) {
    try {
      const bookings = await BookingModel.getBookings(req.propertyId);
      res.json(bookings);

    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ 
        error: "Database error" 
      });
    }
  }

  // Get all rooms
  static async getRooms(req, res) {
    try {
      const rooms = await BookingModel.getRooms(req.propertyId);
      res.json(rooms);

    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ 
        error: "Database error while fetching rooms" 
      });
    }
  }

  // Cancel booking
  static async cancelBooking(req, res) {
    try {
      const { bookingId, reason, manualRefund, manualCancellationFee } = req.body;
      const encodedBy = req.user.userId;

      if (!bookingId || !encodedBy) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing booking ID or user session.' 
        });
      }

      const parsedRefund = parseFloat(manualRefund);
      if (!Number.isFinite(parsedRefund) || parsedRefund < 0) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid refund amount.'
        });
      }

      const parsedFee = parseFloat(manualCancellationFee);
      if (!Number.isFinite(parsedFee) || parsedFee < 0) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid cancellation fee.'
        });
      }

      const result = await BookingModel.cancelBooking({
        bookingId,
        reason,
        manualRefund: parsedRefund,
        manualCancellationFee: parsedFee,
        encodedBy,
        propertyId: req.propertyId
      });



      res.json({ 
        success: true, 
        message: 'Booking cancelled successfully.' 
      });

    } catch (error) {
      console.error("Cancellation error:", error);
      
      if (error.message === 'Booking not found.') {
        return res.status(404).json({ 
          success: false, 
          message: 'Booking not found.' 
        });
      }
      
      if (/^(Refund|Cancellation fee|Only a pending booking) /.test(String(error.message))) {
        return res.status(400).json({ success: false, message: error.message });
      }

      if (error.message === 'Billing not found.') {
        return res.status(404).json({ 
          success: false, 
          message: 'Billing not found.' 
        });
      }

      res.status(500).json({
        success: false,
        message: 'Failed to cancel booking.'
      });
    }
  }

  // Admin-only soft delete of an already checked-out booking (ACTIVE = 0).
  static async deleteCheckedOutBooking(req, res) {
    try {
      if (Number(req.user?.PERMISSIONS) !== 1) {
        return res.status(403).json({ success: false, message: 'Access denied. Admin only.' });
      }

      const { bookingId } = req.body;
      if (!bookingId) {
        return res.status(400).json({ success: false, message: 'bookingId is required.' });
      }

      const result = await BookingModel.softDeleteCheckedOutBooking(bookingId, req.propertyId);
      return res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      console.error('Delete checked-out booking error:', error);
      return res.status(500).json({ success: false, message: 'Failed to delete booking.' });
    }
  }

  // Set booking to maintenance
  static async setBookingMaintenance(req, res) {
    try {
      const { bookingId, reason, guestName } = req.body;
      const encodedBy = req.user?.userId;

      if (!bookingId || !encodedBy) {
        return res.status(400).json({
          success: false,
          message: 'Missing booking ID or user session.'
        });
      }

      const result = await BookingModel.setBookingMaintenance({
        bookingId,
        reason,
        guestName,
        encodedBy,
        propertyId: req.propertyId
      });

      res.json({
        success: true,
        message: result.message,
        guestName: result.guestName
      });
    } catch (error) {
      console.error('Set maintenance error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to set booking to Maintenance.'
      });
    }
  }

  // Reopen maintenance booking
  static async reopenMaintenanceBooking(req, res) {
    try {
      const { bookingId, guestName, bookingStatus } = req.body;
      const encodedBy = req.user?.userId;

      if (!bookingId || !encodedBy) {
        return res.status(400).json({
          success: false,
          message: 'Missing booking ID or user session.'
        });
      }

      const result = await BookingModel.reopenMaintenanceBooking({
        bookingId,
        encodedBy,
        guestName,
        bookingStatus,
        propertyId: req.propertyId
      });

      res.json({
        success: true,
        message: result.message,
        guestName: result.guestName,
        bookingStatus: result.bookingStatus,
        usedFallback: result.usedFallback
      });
    } catch (error) {
      console.error('Reopen maintenance error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to reopen maintenance booking.'
      });
    }
  }

  // Complete maintenance — remove schedule from calendar (no restore)
  static async completeMaintenanceBooking(req, res) {
    try {
      const { bookingId } = req.body;
      const encodedBy = req.user?.userId;

      if (!bookingId || !encodedBy) {
        return res.status(400).json({
          success: false,
          message: 'Missing booking ID or user session.'
        });
      }

      const result = await BookingModel.completeMaintenanceBooking({
        bookingId,
        encodedBy,
        propertyId: req.propertyId
      });

      res.json({
        success: true,
        message: result.message
      });
    } catch (error) {
      console.error('Complete maintenance error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to complete maintenance.'
      });
    }
  }

  // Cancel group booking
  static async cancelGroupBooking(req, res) {
    try {
      const { groupId, reason, cancellationFee } = req.body;
      let bookingIds = [];
      if (Array.isArray(req.body.bookingIds)) {
        bookingIds = req.body.bookingIds;
      } else if (req.body.bookingIds) {
        bookingIds = [req.body.bookingIds];
      }
      bookingIds = bookingIds.map(id => parseInt(id, 10)).filter(id => !Number.isNaN(id));

      const encodedBy = req.user.userId;

      if (!groupId || !encodedBy || !bookingIds.length) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing group ID, selected bookings, or user session.' 
        });
      }

      const result = await BookingModel.cancelGroupBooking({
        groupId,
        reason,
        cancellationFee,
        encodedBy,
        bookingIds,
        propertyId: req.propertyId
      });

      res.json({ 
        success: true, 
        message: 'Selected bookings cancelled successfully.' 
      });

    } catch (error) {
      console.error("Group cancellation error:", error);
      
      if (error.message === 'Group booking not found.') {
        return res.status(404).json({ 
          success: false, 
          message: 'Group booking not found.' 
        });
      }
      
      if (String(error.message).startsWith('Cancellation fee cannot exceed')) {
        return res.status(400).json({ success: false, message: error.message });
      }

      if (error.message === 'Group has active bookings.') {
        return res.status(400).json({ 
          success: false, 
          message: 'Cannot cancel group booking with active check-ins.' 
        });
      }

      res.status(500).json({ 
        success: false, 
        message: 'Failed to cancel group booking.' 
      });
    }
  }

  // POST /booking/cancel_preview - what cancelling these rooms of a group does to the bill and what is refunded
  static async cancelPreview(req, res) {
    try {
      const ids = [].concat(req.body.bookingIds || []).map((x) => parseInt(x, 10)).filter((x) => x > 0);
      if (!ids.length) return res.status(400).json({ success: false, message: 'No room selected.' });
      const rows = await queryDb(
        'SELECT IDNo FROM booking WHERE IDNo IN (?) AND PROPERTY_ID = ? AND ACTIVE = 1 AND GROUP_BOOKING_ID IS NOT NULL', [ids, req.propertyId]);
      if (rows.length !== ids.length) return res.json({ success: true, isGroup: false });
      const plan = await GroupRoomPayment.cancelPlan(ids, req.body.fee);
      res.json({ success: true, isGroup: true, worth: plan.worth, fee: plan.fee, refund: plan.refund, oneBill: plan.group, rooms: plan.rooms });
    } catch (error) {
      console.error('Cancel preview error:', error);
      res.status(500).json({ success: false, message: 'Could not work out the refund.' });
    }
  }

  // Get paid amounts for multiple bookings (used by group cancel UI)
  static async getBookingsPaidAmounts(req, res) {
    try {
      const { bookingIds } = req.body;
      if (!Array.isArray(bookingIds) || bookingIds.length === 0) {
        return res.json({ paidAmounts: {} });
      }

      const parsedIds = bookingIds
        .map(id => parseInt(id, 10))
        .filter(id => !Number.isNaN(id));

      if (!parsedIds.length) {
        return res.json({ paidAmounts: {} });
      }

      const paidAmounts = await BookingModel.getBookingsPaidAmounts(parsedIds);
      // one-bill group: the money sits on the main booking, so show each room its own share of it
      for (const id of parsedIds) {
        const bill = await GroupRoomPayment.roomBill(id);
        if (bill.isMaster && bill.own && !bill.own.cancelled) paidAmounts[id] = bill.own.paid;
      }
      return res.json({ paidAmounts });
    } catch (error) {
      console.error('Error getting paid amounts:', error);
      return res.status(500).json({ paidAmounts: {} });
    }
  }

  // Get booking summary for Telegram bot
  static async getBookingSummary(req, res) {
    try {
      const summary = await BookingModel.getBookingSummary();
      res.json(summary);

    } catch (error) {
      console.error('Error fetching booking summary:', error);
      res.status(500).json({ 
        error: 'Failed to fetch booking summary' 
      });
    }
  }

  // Navbar global search (guest / room / confirmation number) - active property only.
  static async globalSearch(req, res) {
    try {
      const results = await BookingModel.globalSearch(req.query.q, req.propertyId);
      res.json({ success: true, results });
    } catch (error) {
      console.error('Global search error:', error);
      res.status(500).json({ success: false, results: [] });
    }
  }

  // Get all agencies
  static async getAgency(req, res) {
    try {
      const agencies = await BookingModel.getAgency(req.propertyId);
      res.json(agencies);

    } catch (error) {
      console.error("Database error:", error);
      res.status(500).json({ 
        error: "Server error" 
      });
    }
  }

  // Generate invoice PDF
  static async generateInvoice(req, res) {
    try {
      const { bookingId } = req.params;
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
      } : null;

      if (!bookingId) {
        return res.status(400).json({ 
          error: "Booking ID is required" 
        });
      }

      const invoiceData = await BookingModel.generateInvoice({ bookingId, user, propertyId: req.propertyId });
      
      // Use confirmation number for filename (same as voucher)
      const filename = `invoice-${invoiceData.confirmationNumber}.pdf`;
      
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename=${filename}`,
        'Content-Length': invoiceData.pdfBuffer.length
      });
      res.send(invoiceData.pdfBuffer);

    } catch (error) {
      console.error('❌ Error generating invoice PDF:', error);
      
      if (error.message === 'Booking not found') {
        return res.status(404).send('Booking not found');
      }

      res.status(500).send('Internal Server Error');
    }
  }

  // Generate voucher PDF
  static async generateVoucher(req, res) {
    try {
      const data = req.body;
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
      } : { FULLNAME: 'System User' };

      // If bookingId is provided instead of full voucher data, fetch it from database
      if (!data.voucherNo && data.bookingId) {
        const voucherData = await BookingModel.getVoucherData(data.bookingId, req.propertyId);
        // a room line of the bill is named after the room type ("1 Queen VIP", "King Bedroom"...): it is the room, not a service
        const roomTypeLower = String((voucherData && voucherData.roomType) || '').trim().toLowerCase();
        
        if (!voucherData) {
          return res.status(404).send('Booking not found');
        }

        // Generate PDF using the same method as manual download
        const { chromium } = require('playwright');
        const path = require('path');
        const ejs = require('ejs');
        const fs = require('fs').promises;

        // Render EJS template
        const templatePath = path.join(__dirname, '../views/booking/pdf/booking_voucher.ejs');
        const templateContent = await fs.readFile(templatePath, 'utf-8');
        
        // Get voucher number
        const voucherNo = voucherData.confirmationNumber || data.bookingId;
        
        // Get billing data for totals FIRST - we'll get breakfast/pickup/dropoff from here
        console.log('🔍 [VOUCHER] Fetching billing data for bookingId:', data.bookingId);
        const billingData = await BookingModel.getBilling(data.bookingId, req.propertyId);
        
        if (!billingData) {
          console.error('❌ [VOUCHER] Billing data not found for bookingId:', data.bookingId);
          return res.status(404).send('Billing data not found');
        }
        
        console.log('📊 [VOUCHER] Billing data received:', {
          subTotal: billingData.subTotal,
          reservationFee: billingData.reservationFee,
          discountAmount: billingData.discountAmount,
          itemsCount: billingData.items ? billingData.items.length : 0,
          items: billingData.items ? billingData.items.map(item => ({
            description: item.description,
            basePrice: item.basePrice,
            qty: item.qty,
            subTotal: item.subTotal,
            serviceId: item.serviceId
          })) : []
        });
        
        // Get breakfast, pickup, and dropoff from billingData.items (more reliable than getVoucherData query)
        let breakfastAdult = 0;
        let breakfastKid = 0;
        let pickup = 0;
        let dropoff = 0;
        let otherServices = []; // Collect other services for remarks
        let extraBfQty = 0, extraBfTotal = 0; // extra breakfast (above the 2 included in the rate)
        let extraBfAdultQty = 0, extraBfAdultTotal = 0, extraBfKidQty = 0, extraBfKidTotal = 0;
        
        if (billingData && billingData.items && Array.isArray(billingData.items)) {
          console.log('🍳 [VOUCHER] Processing billing items for services:', billingData.items.map(item => ({
            description: item.description,
            basePrice: item.basePrice,
            qty: item.qty,
            subTotal: item.subTotal,
            serviceId: item.serviceId
          })));
          
          // Find breakfast, pickup, dropoff, and other services from items
          billingData.items.forEach(item => {
            const desc = (item.description || '').toLowerCase();
            const serviceId = item.serviceId;
            const itemDescription = item.description || '';
            
            // Extra breakfast (above the 2 included in the rate): charged, not part of the guests of the Breakfast List
            if (desc.startsWith('extra breakfast')) {
              extraBfQty += parseInt(item.qty) || 0;
              extraBfTotal += parseFloat(item.subTotal) || 0;
              if (desc.includes('kid')) {
                extraBfKidQty += parseInt(item.qty) || 0;
                extraBfKidTotal += parseFloat(item.subTotal) || 0;
              } else {
                extraBfAdultQty += parseInt(item.qty) || 0;
                extraBfAdultTotal += parseFloat(item.subTotal) || 0;
              }
            }
            // Breakfast - check description (case insensitive)
            else if (desc.includes('breakfast') && desc.includes('adult')) {
              breakfastAdult = parseInt(item.qty) || 0;
              console.log('🍳 Found breakfast adult:', breakfastAdult, 'qty:', item.qty, 'from item:', itemDescription, 'serviceId:', serviceId);
            }
            // Check for Kid/Kids breakfast
            else if (desc.includes('breakfast') && (desc.includes('kid') || desc.includes('kids') || desc.includes('child'))) {
              breakfastKid = parseInt(item.qty) || 0;
              console.log('🍳 Found breakfast kid:', breakfastKid, 'qty:', item.qty, 'from item:', itemDescription, 'serviceId:', serviceId);
            }
            // Pickup (Service ID 90 or description contains pick-up)
            else if (serviceId === 90 || desc.includes('pick-up') || desc.includes('pickup') || desc.includes('pick up')) {
              pickup = parseFloat(item.subTotal) || parseFloat(item.basePrice) || 0;
            }
            // Dropoff (Service ID 91 or description contains drop-off)
            else if (serviceId === 91 || desc.includes('drop-off') || desc.includes('dropoff') || desc.includes('drop off')) {
              dropoff = parseFloat(item.subTotal) || parseFloat(item.basePrice) || 0;
            }
            // Late checkout (Service ID 72) - skip, handled separately
            else if (serviceId === 72 || desc.includes('late checkout') || desc.includes('late check-out')) {
              // Skip late checkout - handled separately
            }
            // Room items - ONLY if explicitly room-related AND no serviceId
            // Must match: bedroom, room, suite, or room type names, AND no serviceId
            else if (!item.serviceId && (
              (roomTypeLower !== '' && desc === roomTypeLower) ||
              desc.includes('bedroom') || 
              desc.includes('single bedroom') ||
              desc.includes('double bedroom') ||
              desc.includes('twin bedroom') ||
              desc.includes('deluxe bedroom') ||
              desc.includes('suite') ||
              (desc.includes('room') && (desc.includes('single') || desc.includes('double') || desc.includes('twin') || desc.includes('deluxe')))
            )) {
              // This is a room item - skip (handled in roomCharges)
              console.log('🏠 [VOUCHER] Skipping room item:', itemDescription);
            }
            // Skip "Unassigned Room" - this is not a service, just room status
            else if (desc.includes('unassigned room') || desc.includes('unassigned') || desc === 'no room assigned') {
              // Skip unassigned room - this is just room status, not a service
              console.log('🏠 [VOUCHER] Skipping unassigned room status:', itemDescription);
            }
            // Extended stay - skip
            else if (desc.includes('extended') || desc.includes('extension')) {
              // Skip extended stay
            }
            // Cancellation - skip
            else if (desc.includes('cancellation')) {
              // Skip cancellation fee
            }
            // Other services - collect for remarks (everything else is a service)
            else if (itemDescription && itemDescription.trim()) {
              const serviceName = itemDescription.trim();
              const serviceQty = parseInt(item.qty) || 1;
              otherServices.push({
                name: serviceName,
                qty: serviceQty,
                price: parseFloat(item.subTotal) || ((parseFloat(item.basePrice) || 0) * serviceQty) || 0
              });
              console.log('📦 [VOUCHER] Found other service:', serviceName, 'qty:', serviceQty, 'serviceId:', serviceId);
            }
          });
        }
        
        // Fallback: try from voucherData if still 0
        if (breakfastAdult === 0) {
          breakfastAdult = parseInt(voucherData.breakfastAdultQty) || 0;
        }
        if (breakfastKid === 0) {
          breakfastKid = parseInt(voucherData.breakfastKidQty) || 0;
        }
        if (pickup === 0) {
          pickup = parseFloat(voucherData.pickupPrice) || 0;
        }
        if (dropoff === 0) {
          dropoff = parseFloat(voucherData.dropoffPrice) || 0;
        }
        
        const lateCheckoutFee = parseFloat(voucherData.lateCheckoutFee) || 0;
        
        console.log('🍳🚗 [VOUCHER] Service values:', {
          breakfastAdult_from_voucher: voucherData.breakfastAdultQty,
          breakfastKid_from_voucher: voucherData.breakfastKidQty,
          breakfastAdult: breakfastAdult,
          breakfastKid: breakfastKid,
          pickupPrice_raw: voucherData.pickupPrice,
          dropoffPrice_raw: voucherData.dropoffPrice,
          pickup: pickup,
          dropoff: dropoff,
          totalPax: breakfastAdult + breakfastKid,
          willShowBreakfast: (breakfastAdult + breakfastKid) > 0,
          willShowPickup: pickup > 0,
          willShowDropoff: dropoff > 0
        });
        
        // Calculate total from billing data
        const subTotal = billingData.subTotal || 0;
        const reservationFee = billingData.reservationFee || 0;
        const discountAmount = billingData.discountAmount || 0;
        
        // Use roomCharges if provided, otherwise calculate from billingData items
        let roomCharges = 0;
        if (data.roomCharges !== undefined && data.roomCharges !== null && data.roomCharges !== '') {
          roomCharges = parseFloat(data.roomCharges.toString().replace(/[,\s₱₹$]/g, '')) || 0;
          console.log('💰 [VOUCHER] Using roomCharges from form data:', roomCharges);
        } else {
          console.log('🔍 [VOUCHER] Calculating roomCharges from billingData items...');
          // Calculate room charges from billingData items (room items only, excluding extensions)
          if (billingData.items && Array.isArray(billingData.items)) {
            // Sum all room items - ONLY items that are explicitly room-related
            // Must have room-related description AND no serviceId
            const roomItems = billingData.items.filter(item => {
              if (!item.description) return false;
              const desc = item.description.toLowerCase();
              // Must be room-related AND no serviceId
              const isRoomItem = !item.serviceId && (
                (roomTypeLower !== '' && desc === roomTypeLower) ||
              desc.includes('bedroom') || 
                desc.includes('single bedroom') ||
                desc.includes('double bedroom') ||
                desc.includes('twin bedroom') ||
                desc.includes('deluxe bedroom') ||
                desc.includes('suite') ||
                (desc.includes('room') && (desc.includes('single') || desc.includes('double') || desc.includes('twin') || desc.includes('deluxe')))
              );
              return isRoomItem;
            });
            console.log('🏠 [VOUCHER] Filtered room items:', roomItems.map(item => ({
              description: item.description,
              basePrice: item.basePrice,
              qty: item.qty,
              subTotal: item.subTotal
            })));
            roomCharges = roomItems.reduce((sum, item) => sum + (item.subTotal || 0), 0);
            console.log('💰 [VOUCHER] Room charges from items:', roomCharges);
            
            // If still 0, try to get from first room item or calculate from basePrice * qty
            if (roomCharges === 0 && roomItems.length > 0) {
              const firstRoom = roomItems[0];
              roomCharges = (firstRoom.basePrice || 0) * (firstRoom.qty || 0);
              console.log('💰 [VOUCHER] Calculated from first room item:', roomCharges, '(basePrice:', firstRoom.basePrice, 'x qty:', firstRoom.qty, ')');
            }
          }
          
          // Fallback: query directly from billing table
          if (roomCharges === 0) {
            console.log('🔍 [VOUCHER] Room charges still 0, querying billing table...');
            const { queryDatabasePromise } = require('../config/database');
            const roomChargesQuery = `
              SELECT COALESCE(SUM(ROOM_CHARGE * QTY), 0) AS roomCharges
              FROM billing
              WHERE BOOKING_ID = ? AND ACTIVE = 1
            `;
            const roomChargesResult = await queryDatabasePromise(roomChargesQuery, [data.bookingId]);
            roomCharges = parseFloat(roomChargesResult?.[0]?.roomCharges || 0);
            console.log('💰 [VOUCHER] Room charges from billing table query:', roomCharges);
            console.log('📊 [VOUCHER] Query result:', roomChargesResult);
          }
        }
        
        // Use servicesTotal if provided, otherwise calculate from billingData items
        let servicesTotal = 0;
        if (data.servicesTotal !== undefined && data.servicesTotal !== null && data.servicesTotal !== '') {
          servicesTotal = parseFloat(data.servicesTotal.toString().replace(/[,\s₱₹$]/g, '')) || 0;
          console.log('🛎️ [VOUCHER] Using servicesTotal from form data:', servicesTotal);
        } else {
          console.log('🔍 [VOUCHER] Calculating servicesTotal from billingData items...');
          // Calculate services total from billingData items
          // Services = everything that's NOT a room item, extended stay, or cancellation
          if (billingData.items && Array.isArray(billingData.items)) {
            const serviceItems = billingData.items.filter(item => {
              if (!item.description) return false;
              const desc = (item.description || '').toLowerCase();
              
              // Exclude room items (must be explicitly room-related AND no serviceId)
              const isRoomItem = !item.serviceId && (
                (roomTypeLower !== '' && desc === roomTypeLower) ||
              desc.includes('bedroom') || 
                desc.includes('single bedroom') ||
                desc.includes('double bedroom') ||
                desc.includes('twin bedroom') ||
                desc.includes('deluxe bedroom') ||
                desc.includes('suite') ||
                (desc.includes('room') && (desc.includes('single') || desc.includes('double') || desc.includes('twin') || desc.includes('deluxe')))
              );
              
              // Exclude "Unassigned Room" - this is not a service, just room status
              const isUnassignedRoom = desc.includes('unassigned room') || desc.includes('unassigned') || desc === 'no room assigned';
              
              // Exclude extended stay and cancellation
              const isExcluded = desc.includes('extended') || desc.includes('extension') || desc.includes('cancellation');
              
              // Everything else is a service
              return !isRoomItem && !isUnassignedRoom && !isExcluded;
            });
            console.log('🛎️ [VOUCHER] Filtered service items:', serviceItems.map(item => ({
              description: item.description,
              serviceId: item.serviceId,
              subTotal: item.subTotal
            })));
            servicesTotal = serviceItems.reduce((sum, item) => sum + (item.subTotal || 0), 0);
            console.log('🛎️ [VOUCHER] Services total from items:', servicesTotal);
          }
          
          // Fallback: query directly from booking_service table
          if (servicesTotal === 0) {
            console.log('🔍 [VOUCHER] Services total still 0, querying booking_service table...');
            const { queryDatabasePromise } = require('../config/database');
            const servicesTotalQuery = `
              SELECT COALESCE(SUM(TOTAL_COST), 0) AS servicesTotal
              FROM booking_service
              WHERE BOOKING_ID = ? 
                AND ACTIVE = 1
                AND SERVICE_ID != 72
            `;
            const servicesTotalResult = await queryDatabasePromise(servicesTotalQuery, [data.bookingId]);
            servicesTotal = parseFloat(servicesTotalResult?.[0]?.servicesTotal || 0);
            console.log('🛎️ [VOUCHER] Services total from booking_service table query:', servicesTotal);
            console.log('📊 [VOUCHER] Query result:', servicesTotalResult);
          }
        }
        
        console.log('✅ [VOUCHER] Final values:', {
          roomCharges,
          servicesTotal,
          subTotal,
          reservationFee,
          discountAmount,
          total: subTotal + reservationFee - discountAmount
        });
        
        // Total amount
        const total = subTotal + reservationFee - discountAmount;
        
        // Use paidAmount if provided from form data, otherwise use voucherData (ensure non-negative)
        let paidAmount = 0;
        if (data.paidAmount !== undefined && data.paidAmount !== null && data.paidAmount !== '') {
          paidAmount = Math.max(0, parseFloat(data.paidAmount.toString().replace(/[,\s₱₹$]/g, '')) || 0);
        } else {
          paidAmount = Math.max(0, parseFloat(voucherData.paidAmount) || 0);
        }
        
        // Calculate balance
        const balance = Math.max(0, total - paidAmount);

        // Format remarks - template will automatically add:
        // - "Room Accommodation" (if not already in remarks)
        // - Breakfast info (if breakfastAdult + breakfastKid > 0)
        // - "With Pick-Up" (if pickup > 0)
        // - "With Drop-off" (if dropoff > 0)
        // So we just pass the remarks from database as-is
        const formattedRemarks = voucherData.remarks || '';
        
        console.log('📝 [VOUCHER] Remarks and Services:', {
          original: voucherData.remarks,
          formatted: formattedRemarks,
          breakfastAdult,
          breakfastKid,
          pickup,
          dropoff,
          otherServices: otherServices.map(s => `${s.qty}x ${s.name}`),
          pickupPrice: voucherData.pickupPrice,
          dropoffPrice: voucherData.dropoffPrice,
          willShowBreakfast: (breakfastAdult + breakfastKid) > 0,
          willShowPickup: pickup > 0,
          willShowDropoff: dropoff > 0,
          otherServicesCount: otherServices.length
        });

        // Logo of the current property (none for a property without one)
        const imageUrl = await loadPropertyLogoDataUri(req.propertyId);

        // Check if this is a direct reservation (unassigned room)
        const isDirectReservation = voucherData.isDirectReservation === 1 || voucherData.isDirectReservation === '1' || !voucherData.roomNumber;
        
        // Render the HTML
        const html = await ejs.render(templateContent, {
          voucherNo,
          fullname: voucherData.fullname,
          dateFrom: voucherData.dateFrom,
          dateTo: voucherData.dateTo,
          // Use "NO ROOM ASSIGNED" format for unassigned rooms (same as form voucher button)
          roomNumber: isDirectReservation ? 'NO ROOM ASSIGNED' : (voucherData.roomNumber || 'Unassigned'),
          roomType: isDirectReservation ? 'NO ROOM ASSIGNED' : (voucherData.roomType || 'Unassigned'),
          remarks: formattedRemarks, // ✅ Pass formatted remarks (template will add Room Accommodation, Pick-up, Drop-off)
          breakfastAdult,
          breakfastKid,
          pickup,
          dropoff,
          otherServices, // ✅ Pass other services array for template to display
          extraBfQty,
          extraBfTotal,
          extraBfAdultQty,
          extraBfAdultTotal,
          extraBfKidQty,
          extraBfKidTotal,
          reservationFee: voucherData.reservationFee || 0,
          discount: voucherData.discount || 0,
          checkOutStatus: voucherData.checkOutStatus,
          billedNights: voucherData.billedNights,
          lateCheckoutFee,
          total,
          paidAmount,
          balance,
          roomCharges,
          servicesTotal,
          encodedBy: user.FULLNAME,
          imageUrl: imageUrl
        });

        // Generate PDF with playwright
        const browser = await chromium.launch();
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'networkidle' });
        const pdfBuffer = await page.pdf({ 
          format: 'A4',
          printBackground: true,
          margin: { top: '0', bottom: '0', left: '0', right: '0' }
        });
        await browser.close();

        // Send PDF
        // Use confirmation number directly as filename (already contains "UR" for unassigned rooms)
        const filename = `voucher-${voucherNo}.pdf`;
        const download = req.query.download === '1';
        res.set({
          'Content-Type': 'application/pdf',
          'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
          'Content-Length': pdfBuffer.length.toString()
        });
        res.send(pdfBuffer);
        return;
      }

      if (!data || !data.voucherNo) {
        return res.status(400).json({ 
          error: "Voucher data is required" 
        });
      }

      const voucherData = await BookingModel.generateVoucher({ data, user, propertyId: req.propertyId });
      
      // Use confirmation number directly as filename (already contains "UR" for unassigned rooms)
      const filename = `voucher-${data.voucherNo}.pdf`;
      
      const download = req.query.download === '1';
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
        'Content-Length': voucherData.pdfBuffer.length
      });
      res.send(voucherData.pdfBuffer);

    } catch (error) {
      console.error('Voucher Preview Error:', error);
      res.status(500).send('Voucher preview failed.');
    }
  }

  // Room Checker "Quotation" - a standalone printable price quote generated
  // straight from whatever's on screen in the Rate Summary panel, before any
  // actual booking exists. No bookingId/guest involved, unlike the Voucher/
  // Invoice PDFs above - it's the hotel's own quotation letterhead format,
  // with only the date, the King/Queen rate rows, and the preparer changing.
  static async generateRoomCheckerQuotation(req, res) {
    try {
      const {
        checkInDate, checkOutDate, kingQty, queenQty, breakfastTier,
        kingWeekdayRate, kingWeekendRate, kingWeekdayNights, kingWeekendNights,
        queenWeekdayRate, queenWeekendRate, queenWeekdayNights, queenWeekendNights,
        discount, extras,
        nights, extraBedQty, extraBedRate, extraBfAdultQty, extraBfAdultPrice, extraBfKidQty, extraBfKidPrice, lateCheckoutFee
      } = req.body;

      if (!checkInDate || !checkOutDate) {
        return res.status(400).send('Missing check-in/check-out date.');
      }

      const user = req.user ? { FULLNAME: req.user.FULLNAME } : { FULLNAME: 'System User' };

      const buildRow = (bedLabel, qty, weekdayRate, weekendRate, weekdayNights, weekendNights) => {
        const wdRate = parseFloat(weekdayRate) || 0;
        const weRate = parseFloat(weekendRate) || 0;
        const wdNights = parseInt(weekdayNights, 10) || 0;
        const weNights = parseInt(weekendNights, 10) || 0;
        const total = ((wdRate * wdNights) + (weRate * weNights)) * qty;
        return { bedLabel, qty, wdRate, weRate, wdNights, weNights, total };
      };

      const rows = [];
      const kQty = parseInt(kingQty, 10) || 0;
      const qQty = parseInt(queenQty, 10) || 0;
      if (kQty > 0) {
        rows.push(buildRow('KING', kQty, kingWeekdayRate, kingWeekendRate, kingWeekdayNights, kingWeekendNights));
      }
      if (qQty > 0) {
        rows.push(buildRow('QUEEN', qQty, queenWeekdayRate, queenWeekendRate, queenWeekdayNights, queenWeekendNights));
      }

      // the other categories (the VIP ones of Clark Central): [{ name, qty, weekdayRate, weekendRate, weekdayNights, weekendNights }]
      try {
        (JSON.parse(extras || '[]') || []).forEach((x) => {
          const qty = parseInt(x.qty, 10) || 0;
          if (qty > 0) rows.push(buildRow(String(x.name || 'ROOM').toUpperCase(), qty, x.weekdayRate, x.weekendRate, x.weekdayNights, x.weekendNights));
        });
      } catch (e) { /* no extra categories */ }

      if (!rows.length) {
        return res.status(400).send('At least one room is required.');
      }

      // on top of the rooms, as the Room Checker's Summary adds them: extra bed and extra breakfast per night, the late check-out fee once
      const n = Math.max(1, parseInt(nights, 10) || 1);
      const amt = (v) => Math.max(0, parseFloat(v) || 0);
      const cnt = (v) => Math.max(0, parseInt(v, 10) || 0);
      // the extra bed qty is per ROOM: it goes into each room's description and total instead of a line of its own
      const beds = cnt(extraBedQty);
      if (beds > 0) {
        const words = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
        rows.forEach((r) => {
          r.extraBedText = `+ ${words[beds] || beds} (${beds}) EXTRA BED${beds > 1 ? 'S' : ''} EACH ROOM`;
          r.extraBedRate = amt(extraBedRate);
          r.total += beds * amt(extraBedRate) * n * r.qty;
        });
      }
      const addOns = [];
      if (cnt(extraBfAdultQty) > 0) addOns.push({ label: 'EXTRA BREAKFAST (ADULT)', qty: cnt(extraBfAdultQty), unit: 'PAX', rate: amt(extraBfAdultPrice), rateNote: 'PER PAX / NIGHT', total: cnt(extraBfAdultQty) * amt(extraBfAdultPrice) * n });
      if (cnt(extraBfKidQty) > 0) addOns.push({ label: 'EXTRA BREAKFAST (KID)', qty: cnt(extraBfKidQty), unit: 'PAX', rate: amt(extraBfKidPrice), rateNote: 'PER PAX / NIGHT', total: cnt(extraBfKidQty) * amt(extraBfKidPrice) * n });
      if (amt(lateCheckoutFee) > 0) addOns.push({ label: 'LATE CHECK-OUT', qty: 1, unit: '', rate: amt(lateCheckoutFee), rateNote: 'ONE TIME', total: amt(lateCheckoutFee) });

      const subTotal = rows.reduce((sum, r) => sum + r.total, 0) + addOns.reduce((sum, a) => sum + a.total, 0);
      const discountAmount = Math.max(0, parseFloat(discount) || 0);
      const grandTotal = Math.max(0, subTotal - discountAmount);

      const path = require('path');
      const ejs = require('ejs');
      const fs = require('fs').promises;
      const { chromium } = require('playwright');

      const imageUrl = await loadPropertyLogoDataUri(req.propertyId);

      const templatePath = path.join(__dirname, '../views/booking/pdf/room_checker_quotation.ejs');
      const templateContent = await fs.readFile(templatePath, 'utf-8');

      const html = await ejs.render(templateContent, {
        imageUrl,
        ...(await loadPropertyInfo(req.propertyId)),   // hotelName, isMainProperty (bank details are Main Stay's only)
        quotationDate: new Date(),
        checkInDate,
        checkOutDate,
        breakfastTier: breakfastTier || 'no',
        rows,
        addOns,
        subTotal,
        discountAmount,
        grandTotal,
        preparedBy: user.FULLNAME
      });

      const browser = await chromium.launch();
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle' });
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '0', bottom: '0', left: '0', right: '0' }
      });
      await browser.close();

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="quotation.pdf"',
        'Content-Length': pdfBuffer.length.toString()
      });
      res.send(pdfBuffer);
    } catch (error) {
      console.error('❌ Error generating Room Checker quotation:', error);
      res.status(500).send('Failed to generate quotation.');
    }
  }

  // Generate group invoice PDF
  static async generateGroupInvoice(req, res) {
    try {
      const { groupId } = req.params;
      const user = req.user ? { FULLNAME: req.user.FULLNAME } : null;

      if (!groupId) {
        return res.status(400).json({ error: 'Group ID is required' });
      }

      const invoiceData = await BookingModel.generateGroupInvoice({ groupId, user, propertyId: req.propertyId });

      const filename = `group-invoice-${invoiceData.confirmationNumber || 'unknown'}.pdf`;

      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename=${filename}`,
        'Content-Length': invoiceData.pdfBuffer.length
      });
      res.send(invoiceData.pdfBuffer);
    } catch (error) {
      console.error('❌ Error generating group invoice PDF:', error);
      res.status(500).send('Internal Server Error');
    }
  }

  // Generate group voucher PDF
  static async generateGroupVoucher(req, res) {
    try {
      const data = req.body;
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
      } : { FULLNAME: 'System User' };

      if (!data) {
        return res.status(400).json({ 
          success: false,
          error: "Group voucher data is required" 
        });
      }

      // Generate voucher number if not provided
      if (!data.voucherNo) {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        data.voucherNo = `GV${yyyy}${mm}${dd}${hours}${minutes}`;
      }

      const voucherData = await BookingModel.generateGroupVoucher({ data, user, propertyId: req.propertyId });
      
      const download = req.query.download === '1';
      const filename = `group-voucher-${data.voucherNo}.pdf`;
      
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
        'Content-Length': voucherData.pdfBuffer.length.toString()
      });
      res.send(voucherData.pdfBuffer);

    } catch (error) {
      console.error('Group Voucher Preview Error:', error);
      res.status(500).json({
        success: false,
        error: 'Group voucher preview failed.',
        message: error.message
      });
    }
  }

  // Get breakfast prices
  static async getBreakfastPrices(req, res) {
    try {
      const breakfastPrices = await BookingModel.getBreakfastPrices();
      res.json(breakfastPrices);
    } catch (error) {
      console.error('Error fetching breakfast prices:', error);
      res.status(500).json({ success: false, message: "Server error" });
    }
  }

  // Get pick and drop services
  static async getPickDrop(req, res) {
    try {
      const pickDropServices = await BookingModel.getPickDrop();
      res.json(pickDropServices);
    } catch (error) {
      console.error('Error fetching pick and drop services:', error);
      res.status(500).json({ error: 'Server error' });
    }
  }

  // Get available rooms by bed count for direct reservations
  static async getAvailableRoomsByBedCount(req, res) {
    try {
      const { startDate, endDate, bedCount } = req.body;
      
      if (!startDate || !endDate || !bedCount) {
        return res.status(400).json({
          success: false,
          message: 'Missing required parameters: startDate, endDate, bedCount'
        });
      }

      const availableRooms = await BookingModel.getAvailableRoomsByBedCount(startDate, endDate, bedCount, req.propertyId);
      
      res.json({
        success: true,
        rooms: availableRooms
      });
    } catch (error) {
      console.error('Error fetching available rooms by bed count:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while fetching available rooms'
      });
    }
  }

  // Assign room to direct reservation
  static async assignRoomToDirectReservation(req, res) {
    try {
      const { bookingId, roomId, roomNumber, roomType, bedCount, price, floor, paymentStatus, paidAmount } = req.body;
      {
        const ooo = await BookingModel.findOutOfOrderRoom({ roomIds: [roomId], propertyId: req.propertyId });
        if (ooo) return res.status(409).json({ success: false, message: ooo.message || `Room ${ooo.roomNumber} is ${ooo.label || 'Out of order'}, so it cannot be booked. Set it to Available in Rooms first.` });
      }
      const encodedBy = req.user?.userId || null;
      
      if (!bookingId || !roomId || !roomNumber) {
        return res.status(400).json({
          success: false,
          message: 'Missing required parameters: bookingId, roomId, roomNumber'
        });
      }

      const result = await BookingModel.assignRoomToDirectReservation({
        bookingId,
        roomId,
        roomNumber,
        roomType,
        bedCount,
        price,
        floor,
        paymentStatus,
        paidAmount,
        encodedBy,
        propertyId: req.propertyId
      });

      if (result.success) {
        res.json({
          success: true,
          message: `Room ${roomNumber} assigned successfully to direct reservation`
        });
      } else {
        res.status(400).json({
          success: false,
          message: result.message || 'Failed to assign room'
        });
      }
    } catch (error) {
      console.error('Error assigning room to direct reservation:', error);
      res.status(500).json({
        success: false,
        message: 'Server error while assigning room'
      });
    }
  }

  // Get direct reservation details (Hotel_Old compatibility)
  static async getDirectReservationDetails(req, res) {
    try {
      const { bookingId } = req.body;

      if (!bookingId) {
        return res.status(400).json({
          success: false,
          message: 'Missing required parameter: bookingId'
        });
      }

      const bookingDetails = await BookingModel.getDirectReservationDetails(bookingId, req.propertyId);

      if (!bookingDetails) {
        return res.status(404).json({
          success: false,
          message: 'Direct reservation not found'
        });
      }

      res.json({ success: true, bookingDetails });
    } catch (error) {
      console.error('Error fetching direct reservation details:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error while fetching booking details'
      });
    }
  }

  // Hotel_Old compatibility: POST body version of get booking services
  static async getBookingServicesPost(req, res) {
    try {
      const { bookingId } = req.body;
      if (!bookingId) {
        return res.status(400).json({ error: 'Booking ID is required.' });
      }
      const allServices = await BookingModel.getBookingServices(bookingId);
      res.json(allServices);
    } catch (error) {
      console.error('Error fetching booking services (POST):', error);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }

  // Alias to support underscore URL used by Hotel_Old scripts
  static async assignRoomToDirectReservationAlias(req, res) {
    // Map roomPrice -> price if provided
    if (req.body && req.body.roomPrice && !req.body.price) {
      req.body.price = req.body.roomPrice;
    }
    return BookingController.assignRoomToDirectReservation(req, res);
  }

  // ==================== EDIT BOOKING FUNCTIONS ====================

  // Get booking details for editing
  static async getEditBookingDetails(req, res) {
    try {
      const bookingId = req.params.id;

      const bookingDetails = await BookingModel.getEditBookingDetails(bookingId, req.propertyId);

      if (!bookingDetails) {
        return res.status(404).json({ success: false, message: 'Booking not found' });
      }

      res.json({ success: true, booking: bookingDetails });

    } catch (error) {
      console.error('Error fetching booking details for edit:', error);
      res.status(500).json({ 
        success: false, 
        message: 'Error fetching booking details' 
      });
    }
  }

  // Update existing booking
  static async updateBooking(req, res) {
    try {
      await BookingModel.fillBreakfastServiceIds(req.body);
      const bookingId = req.params.id;
      console.log('Received edit_booking request for ID:', bookingId);

      const {
        room_id, fullname, number, daterange, maxOccupants,
        paidAmount, price, diffindays, guestType, guestLevel,
        bookingRoute, checkInStatus, checkOutStatus, holdPending, bookingRemarks, agencyID, agencyPayer, bedCount,
        breakfastAdultQty, breakfastAdultPrice, breakfastAdultId,
        breakfastKidQty, breakfastKidPrice, breakfastKidId,
        pickupServiceId, pickupPrice, dropoffServiceId, dropoffPrice,
        flightNumber, dropoffFlightNumber, pickupDate, passengerCount, // PUAP - flight numbers/passenger count for pick-up/drop-off
        discount, seniorPwdDiscount = 0, // Senior/PWD discount amount
        seniorPwdDiscountPercent = 0, // Senior/PWD discount percentage
        lateCheckoutFee,
        // Frontend already computes paymentStatus (unpaid/partial/paid)
        paymentStatus,
        channelBookingId,
        paymentMethod   // Mode of Payment of an amount added in the edit (checked in the model, falls back to cash)
      } = req.body;

      const editedBy = req.user.userId; // Use JWT user ID

      if (!editedBy) {
        return res.status(400).json({ success: false, message: 'User is not logged in' });
      }

      // PUAP: the flight numbers are optional (picked from the Flight Schedule or typed); the passengers are needed
      if ((pickupServiceId || dropoffServiceId) && !passengerCount) {
        return res.status(400).json({ success: false, message: 'Number of Passengers is required for Pick-up/Drop-off.' });
      }
      if (pickupDate && !/^\d{4}-\d{2}-\d{2}$/.test(String(pickupDate).trim())) {
        return res.status(400).json({ success: false, message: 'Pickup Date must be a valid date.' });
      }

      // A booking that has to be settled (guest past the check-out day / reservation never checked in) cannot be edited around the restriction,
      // and nobody can be edited INTO a blocked room: the same closed doors as Move room, Extend, Assign and a new booking.
      {
        const { settleLock, leaveBlockedBy } = require('../helpers/overdueRooms');
        const lock = await settleLock(bookingId);
        if (room_id) {
          const cur = (await require('../config/database').queryDatabasePromise('SELECT ROOM_ID FROM booking WHERE IDNo = ? LIMIT 1', [bookingId]))[0];
          if (cur && String(cur.ROOM_ID) !== String(room_id)) {   // the room really changes: not out of a blocked room
            const leaveMsg = await leaveBlockedBy(bookingId);
            if (leaveMsg) return res.status(409).json({ success: false, message: leaveMsg });
          }
        }
        if (room_id && (!lock || String(lock.current.roomId) !== String(room_id))) {
          const blocked = await BookingModel.findOutOfOrderRoom({ roomIds: [room_id], propertyId: req.propertyId, excludeBookingId: bookingId });
          if (blocked) return res.status(409).json({ success: false, message: blocked.message || `Room ${blocked.roomNumber} is ${blocked.label || 'Out of order'}, so it cannot be booked.` });
        }
        if (lock) {
          const parts = String(daterange || '').split(' to ').map((p) => moment(p.split('(')[0].trim(), 'MMM DD, YYYY'));
          const datesChanged = parts.length === 2 && parts[0].isValid() && parts[1].isValid()
            && (parts[0].format('YYYY-MM-DD') !== lock.current.checkIn || parts[1].format('YYYY-MM-DD') !== lock.current.checkOut);
          const roomChanged = room_id && String(lock.current.roomId) !== String(room_id);
          const penciled = lock.kind === 'missed' && (holdPending === true || holdPending === 1 || holdPending === '1' || String(holdPending).toLowerCase() === 'true');
          if (datesChanged || penciled || (roomChanged && lock.kind === 'missed')) return res.status(409).json({ success: false, message: lock.message });
        }
      }

      // A guest who is already checked in: only the details change. The check-in day stays (only the check-out day moves, longer or
      // shorter - the price follows the nights), it cannot go on hold, and a new room or new days must fit by the rules of Move room.
      let checkedInFromRoom = null;
      let movedFromRoom = null;   // the room the booking leaves when Edit gives it another one (written to the Transfer History)
      {
        const cur = (await queryDb(
          `SELECT ROOM_ID, BOOKING_STATUS, DATE_FORMAT(CHECK_IN_DATE, '%Y-%m-%d') AS inDay FROM booking WHERE IDNo = ? AND ACTIVE = 1 LIMIT 1`,
          [bookingId]))[0];
        if (cur && cur.ROOM_ID && room_id && String(room_id) !== String(cur.ROOM_ID)) movedFromRoom = cur.ROOM_ID;
        if (cur && cur.BOOKING_STATUS === 'check-In') {
          if (holdPending === true || holdPending === 1 || holdPending === '1' || String(holdPending).toLowerCase() === 'true') {
            return res.status(409).json({ success: false, message: 'This guest is already checked in, so the booking cannot be put on Hold Pending.' });
          }
          const parts = String(daterange || '').split(' to ').map((p) => moment(p.split('(')[0].trim(), 'MMM DD, YYYY'));
          if (parts.length !== 2 || !parts[0].isValid() || !parts[1].isValid()) {
            return res.status(400).json({ success: false, message: 'The dates of the stay could not be read.' });
          }
          if (parts[0].format('YYYY-MM-DD') !== cur.inDay) {
            return res.status(409).json({ success: false, message: `This guest is already checked in, so the check-in date (${moment(cur.inDay).format('MMM D, YYYY')}) cannot change. Only the check-out date can be moved.` });
          }
          const newRoomId = room_id || cur.ROOM_ID;
          const problems = await require('../models/roomMoveModel').checkEditedStay({
            bookingId, roomId: newRoomId, inDay: cur.inDay, outDay: parts[1].format('YYYY-MM-DD'),
            checkInStatus, lateCheckout: checkOutStatus, propertyId: req.propertyId
          });
          if (problems.length) return res.status(409).json({ success: false, message: problems[0] });
          if (String(newRoomId) !== String(cur.ROOM_ID)) checkedInFromRoom = cur.ROOM_ID;
        }
      }

      // Block if this stay's check-out day already has an Early Check-In in the
      // same room (see addBooking). Exclude this booking itself.
      if (room_id && daterange) {
        const endPart = String(daterange).split(' to ')[1];
        const endClean = endPart ? endPart.split('(')[0].trim() : '';
        const endMoment = moment(endClean, 'MMM DD, YYYY');
        if (endMoment.isValid()) {
          const eciConflict = await BookingModel.findEarlyCheckInConflict(
            room_id, endMoment.format('YYYY-MM-DD'), bookingId
          );
          if (eciConflict) {
            return res.status(409).json({
              success: false,
              message: `Room ${eciConflict.roomNumber} has an Early Check-In for ${eciConflict.guestName} on ${eciConflict.checkInDate}. ` +
                       `A booking that only checks out at 12 noon that day would overlap it. Pick another room or move the dates.`
            });
          }
        }
      }

      // Use paymentStatus coming from frontend (computeEditTotal),
      // which is based on TOTAL (room + services + late checkout - discount)
      const finalPaymentStatus = paymentStatus || 'unpaid';

      // Combine Senior/PWD discount with regular discount
      const seniorPwdDiscountNum = parseFloat(seniorPwdDiscount) || 0;
      const discountNum = parseFloat(discount) || 0;
      const totalDiscountNum = seniorPwdDiscountNum + discountNum; // Combine both discounts

      const result = await BookingModel.updateBooking({
        bookingId,
        room_id,
        fullname,
        number,
        daterange,
        maxOccupants,
        paidAmount,
        paymentStatus: finalPaymentStatus,
        price,
        diffindays,
        guestType,
        guestLevel,
        bookingRoute,
        checkInStatus,
        checkOutStatus,
        holdPending,
        bookingRemarks,
        agencyID,
        agencyPayer: (bookingRoute === 'agency' && agencyPayer) ? agencyPayer : null,
        bedCount,
        breakfastAdultQty,
        breakfastAdultPrice,
        breakfastAdultId,
        breakfastKidQty,
        breakfastKidPrice,
        breakfastKidId,
        pickupServiceId,
        pickupPrice,
        dropoffServiceId,
        dropoffPrice,
        flightNumber,
        dropoffFlightNumber,
        pickupDate,
        passengerCount,
        discount: totalDiscountNum, // Pass combined discount (seniorPwdDiscount + discount)
        seniorPwdDiscountPercent, // Pass percentage for storage
        lateCheckoutFee,
        editedBy,
        channelBookingId: String(channelBookingId || '').trim() || null,
        paymentMethod,
        propertyId: req.propertyId
      });

      // a checked-in guest given another room takes the status along, as with Move room: new room Occupied, the one left Cleaning
      if (checkedInFromRoom) {
        await require('../helpers/roomOccupancy').followGuest({ bookingId, fromRoomId: checkedInFromRoom, toRoomId: room_id, userId: editedBy, via: 'Edit Booking' });
      }
      // a room changed in Edit is a transfer like Move room: it goes in the booking's Transfer History
      if (movedFromRoom) {
        try {
          await queryDb('UPDATE booking SET TRANSFER = 1, TRANSFER_FROM = ? WHERE IDNo = ?', [movedFromRoom, bookingId]);
          await queryDb(
            'INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY) VALUES (?, ?, ?, NOW(), ?)',
            [bookingId, movedFromRoom, room_id, editedBy]);
        } catch (logError) {
          console.error('Edit Booking: transfer log not written:', logError.message);   // (the booking itself is saved)
        }
      }

      res.json({
        success: true,
        message: result.message,
        bookingId: bookingId
      });

    } catch (error) {
      console.error('❌ Error updating booking:', error);
      res.status(500).json({ 
        success: false, 
        message: error.message || 'Error updating booking' 
      });
    }
  }

  // Get available rooms by floor for edit booking
  static async getAvailableRoomsByFloor(req, res) {
    try {
      const { floor, checkInDate, checkOutDate, excludeBookingId } = req.body;
      // the form's Check-In status (0 Late, 1 Regular, 2 Early) and Check-Out status (1 = Late); anything else = as saved
      const pick = (v, allowed) => (allowed.includes(String(v)) ? Number(v) : undefined);
      const checkInStatus = pick(req.body.checkInStatus, ['0', '1', '2']);
      const lateCheckout = pick(req.body.checkOutStatus, ['0', '1']);

      console.log('getAvailableRoomsByFloor request:', { floor, checkInDate, checkOutDate, excludeBookingId });

      if (!floor || !checkInDate || !checkOutDate) {
        return res.status(400).json({
          error: 'Floor, check-in date, and check-out date are required'
        });
      }
      const day = /^\d{4}-\d{2}-\d{2}$/;
      if (!day.test(String(checkInDate)) || !day.test(String(checkOutDate))) {
        return res.status(400).json({ error: 'Dates must be YYYY-MM-DD' });
      }

      const availableRooms = await BookingModel.getAvailableRoomsByFloor({
        floor,
        checkInDate,
        checkOutDate,
        excludeBookingId,
        checkInStatus,
        lateCheckout,
        propertyId: req.propertyId
      });

      // console.log('Available rooms response:', availableRooms);

      res.json(availableRooms);

    } catch (error) {
      console.error('Error fetching available rooms by floor:', error);
      res.status(500).json({
        error: 'Error fetching available rooms'
      });
    }
  }

  // ==================== REMARKS FUNCTIONS ====================

  // Add a new remark
  static async addRemark(req, res) {
    try {
      const { bookingId, category, remarkText } = req.body;
      const encodedBy = req.user.userId;

      // Validate required fields
      if (!bookingId || !category || !remarkText) {
        return res.status(400).json({
          success: false,
          message: 'All fields are required: bookingId, category, remarkText'
        });
      }

      // Add remark using model
      const result = await BookingModel.addRemark({
        bookingId,
        category,
        remarkText,
        encodedBy
      });

      if (result.success) {
        res.json({
          success: true,
          message: 'Remark added successfully',
          remarkId: result.remarkId
        });
      } else {
        res.status(500).json({
          success: false,
          message: result.message || 'Failed to add remark'
        });
      }
    } catch (error) {
      console.error('Error adding remark:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  // Get remarks by booking ID
  static async getRemarksByBooking(req, res) {
    try {
      const { bookingId } = req.params;

      if (!bookingId) {
        return res.status(400).json({
          success: false,
          message: 'Booking ID is required'
        });
      }

      // Get remarks using model
      const remarks = await BookingModel.getRemarksByBooking(bookingId);

      res.json({
        success: true,
        remarks: remarks
      });
    } catch (error) {
      console.error('Error fetching remarks:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  // Group-level remarks: list all remarks from all bookings in the group, plus group_booking.REMARKS as a virtual entry
  static async getGroupRemarksByGroup(req, res) {
    try {
      const { groupId } = req.params;
      if (!groupId) return res.status(400).json({ success: false, message: 'Group ID is required' });

      const remarks = await BookingModel.getGroupRemarksByGroup(groupId, req.propertyId);
      return res.json({ success: true, remarks });
    } catch (err) {
      console.error('Error fetching group remarks:', err);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  }

  // Add a group remark: attaches to the first booking in the group and mirrors to group_booking.REMARKS
  static async addGroupRemark(req, res) {
    try {
      const { groupId, category, remarkText } = req.body;
      const encodedBy = req.user.userId;
      if (!groupId || !category || !remarkText) {
        return res.status(400).json({ success: false, message: 'groupId, category and remarkText are required' });
      }
      const result = await BookingModel.addGroupRemark({ groupId, category, remarkText, encodedBy, propertyId: req.propertyId });
      if (result.success) return res.json(result);
      return res.status(500).json({ success: false, message: result.message || 'Failed to add group remark' });
    } catch (err) {
      console.error('Error adding group remark:', err);
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }
  }

  // Update a remark
  static async updateRemark(req, res) {
    try {
      const { remarkId } = req.params;
      const { remarkText } = req.body;
      const editedBy = req.user.userId;

      if (!remarkText) {
        return res.status(400).json({
          success: false,
          message: 'Remark text is required'
        });
      }

      // Update remark using model
      const result = await BookingModel.updateRemark({
        remarkId,
        remarkText,
        editedBy
      });

      if (result.success) {
        res.json({
          success: true,
          message: 'Remark updated successfully'
        });
      } else {
        res.status(500).json({
          success: false,
          message: result.message || 'Failed to update remark'
        });
      }
    } catch (error) {
      console.error('Error updating remark:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  // Delete a remark
  static async deleteRemark(req, res) {
    try {
      const { remarkId } = req.params;

      if (!remarkId) {
        return res.status(400).json({
          success: false,
          message: 'Remark ID is required'
        });
      }

      // Delete remark using model
      const result = await BookingModel.deleteRemark(remarkId);

      if (result.success) {
        res.json({
          success: true,
          message: 'Remark deleted successfully'
        });
      } else {
        res.status(500).json({
          success: false,
          message: result.message || 'Failed to delete remark'
        });
      }
    } catch (error) {
      console.error('Error deleting remark:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }


  // Get voucher data for modal display
  static async getVoucherData(req, res) {
    try {
      const { bookingId } = req.params;

      if (!bookingId) {
        return res.status(400).json({
          success: false,
          message: 'Booking ID is required'
        });
      }

      const voucherData = await BookingModel.getVoucherData(bookingId, req.propertyId);
        // a room line of the bill is named after the room type ("1 Queen VIP", "King Bedroom"...): it is the room, not a service
        const roomTypeLower = String((voucherData && voucherData.roomType) || '').trim().toLowerCase();

      if (!voucherData) {
        return res.status(404).json({
          success: false,
          message: 'Booking not found'
        });
      }

      res.json({
        success: true,
        data: voucherData
      });

    } catch (error) {
      console.error('Error fetching voucher data:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching voucher data'
      });
    }
  }

  // Get group voucher data
  static async getGroupVoucherData(req, res) {
    try {
      const { groupId } = req.params;

      if (!groupId) {
        return res.status(400).json({
          success: false,
          message: 'Group ID is required'
        });
      }

      const voucherData = await BookingModel.getGroupVoucherData(groupId, req.propertyId);

      if (!voucherData) {
        return res.status(404).json({
          success: false,
          message: 'Group booking not found'
        });
      }

      res.json({
        success: true,
        data: voucherData
      });

    } catch (error) {
      console.error('Error fetching group voucher data:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching group voucher data'
      });
    }
  }

  // Generate voucher PDF
  static async generateVoucherPDF(req, res) {
    try {
      const { bookingId } = req.params;
      const download = req.query.download === '1';

      if (!bookingId) {
        return res.status(400).json({
          success: false,
          message: 'Booking ID is required'
        });
      }

      const voucherData = await BookingModel.getVoucherData(bookingId, req.propertyId);
        // a room line of the bill is named after the room type ("1 Queen VIP", "King Bedroom"...): it is the room, not a service
        const roomTypeLower = String((voucherData && voucherData.roomType) || '').trim().toLowerCase();

      if (!voucherData) {
        return res.status(404).json({
          success: false,
          message: 'Booking not found'
        });
      }

      // Use playwright to generate PDF from EJS template
      const { chromium } = require('playwright');
      const path = require('path');
      const ejs = require('ejs');
      const fs = require('fs').promises;

      // Get encoded by user
      const user = req.user ? {
        FULLNAME: req.user.FULLNAME,
      } : { FULLNAME: 'System User' };

      // Render EJS template
      const templatePath = path.join(__dirname, '../views/booking/pdf/booking_voucher.ejs');
      const templateContent = await fs.readFile(templatePath, 'utf-8');
      
      // Get voucher number
      const voucherNo = voucherData.confirmationNumber || bookingId;
      
      // Get billing data for totals FIRST - we'll get pickup/dropoff/breakfast from here
      console.log('🔍 [VOUCHER PDF] Fetching billing data for bookingId:', bookingId);
      const billingData = await BookingModel.getBilling(bookingId, req.propertyId);
      
        // Get breakfast, pickup, and dropoff from billingData.items (more reliable than getVoucherData query)
        let breakfastAdult = 0;
        let breakfastKid = 0;
        let pickup = 0;
        let dropoff = 0;
        let otherServices = []; // Collect other services for remarks
        let extraBfQty = 0, extraBfTotal = 0; // extra breakfast (above the 2 included in the rate)
        let extraBfAdultQty = 0, extraBfAdultTotal = 0, extraBfKidQty = 0, extraBfKidTotal = 0;
        
        if (billingData && billingData.items && Array.isArray(billingData.items)) {
          console.log('🍳 [VOUCHER PDF] Processing billing items for services:', billingData.items.map(item => ({
            description: item.description,
            basePrice: item.basePrice,
            qty: item.qty,
            subTotal: item.subTotal,
            serviceId: item.serviceId
          })));
          
          // Find breakfast, pickup, dropoff, and other services from items
          billingData.items.forEach(item => {
            const desc = (item.description || '').toLowerCase();
            const serviceId = item.serviceId;
            const itemDescription = item.description || '';
            
            // Extra breakfast (above the 2 included in the rate): charged, not part of the guests of the Breakfast List
            if (desc.startsWith('extra breakfast')) {
              extraBfQty += parseInt(item.qty) || 0;
              extraBfTotal += parseFloat(item.subTotal) || 0;
              if (desc.includes('kid')) {
                extraBfKidQty += parseInt(item.qty) || 0;
                extraBfKidTotal += parseFloat(item.subTotal) || 0;
              } else {
                extraBfAdultQty += parseInt(item.qty) || 0;
                extraBfAdultTotal += parseFloat(item.subTotal) || 0;
              }
            }
            // Breakfast - check description (case insensitive)
            else if (desc.includes('breakfast') && desc.includes('adult')) {
              breakfastAdult = parseInt(item.qty) || 0;
              console.log('🍳 Found breakfast adult:', breakfastAdult, 'qty:', item.qty, 'from item:', itemDescription, 'serviceId:', serviceId);
            }
            // Check for Kid/Kids breakfast
            else if (desc.includes('breakfast') && (desc.includes('kid') || desc.includes('kids') || desc.includes('child'))) {
              breakfastKid = parseInt(item.qty) || 0;
              console.log('🍳 Found breakfast kid:', breakfastKid, 'qty:', item.qty, 'from item:', itemDescription, 'serviceId:', serviceId);
            }
            // Pickup (Service ID 90 or description contains pick-up)
            else if (serviceId === 90 || desc.includes('pick-up') || desc.includes('pickup') || desc.includes('pick up')) {
              pickup = parseFloat(item.subTotal) || parseFloat(item.basePrice) || 0;
            }
            // Dropoff (Service ID 91 or description contains drop-off)
            else if (serviceId === 91 || desc.includes('drop-off') || desc.includes('dropoff') || desc.includes('drop off')) {
              dropoff = parseFloat(item.subTotal) || parseFloat(item.basePrice) || 0;
            }
            // Late checkout (Service ID 72) - skip, handled separately
            else if (serviceId === 72 || desc.includes('late checkout') || desc.includes('late check-out')) {
              // Skip late checkout - handled separately
            }
            // Room items - ONLY if explicitly room-related AND no serviceId
            // Must match: bedroom, room, suite, or room type names, AND no serviceId
            else if (!item.serviceId && (
              (roomTypeLower !== '' && desc === roomTypeLower) ||
              desc.includes('bedroom') || 
              desc.includes('single bedroom') ||
              desc.includes('double bedroom') ||
              desc.includes('twin bedroom') ||
              desc.includes('deluxe bedroom') ||
              desc.includes('suite') ||
              (desc.includes('room') && (desc.includes('single') || desc.includes('double') || desc.includes('twin') || desc.includes('deluxe')))
            )) {
              // This is a room item - skip (handled in roomCharges)
              console.log('🏠 [VOUCHER PDF] Skipping room item:', itemDescription);
            }
            // Extended stay - skip
            else if (desc.includes('extended') || desc.includes('extension')) {
              // Skip extended stay
            }
            // Cancellation - skip
            else if (desc.includes('cancellation')) {
              // Skip cancellation fee
            }
            // Other services - collect for remarks (everything else is a service)
            else if (itemDescription && itemDescription.trim()) {
              const serviceName = itemDescription.trim();
              const serviceQty = parseInt(item.qty) || 1;
              otherServices.push({
                name: serviceName,
                qty: serviceQty,
                price: parseFloat(item.subTotal) || ((parseFloat(item.basePrice) || 0) * serviceQty) || 0
              });
              console.log('📦 [VOUCHER PDF] Found other service:', serviceName, 'qty:', serviceQty, 'serviceId:', serviceId);
            }
          });
        }
      
      // Fallback: try from voucherData if still 0
      if (breakfastAdult === 0) {
        breakfastAdult = parseInt(voucherData.breakfastAdultQty) || 0;
      }
      if (breakfastKid === 0) {
        breakfastKid = parseInt(voucherData.breakfastKidQty) || 0;
      }
      if (pickup === 0) {
        pickup = parseFloat(voucherData.pickupPrice) || 0;
      }
      if (dropoff === 0) {
        dropoff = parseFloat(voucherData.dropoffPrice) || 0;
      }
      
      const lateCheckoutFee = parseFloat(voucherData.lateCheckoutFee) || 0;
      
      console.log('🍳🚗 [VOUCHER PDF] Service values:', {
        breakfastAdult_from_voucher: voucherData.breakfastAdultQty,
        breakfastKid_from_voucher: voucherData.breakfastKidQty,
        breakfastAdult: breakfastAdult,
        breakfastKid: breakfastKid,
        pickupPrice_raw: voucherData.pickupPrice,
        dropoffPrice_raw: voucherData.dropoffPrice,
        pickup: pickup,
        dropoff: dropoff,
        totalPax: breakfastAdult + breakfastKid,
        willShowBreakfast: (breakfastAdult + breakfastKid) > 0,
        willShowPickup: pickup > 0,
        willShowDropoff: dropoff > 0
      });
      
      if (!billingData) {
        console.error('❌ [VOUCHER PDF] Billing data not found for bookingId:', bookingId);
        return res.status(404).json({
          success: false,
          message: 'Billing data not found'
        });
      }
      
      console.log('📊 [VOUCHER PDF] Billing data received:', {
        subTotal: billingData.subTotal,
        reservationFee: billingData.reservationFee,
        discountAmount: billingData.discountAmount,
        itemsCount: billingData.items ? billingData.items.length : 0
      });
      
      // Calculate total from billing data
      const subTotal = billingData.subTotal || 0;
      const reservationFee = billingData.reservationFee || 0;
      const discountAmount = billingData.discountAmount || 0;
      
      // Calculate roomCharges from billingData items
      let roomCharges = 0;
      if (billingData.items && Array.isArray(billingData.items)) {
        // Sum all room items - ONLY items that are explicitly room-related
        // Must have room-related description AND no serviceId
        const roomItems = billingData.items.filter(item => {
          if (!item.description) return false;
          const desc = item.description.toLowerCase();
          // Must be room-related AND no serviceId
          const isRoomItem = !item.serviceId && (
            (roomTypeLower !== '' && desc === roomTypeLower) ||
              desc.includes('bedroom') || 
            desc.includes('single bedroom') ||
            desc.includes('double bedroom') ||
            desc.includes('twin bedroom') ||
            desc.includes('deluxe bedroom') ||
            desc.includes('suite') ||
            (desc.includes('room') && (desc.includes('single') || desc.includes('double') || desc.includes('twin') || desc.includes('deluxe')))
          );
          return isRoomItem;
        });
        console.log('🏠 [VOUCHER PDF] Filtered room items:', roomItems.map(item => ({
          description: item.description,
          serviceId: item.serviceId,
          subTotal: item.subTotal
        })));
        roomCharges = roomItems.reduce((sum, item) => sum + (item.subTotal || 0), 0);
        
        // If still 0, try to get from first room item
        if (roomCharges === 0 && roomItems.length > 0) {
          const firstRoom = roomItems[0];
          roomCharges = (firstRoom.basePrice || 0) * (firstRoom.qty || 0);
        }
      }
      
      // Fallback: query directly from billing table
      if (roomCharges === 0) {
        const { queryDatabasePromise } = require('../config/database');
        const roomChargesQuery = `
          SELECT COALESCE(SUM(ROOM_CHARGE * QTY), 0) AS roomCharges
          FROM billing
          WHERE BOOKING_ID = ? AND ACTIVE = 1
        `;
        const roomChargesResult = await queryDatabasePromise(roomChargesQuery, [bookingId]);
        roomCharges = parseFloat(roomChargesResult?.[0]?.roomCharges || 0);
      }
      
      // Calculate servicesTotal from billingData items
      // Services = everything that's NOT a room item, extended stay, or cancellation
      let servicesTotal = 0;
      if (billingData.items && Array.isArray(billingData.items)) {
        const serviceItems = billingData.items.filter(item => {
          if (!item.description) return false;
          const desc = (item.description || '').toLowerCase();
          
          // Exclude room items (must be explicitly room-related AND no serviceId)
          const isRoomItem = !item.serviceId && (
            (roomTypeLower !== '' && desc === roomTypeLower) ||
              desc.includes('bedroom') || 
            desc.includes('single bedroom') ||
            desc.includes('double bedroom') ||
            desc.includes('twin bedroom') ||
            desc.includes('deluxe bedroom') ||
            desc.includes('suite') ||
            (desc.includes('room') && (desc.includes('single') || desc.includes('double') || desc.includes('twin') || desc.includes('deluxe')))
          );
          
          // Exclude "Unassigned Room" - this is not a service, just room status
          const isUnassignedRoom = desc.includes('unassigned room') || desc.includes('unassigned') || desc === 'no room assigned';
          
          // Exclude extended stay and cancellation
          const isExcluded = desc.includes('extended') || desc.includes('extension') || desc.includes('cancellation');
          
          // Everything else is a service
          return !isRoomItem && !isUnassignedRoom && !isExcluded;
        });
        console.log('🛎️ [VOUCHER PDF] Filtered service items:', serviceItems.map(item => ({
          description: item.description,
          serviceId: item.serviceId,
          subTotal: item.subTotal
        })));
        servicesTotal = serviceItems.reduce((sum, item) => sum + (item.subTotal || 0), 0);
      }
      
      // Fallback: query directly from booking_service table
      if (servicesTotal === 0) {
        const { queryDatabasePromise } = require('../config/database');
        const servicesTotalQuery = `
          SELECT COALESCE(SUM(TOTAL_COST), 0) AS servicesTotal
          FROM booking_service
          WHERE BOOKING_ID = ? 
            AND ACTIVE = 1
            AND SERVICE_ID != 72
        `;
        const servicesTotalResult = await queryDatabasePromise(servicesTotalQuery, [bookingId]);
        servicesTotal = parseFloat(servicesTotalResult?.[0]?.servicesTotal || 0);
      }
      
      console.log('✅ [VOUCHER PDF] Final values:', {
        roomCharges,
        servicesTotal,
        subTotal,
        reservationFee,
        discountAmount
      });
      
      // Total amount
      const total = subTotal + reservationFee - discountAmount;
      
      // Get paid amount and balance from voucher data (already calculated in query)
      const paidAmount = parseFloat(voucherData.paidAmount) || 0;
      const balance = total - paidAmount;

      // Format remarks - template will automatically add:
      // - "Room Accommodation" (if not already in remarks)
      // - Breakfast info (if breakfastAdult + breakfastKid > 0)
      // - "With Pick-Up" (if pickup > 0)
      // - "With Drop-off" (if dropoff > 0)
      // So we just pass the remarks from database as-is
      const formattedRemarks = voucherData.remarks || '';
      
      console.log('📝 [VOUCHER PDF] Remarks and Services:', {
        original: voucherData.remarks,
        formatted: formattedRemarks,
        breakfastAdult,
        breakfastKid,
        pickup,
        dropoff,
        otherServices: otherServices.map(s => `${s.qty}x ${s.name}`),
        willShowBreakfast: (breakfastAdult + breakfastKid) > 0,
        willShowPickup: pickup > 0,
        willShowDropoff: dropoff > 0,
        otherServicesCount: otherServices.length
      });

      // Logo of the current property (none for a property without one)
      const imageUrl = await loadPropertyLogoDataUri(req.propertyId);

      // Check if this is a direct reservation (unassigned room)
      const isDirectReservation = voucherData.isDirectReservation === 1 || voucherData.isDirectReservation === '1' || !voucherData.roomNumber;
      
      // Render the HTML - pass raw dates and let template format them
      const html = await ejs.render(templateContent, {
        voucherNo,
        fullname: voucherData.fullname,
        dateFrom: voucherData.dateFrom,
        dateTo: voucherData.dateTo,
        // Use "NO ROOM ASSIGNED" format for unassigned rooms (same as form voucher button)
        roomNumber: isDirectReservation ? 'NO ROOM ASSIGNED' : (voucherData.roomNumber || 'Unassigned'),
        roomType: isDirectReservation ? 'NO ROOM ASSIGNED' : (voucherData.roomType || 'Unassigned'),
        remarks: formattedRemarks, // ✅ Pass formatted remarks (template will add Room Accommodation, Pick-up, Drop-off)
        breakfastAdult,
        breakfastKid,
        pickup,
        dropoff,
        otherServices, // ✅ Pass other services array for template to display
        extraBfQty,
        extraBfTotal,
        extraBfAdultQty,
        extraBfAdultTotal,
        extraBfKidQty,
        extraBfKidTotal,
        reservationFee: voucherData.reservationFee || 0,
        discount: voucherData.discount || 0,
        checkOutStatus: voucherData.checkOutStatus,
        billedNights: voucherData.billedNights,
        lateCheckoutFee,
        total,
        paidAmount,
        balance,
        roomCharges, // ✅ Add roomCharges
        servicesTotal, // ✅ Add servicesTotal
        encodedBy: user.FULLNAME,
        imageUrl: imageUrl
      });

      // Generate PDF with playwright
      const browser = await chromium.launch();
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle' });
      const pdfBuffer = await page.pdf({ 
        format: 'A4',
        printBackground: true,
        margin: { top: '0', bottom: '0', left: '0', right: '0' }
      });
      await browser.close();

      // Send PDF
      // Use confirmation number directly as filename (already contains "UR" for unassigned rooms)
      const filename = `voucher-${voucherNo}.pdf`;
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${filename}"`,
        'Content-Length': pdfBuffer.length.toString()
      });
      res.send(pdfBuffer);

    } catch (error) {
      console.error('Error generating voucher PDF:', error);
      res.status(500).json({
        success: false,
        message: 'Error generating voucher PDF',
        error: error.message
      });
    }
  }

  // ==================== COMPLAINT / REQUEST API ====================
  static async listComplaintRequest(req, res) {
    try {
      const bookingId = req.params.bookingId;
      const rows = await BookingModel.listComplaintRequestByBooking(bookingId);
      return res.json({ success: true, data: rows });
    } catch (e) {
      console.error('Error listComplaintRequest:', e);
      return res.status(500).json({ success: false, message: 'Failed to load complaint/request' });
    }
  }

  static async addComplaintRequest(req, res) {
    try {
      const { bookingId, type, details } = req.body;
      if (!bookingId || !type || !details) return res.status(400).json({ success: false, message: 'Missing fields' });
      const encodedBy = req.user?.userId || req.session?.user?.userId || req.body?.encodedBy || 'system';
      const id = await BookingModel.addComplaintRequest({ bookingId, type, details, encodedBy });
      return res.json({ success: true, id });
    } catch (e) {
      console.error('Error addComplaintRequest:', e);
      return res.status(500).json({ success: false, message: 'Failed to add complaint/request' });
    }
  }

  static async updateComplaintRequestStatus(req, res) {
    try {
      const id = req.params.id;
      const { status } = req.body;
      if (!id || (status === undefined || status === null)) return res.status(400).json({ success: false, message: 'Missing fields' });
      const editedBy = req.user?.userId || req.session?.user?.userId || req.body?.editedBy || 'system';
      // Normalize to numeric 0/1; only '1' or 1 means complete
      const normalized = (status === 1 || status === '1') ? 1 : 0;
      await BookingModel.updateComplaintRequestStatus({ id, status: normalized, editedBy });
      return res.json({ success: true });
    } catch (e) {
      console.error('Error updateComplaintRequestStatus:', e);
      return res.status(500).json({ success: false, message: 'Failed to update status' });
    }
  }

  static async deleteComplaintRequest(req, res) {
    try {
      const id = req.params.id;
      await BookingModel.deleteComplaintRequest(id);
      return res.json({ success: true });
    } catch (e) {
      console.error('Error deleteComplaintRequest:', e);
      return res.status(500).json({ success: false, message: 'Failed to delete complaint/request' });
    }
  }

  static async updateComplaintRequest(req, res) {
    try {
      const id = req.params.id;
      const { type, details } = req.body;
      if (!id || !type || !details) return res.status(400).json({ success: false, message: 'Missing fields' });
      const editedBy = req.user?.userId || req.session?.user?.userId || req.body?.editedBy || 'system';
      await BookingModel.updateComplaintRequest({ id, type, details, editedBy });
      return res.json({ success: true });
    } catch (e) {
      console.error('Error updateComplaintRequest:', e);
      return res.status(500).json({ success: false, message: 'Failed to update complaint/request' });
    }
  }
}

module.exports = BookingController;
