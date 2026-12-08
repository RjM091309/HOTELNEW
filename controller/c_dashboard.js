const DashboardModel = require('../models/dashboardModel');
const PropertyModel = require('../models/propertyModel');
const OverviewModel = require('../models/overviewModel');
const PropertyDashboardModel = require('../models/propertyDashboardModel');

// A handful of endpoints below (guest app / housekeeping app integrations,
// mounted in routes/r_api.js) are deliberately reachable with no auth
// middleware, so req.propertyId is never attached for them the way it is
// for everything under /dashboard. This resolves the same cookie
// requireAuth would (falling back to the default/Main Hotel property) so
// those endpoints still show one consistent property's data instead of
// every property's rows mixed together.
async function resolvePropertyId(req) {
  if (req.propertyId) return req.propertyId;
  const property = await PropertyModel.resolveFromCookie(String(req.headers?.['x-property'] || '').trim() || req.cookies?.current_property);
  return property ? property.IDNo : null;
}

class DashboardController {
  // Dashboard: ONE CARD PER PROPERTY (reservations of today, housekeeping, check-ins of the last 7 days, money received).
  // The full operations dashboard of a property is /dashboard/full ("Expand Full Dashboard").
  static async getOverview(req, res) {
    try {
      // old links (notifications...) that ask the full dashboard for a booking / room keep working
      const q = req.query || {};
      // (the old operations dashboard is gone: cleaning rooms and bookings are handled in the Calendar)
      if (q.cleaning) return res.redirect('/calendar?cleaning=' + encodeURIComponent(q.cleaning));
      const bid = q.checkin || q.checkout || q.booking;
      if (bid) return res.redirect('/calendar?openBooking=' + encodeURIComponent(bid));
      const properties = (await PropertyModel.getAllActive()).filter((p) => !req.allowedPropertyIds || req.allowedPropertyIds.includes(p.IDNo));
      if (properties.length === 1) return res.redirect('/dashboard/full');          // one property: no choice to make
      const cards = await OverviewModel.getAllProperties(properties);
      res.render('dashboard/overview', {
        title: 'Dashboard',
        subTitle: 'Dashboard',
        page: 'dashboard',
        activePage: 'dashboard',
        hideBreadcrumb: true,
        user: req.user || null,
        cards
      });
    } catch (error) {
      console.error('Error rendering the dashboard overview:', error);
      res.status(500).render('error/500', { message: 'Failed to load the dashboard' });
    }
  }

  // The full dashboard of the ACTIVE property (the page behind "Expand Full Dashboard").
  static async getFullDashboard(req, res) {
    try {
      res.render('dashboard/full', {
        title: 'Dashboard',
        subTitle: 'Dashboard',
        page: 'dashboard',
        activePage: 'dashboard',
        hideBreadcrumb: true,
        user: req.user || null
      });
    } catch (error) {
      console.error('Error rendering the full dashboard:', error);
      res.status(500).render('error/500', { message: 'Failed to load the dashboard' });
    }
  }

  static async getFullData(req, res) {
    try {
      const data = await PropertyDashboardModel.getFull(req.propertyId);
      res.json({ success: true, data });
    } catch (error) {
      console.error('Error loading the full dashboard data:', error);
      res.status(500).json({ success: false, message: 'Failed to load the dashboard' });
    }
  }

  // The building of the active property on a chosen day (?date=YYYY-MM-DD): planned from the bookings. Today (or no date) = the real building.
  static async getBuildingOn(req, res) {
    try {
      const building = await OverviewModel.buildingRoomsOn(req.propertyId, String(req.query.date || ''));
      res.json({ success: true, building });
    } catch (error) {
      console.error('Error loading the planned building:', error);
      res.status(500).json({ success: false, message: 'Failed to load that day' });
    }
  }

  // The same numbers as JSON (the page refreshes itself with this).
  static async getOverviewData(req, res) {
    try {
      const properties = (await PropertyModel.getAllActive()).filter((p) => !req.allowedPropertyIds || req.allowedPropertyIds.includes(p.IDNo));
      const cards = await OverviewModel.getAllProperties(properties);
      res.json({ success: true, cards });
    } catch (error) {
      console.error('Error loading the dashboard overview data:', error);
      res.status(500).json({ success: false, message: 'Failed to load the dashboard' });
    }
  }

  // Main dashboard controller
  static async getDashboard(req, res) {
    try {
      // Get user from JWT token
      const user = req.user || null;
      const userId = user?.userId || null;
      const tabOrder = user?.TAB_ORDER || null;

      // Get all dashboard data in parallel
      const [
        employeesResults,
        todayCheckInDetails,
        groupBookingDetails,
        lateInOutDetails,
        todayCheckedOutDetails,
        extendedDetails,
        lateCheckOutDetails,
        dashboardCounts,
        roomStatusesResults,
        roomDetails,
        roomDataResults,
        floors,
        cleanupNotifications
      ] = await Promise.all([
        DashboardModel.getEmployees(),
        DashboardModel.getTodayCheckInDetails(req.propertyId),
        DashboardModel.getGroupBookingDetails(req.propertyId),
        DashboardModel.getLateInOutDetails(req.propertyId),
        DashboardModel.getTodayCheckedOutDetails(req.propertyId),
        DashboardModel.getExtendedDetails(req.propertyId),
        DashboardModel.getLateCheckOutDetails(req.propertyId),
        DashboardModel.getDashboardCounts(req.propertyId),
        DashboardModel.getRoomStatuses(req.propertyId),
        DashboardModel.getRoomDetails(req.propertyId),
        DashboardModel.getRoomData(req.propertyId),
        DashboardModel.getFloors(req.propertyId),
        DashboardModel.getCleanupNotifications()
      ]);

      // Process employee data
      const categorizedEmployees = DashboardModel.categorizeEmployees(employeesResults);

      // The Today Check-out tab should only list pending checkouts - once a room is
      // actually checked out, it moves to the Cleaning tab instead of staying here.
      const pendingTodayCheckedOutDetails = (todayCheckedOutDetails || []).filter(
        (booking) => booking.BookingStatus !== 'check-Out'
      );

      // Process room data
      const processedRoomData = DashboardModel.processRoomData(roomDataResults);

      // Get occupied room details and update device statuses - TEMPORARILY COMMENTED OUT DUE TO CONNECTION ISSUES
      const occupiedRoomDetails = roomDetails.occupied || [];
      // const updatedRoomDetails = await DashboardModel.updateDeviceStatuses(occupiedRoomDetails);
      const updatedRoomDetails = occupiedRoomDetails; // Use original data without device status updates

      // Get transfer logs for occupied rooms
      const transferLogs = await DashboardModel.getTransferLogs(updatedRoomDetails);

      // Extract counts from dashboard counts
      const {
        bookingToday,
        todayCheckedIn,
        todayCheckedOut,
        extended,
        lateInOut,
        bookingMonthly,
        totalSales,
        lateCheckOut,
        occupiedNotMove
      } = dashboardCounts;

      const totalBookingsToday = bookingToday[0]?.totalBookingsToday || 0;
      const TODAY_CHECKEDIN = todayCheckedIn[0]?.TODAY_CHECKEDIN || 0;
      const TODAY_CHECKEDOUT = todayCheckedOut[0]?.TODAY_CHECKEDOUT || 0;
      const EXTENDED = extended[0]?.EXTENDED || 0;
      const LATE_IN_OUT = lateInOut[0]?.TotalLateInOut || 0;
      const totalBookingsMonthly = bookingMonthly[0]?.totalBookingsMonthly || 0;
      const completedBookingsMonthly = bookingMonthly[0]?.completedBookingsMonthly || 0;
      const pendingBookingsMonthly = bookingMonthly[0]?.pendingBookingsMonthly || 0;
      const totalSalesAmount = totalSales[0]?.totalSales || 0;
      const LATE_CHECKOUT = lateCheckOut[0]?.LATE_CHECKOUT || 0;
      const OccupiedNotMove = occupiedNotMove[0]?.OccupiedNotMove || 0;

      // Extract room status counts
      const {
        totalRooms = 0,
        availableRooms = 0,
        occupiedRooms = 0,
        underMaintenanceRooms = 0,
        cleaningRooms = 0,
      } = roomStatusesResults[0] || {};

      // Process broom notifications
      const broomNotifications = updatedRoomDetails.filter(
        (room) => room.deviceStatus === 'on' || room.completedTimestamp
      );
      const pendingBroomNotifications = broomNotifications.filter(notif => !notif.completedTimestamp);

      // Set locals for socket.io updates
      res.locals.updatedRoomDetails = updatedRoomDetails;

      // Emit socket event for real-time updates
      const io = req.app.get('io');
      if (io) {
        io.emit('occupiedRoomDetailsUpdate', updatedRoomDetails);
      }

      // Render dashboard with all data
      res.render('dashboard/dashboard', {
        title: 'Dashboard', // Set the page title
        subTitle: 'Dashboard',
        page: 'dashboard',
        activePage: 'dashboard',
        hideBreadcrumb: true, // Hide breadcrumb on dashboard
        user,
        userId,
        tabOrder,
        totalBookingsToday,
        TODAY_CHECKEDIN,
        TODAY_CHECKEDOUT,
        EXTENDED,
        LATE_IN_OUT,
        LATE_CHECKOUT,
        totalBookingsMonthly,
        completedBookingsMonthly,
        pendingBookingsMonthly,
        totalSales: totalSalesAmount,
        employees: categorizedEmployees,
        todayCheckInDetails,
        groupBookingDetails,
        lateInOutDetails,
        todayCheckedOutDetails: pendingTodayCheckedOutDetails,
        extendedDetails,
        lateCheckOutDetails,
        cleaningRoomDetails: roomDetails.cleaning || [],
        totalRooms,
        availableRooms,
        occupiedRooms,
        underMaintenanceRooms,
        cleaningRooms,
        availableRoomDetails: roomDetails.available || [],
        underMaintenanceRoomDetails: roomDetails.underMaintenance || [],
        OccupiedNotMove,
        transferredRoomDetails: roomDetails.transferred || [],
        occupiedRoomDetails: updatedRoomDetails,
        rooms: processedRoomData,
        floors,
        broomNotifications,
        pendingBroomNotifications,
        cleanupNotifications,
        hasValidNotifications: updatedRoomDetails.some((room) => room.deviceStatus === 'on' || room.completedTimestamp),
        transferLogs,
        timeAgo: DashboardModel.timeAgo,
      });

    } catch (error) {
      console.error('Error fetching dashboard data:', error);
      res.status(500).render('error', { message: 'Server error' });
    }
  }

  // Real data for the navbar's Notifications (bell) and Cleaning Notifications
  // (broom) dropdowns - polled from navbar.ejs on every page, not just Dashboard.
  static async getNavbarNotifications(req, res) {
    try {
      const data = await DashboardModel.getNavbarNotifications(req.propertyId);
      res.json({ success: true, ...data });
    } catch (error) {
      console.error('Error fetching navbar notifications:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Complaints/Requests/Remarks summary counts
  static async getComplaintRequestSummary(req, res) {
    try {
      const summary = await DashboardModel.getComplaintRequestSummary();
      res.json({ success: true, data: summary });
    } catch (error) {
      console.error('Error fetching complaint/request summary:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Get all complaints
  static async getAllComplaints(req, res) {
    try {
      const complaints = await DashboardModel.getAllComplaints();
      res.json({ success: true, data: complaints });
    } catch (error) {
      console.error('Error fetching all complaints:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Get all requests
  static async getAllRequests(req, res) {
    try {
      const requests = await DashboardModel.getAllRequests();
      res.json({ success: true, data: requests });
    } catch (error) {
      console.error('Error fetching all requests:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Get all remarks
  static async getAllRemarks(req, res) {
    try {
      const remarks = await DashboardModel.getAllRemarks();
      res.json({ success: true, data: remarks });
    } catch (error) {
      console.error('Error fetching all remarks:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Check if room is occupied before check-in
  static async checkRoomOccupied(req, res) {
    try {
      const { BookingID } = req.body;
      
      if (!BookingID) {
        return res.status(400).json({
          success: false,
          message: 'BookingID is required'
        });
      }

      const BookingModel = require('../models/bookingModel');
      const result = await BookingModel.checkRoomOccupied(BookingID);
      
      res.json({
        success: true,
        isOccupied: result.isOccupied || false,
        isCleaning: result.isCleaning || false,
        message: result.message,
        data: result.occupiedBooking || null,
        roomNumber: result.roomNumber || null
      });
    } catch (error) {
      console.error('Error checking room occupancy:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Get security deposit for a booking
  static async getSecurityDeposit(req, res) {
    try {
      const { bookingId } = req.params;
      const deposit = await DashboardModel.getSecurityDeposit(bookingId);
      res.json({ success: true, data: deposit });
    } catch (error) {
      console.error('Error fetching security deposit:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Undo security deposit refund (manual or via checkout revert)
  static async revertSecurityDepositRefund(req, res) {
    try {
      const { BookingID } = req.body;

      if (!BookingID) {
        return res.status(400).json({ success: false, message: 'Booking ID is required.' });
      }

      const result = await DashboardModel.revertSecurityDepositRefund(BookingID);

      if (result.reverted) {
        res.json({
          success: true,
          message: 'Security deposit refund has been undone. Deposit is on hold again.',
          data: result
        });
      } else {
        res.status(400).json({
          success: false,
          message: 'No refunded security deposit found to undo.'
        });
      }
    } catch (error) {
      console.error('Error reverting security deposit refund:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Process security deposit refund at checkout
  static async refundSecurityDepositAtCheckout(req, res) {
    try {
      const { BookingID, action, deductAmount, applyRemainderToBalance, remarks } = req.body;
      const encodedBy = req.user?.userId;

      if (!BookingID) {
        return res.status(400).json({ success: false, message: 'Booking ID is required.' });
      }
      if (!action) {
        return res.status(400).json({ success: false, message: 'Refund action is required.' });
      }

      const result = await DashboardModel.processSecurityDepositAtCheckout(BookingID, {
        action,
        deductAmount,
        applyRemainderToBalance: !!applyRemainderToBalance,
        remarks,
        encodedBy
      });

      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error) {
      console.error('Error processing security deposit at checkout:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Check in guest with security deposit
  static async checkInWithSecurityDeposit(req, res) {
    try {
      const { BookingID, depositAmount, paymentMethod, remarks, earlyCheckInFee, earlyFeePayLater } = req.body;
      const encodedBy = req.user?.userId;

      if (!BookingID) {
        return res.status(400).json({ success: false, message: 'Booking ID is required.' });
      }

      const result = await DashboardModel.checkInWithSecurityDeposit(BookingID, {
        depositAmount,
        paymentMethod,
        remarks,
        earlyCheckInFee,
        earlyFeePayLater: earlyFeePayLater === true || earlyFeePayLater === 'true',
        encodedBy
      });

      if (result.success) {
        res.json(result);
      } else {
        res.status(400).json(result);
      }
    } catch (error) {
      console.error('Error checking in with security deposit:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Update booking status controller
  // POST /dashboard/booking/out-pending { bookingId } - the third answer of the "past check-out time" notice
  static async markOutPending(req, res) {
    try {
      const { bookingId } = req.body || {};
      if (!bookingId) return res.status(400).json({ success: false, message: 'bookingId is required.' });
      const result = await DashboardModel.markOutPending(bookingId, req.user?.userId || null, req.propertyId);
      if (!result.success) return res.status(409).json(result);
      try {
        await require('../utils/activityLogger').logActivity(req, {
          module: 'booking', action: 'BOOKING_PENDING', entityType: 'booking', entityId: bookingId, bookingId,
          propertyId: req.propertyId || null,
          description: `Marked Pending (not checked out, guest outside) — Booking #${bookingId} · ${result.guest || 'Guest'} (Room ${result.roomNumber || '-'})`
        });
      } catch (e) { console.error('Pending log failed:', e.message); }
      res.json({ success: true, ...result });
    } catch (error) {
      console.error('Error marking the booking Pending:', error);
      res.status(500).json({ success: false, message: 'Could not mark the booking Pending.' });
    }
  }

  static async updateBookingStatus(req, res) {
    try {
      const { BookingID, status, lateCheckOut } = req.body;

      if (status === 'check-Out') {
        const frozen = await require('../helpers/overdueRooms').frozenBy(BookingID);
        if (frozen) return res.status(409).json({ success: false, message: frozen });
      }
      
      // Convert empty string to null for lateCheckOut
      const processedLateCheckOut = lateCheckOut === '' ? null : lateCheckOut;
      
      const success = await DashboardModel.updateBookingStatus(BookingID, status, processedLateCheckOut, req.user?.userId);
      
      if (success) {
        res.json({
          success: true,
          message: `Booking ${BookingID} status updated to ${status}`,
          data: { BookingID, status, lateCheckOut: processedLateCheckOut }
        });
      } else {
        res.status(400).json({
          success: false,
          message: 'Failed to update booking status'
        });
      }
    } catch (error) {
      console.error('Error updating booking status:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Update room status controller
  static async updateRoomStatus(req, res) {
    try {
      const { roomId } = req.params;
      const { status } = req.body;
      
      const success = await DashboardModel.updateRoomStatus(roomId, status);
      
      if (success) {
        res.json({
          success: true,
          message: `Room ${roomId} status updated to ${status}`,
          data: { roomId, status }
        });
      } else {
        res.status(400).json({
          success: false,
          message: 'Failed to update room status'
        });
      }
    } catch (error) {
      console.error('Error updating room status:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Bulk room status update ("Clean All Rooms" button on the Cleaning Room tab)
  static async updateRoomStatusBulk(req, res) {
    try {
      const { roomIds, status } = req.body;

      if (!Array.isArray(roomIds) || roomIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'roomIds must be a non-empty array'
        });
      }

      const updatedCount = await DashboardModel.updateRoomStatusBulk(roomIds, status);

      res.json({
        success: true,
        message: `${updatedCount} room(s) updated to status ${status}`,
        updatedCount
      });
    } catch (error) {
      console.error('Error updating room status in bulk:', error.message);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Room monitoring controller
  static async getRoomMonitoring(req, res) {
    try {
      const propertyId = await resolvePropertyId(req);
      const isPoolVilla = !!res.locals.isGuestPricing;
      const floors = await DashboardModel.getRoomMonitoringData(propertyId, isPoolVilla);
      res.json({ floors });
    } catch (error) {
      console.error('Error getting room monitoring data:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Get available rooms for transfer
  static async getAvailableRoomsForTransfer(req, res) {
    try {
      const { currentRoom, checkOutDate, bookingId } = req.query;

      if (!currentRoom || !checkOutDate) {
        return res.status(400).json({
          success: false,
          message: 'Missing required parameters'
        });
      }

      const availableRooms = await DashboardModel.getAvailableRoomsForTransfer(currentRoom, checkOutDate, bookingId || null, req.propertyId);
      
      res.json(availableRooms);
    } catch (error) {
      console.error('Error getting available rooms for transfer:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

   // Get transfer logs for a booking
  static async getTransferLogs(req, res) {
    try {
      const { bookingId } = req.params;
      
      console.log('getTransferLogs called with bookingId:', bookingId);
      
      if (!bookingId) {
        console.log('Missing booking ID in request');
        return res.status(400).json({
          success: false,
          message: 'Missing booking ID'
        });
      }

      console.log('Calling DashboardModel.getTransferLogsForBooking with bookingId:', bookingId);
      const transferLogs = await DashboardModel.getTransferLogsForBooking(bookingId);
      
      console.log('Transfer logs result:', transferLogs);
      console.log('Transfer logs length:', transferLogs ? transferLogs.length : 'null');
      
      res.json(transferLogs);
    } catch (error) {
      console.error('Error getting transfer logs:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }
  // Room transfer controller
  static async transferRoom(req, res) {
    try {
      const { bookingId, oldRoomId, newRoomId, transferDate } = req.body;
      // the price of the remaining nights in the new room, as confirmed in the transfer window (empty = the price stays)
      const rawPrice = req.body.newRoomPrice;
      const newRoomPrice = rawPrice === undefined || rawPrice === null || rawPrice === '' ? null : Number(String(rawPrice).replace(/,/g, ''));
      if (newRoomPrice !== null && (!Number.isFinite(newRoomPrice) || newRoomPrice < 0)) {
        return res.status(400).json({ success: false, message: 'The new room price is not a valid amount.' });
      }
      
      if (!bookingId || !oldRoomId || !newRoomId || !transferDate) {
        return res.status(400).json({
          success: false,
          message: 'Missing required parameters for room transfer'
        });
      }

      {
        const BookingModelGuard = require('../models/bookingModel');
        const blocked = await BookingModelGuard.findOutOfOrderRoom({ roomIds: [newRoomId], propertyId: req.propertyId });
        if (blocked) return res.status(409).json({ success: false, message: blocked.message || `Room ${blocked.roomNumber} is ${blocked.label || 'Out of order'}, so a booking cannot be moved there.` });
      }
      {
        const leaveMsg = await require('../helpers/overdueRooms').leaveBlockedBy(bookingId);
        if (leaveMsg) return res.status(409).json({ success: false, message: leaveMsg });
      }
      const success = await DashboardModel.transferRoom(bookingId, oldRoomId, newRoomId, transferDate, req.user?.userId || null, req.propertyId, newRoomPrice);
      
      if (success) {
        await require('../helpers/applyGuestCredit').applyCreditAfterMove([bookingId], req.propertyId, req.user?.userId || null);
        // Get the io instance from the app
        const io = req.app.get('io');
        
        // Emit Socket.IO event for real-time dashboard updates
        if (io) {
          io.to('dashboard-room').emit('dashboard-refresh', {
            action: 'booking-status-updated',
            message: 'Room transferred successfully',
            data: { bookingId, oldRoomId, newRoomId, transferDate }
          });
        }
        
        res.json({
          success: true,
          message: 'Room transferred successfully'
        });
      } else {
        res.status(400).json({
          success: false,
          message: 'Failed to transfer room'
        });
      }
    } catch (error) {
      console.error('Error transferring room:', error);
      res.status(500).json({
        success: false,
        message: 'Server error during room transfer'
      });
    }
  }

  // Get dashboard counts for real-time updates
  static async getDashboardCounts(req, res) {
    try {
      // Get all dashboard counts in parallel
      const [
        dashboardCounts,
        roomStatusesResults
      ] = await Promise.all([
        DashboardModel.getDashboardCounts(req.propertyId),
        DashboardModel.getRoomStatuses(req.propertyId)
      ]);

      // Extract counts from dashboard counts
      const {
        bookingToday,
        todayCheckedIn,
        todayCheckedOut,
        extended,
        lateInOut,
        bookingMonthly,
        totalSales,
        lateCheckOut,
        occupiedNotMove
      } = dashboardCounts;

      const totalBookingsToday = bookingToday[0]?.totalBookingsToday || 0;
      const TODAY_CHECKEDIN = todayCheckedIn[0]?.TODAY_CHECKEDIN || 0;
      const TODAY_CHECKEDOUT = todayCheckedOut[0]?.TODAY_CHECKEDOUT || 0;
      const EXTENDED = extended[0]?.EXTENDED || 0;
      const LATE_IN_OUT = lateInOut[0]?.TotalLateInOut || 0;
      const totalBookingsMonthly = bookingMonthly[0]?.totalBookingsMonthly || 0;
      const completedBookingsMonthly = bookingMonthly[0]?.completedBookingsMonthly || 0;
      const pendingBookingsMonthly = bookingMonthly[0]?.pendingBookingsMonthly || 0;
      const LATE_CHECKOUT = lateCheckOut[0]?.LATE_CHECKOUT || 0;
      const OccupiedNotMove = occupiedNotMove[0]?.OccupiedNotMove || 0;

      // Extract room status counts
      const {
        totalRooms = 0,
        availableRooms = 0,
        occupiedRooms = 0,
        underMaintenanceRooms = 0,
        cleaningRooms = 0,
      } = roomStatusesResults[0] || {};

      res.json({
        success: true,
        data: {
          totalBookingsToday,
          todayCheckedIn: TODAY_CHECKEDIN,
          todayCheckedOut: TODAY_CHECKEDOUT,
          extended: EXTENDED,
          lateInOut: LATE_IN_OUT,
          totalBookingsMonthly,
          completedBookingsMonthly,
          pendingBookingsMonthly,
          lateCheckout: LATE_CHECKOUT,
          occupiedNotMove: OccupiedNotMove,
          totalRooms,
          availableRooms,
          occupiedRooms,
          underMaintenanceRooms,
          cleaningRooms
        }
      });
    } catch (error) {
      console.error('Error fetching dashboard counts:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching dashboard counts',
        error: error.message
      });
    }
  }

  // Check late check-out room availability
  static async checkLateCheckRoom(req, res) {
    try {
      const { roomId, checkoutDate, currentBookingId } = req.query;

      if (!roomId || !checkoutDate || !currentBookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      const result = await DashboardModel.checkLateCheckRoom(roomId, checkoutDate, currentBookingId, req.propertyId);
      res.json(result);
    } catch (error) {
      console.error('Error checking late check-out room availability:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Process late check-out
  static async processLateCheckout(req, res) {
    try {
      const { currentRoomId, newRoomId, bookingId, lateCheckoutFee } = req.body;

      if (!currentRoomId || !bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      if (newRoomId && String(newRoomId) !== String(currentRoomId)) {
        {
          const leaveMsg = await require('../helpers/overdueRooms').leaveBlockedBy(bookingId);
          if (leaveMsg) return res.status(409).json({ success: false, message: leaveMsg });
        }
        const BookingModelGuard = require('../models/bookingModel');
        const blocked = await BookingModelGuard.findOutOfOrderRoom({ roomIds: [newRoomId], propertyId: req.propertyId });
        if (blocked) return res.status(409).json({ success: false, message: blocked.message || `Room ${blocked.roomNumber} is ${blocked.label || 'Out of order'}, so the guest cannot be moved there.` });
      }

      const result = await DashboardModel.processLateCheckout(
        currentRoomId,
        newRoomId,
        bookingId,
        lateCheckoutFee,
        req.user?.userId || null
      );
      
      if (result.success) {
        res.json({ 
          success: true, 
          message: 'Late check-out processed successfully!',
          lateCheckoutFee: result.lateCheckoutFee,
          isFree: result.isFree
        });
      } else {
        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error processing late check-out:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Check room availability for extension
  static async checkExtendRoom(req, res) {
    try {
      const { roomId, checkoutDate, daysToExtend } = req.query;

      if (!roomId || !checkoutDate || !daysToExtend) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      const result = await DashboardModel.checkExtendRoom(roomId, checkoutDate, daysToExtend, req.propertyId);
      res.json(result);
    } catch (error) {
      console.error('Error checking room availability for extension:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Process stay extension
  static async extendStay(req, res) {
    try {
      const { roomId, checkoutDate, daysToExtend, bookingId, newRoomId, cost } = req.body;
      const userId = req.user?.userId || null;
      {
        const lock = await require('../helpers/overdueRooms').settleLock(bookingId);
        if (lock && lock.kind === 'missed') return res.status(409).json({ success: false, message: lock.message });   // (an overdue guest may be extended: a guest really staying)
      }

      if (!roomId || !checkoutDate || !daysToExtend || !bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      if (newRoomId && String(newRoomId) !== String(roomId)) {
        {
          const leaveMsg = await require('../helpers/overdueRooms').leaveBlockedBy(bookingId);
          if (leaveMsg) return res.status(409).json({ success: false, message: leaveMsg });
        }
        const BookingModelGuard = require('../models/bookingModel');
        const blocked = await BookingModelGuard.findOutOfOrderRoom({ roomIds: [newRoomId], propertyId: req.propertyId });
        if (blocked) return res.status(409).json({ success: false, message: blocked.message || `Room ${blocked.roomNumber} is ${blocked.label || 'Out of order'}, so the guest cannot be moved there.` });
      }

      const result = await DashboardModel.extendStay(roomId, checkoutDate, daysToExtend, bookingId, newRoomId, cost, userId);
      
      if (result.success) {
        // Get the io instance from the app
        const io = req.app.get('io');
        
        // Emit Socket.IO event for real-time dashboard updates
        if (io) {
          io.to('dashboard-room').emit('dashboard-refresh', {
            action: 'booking-extended',
            message: `Stay extended successfully by ${daysToExtend} day${daysToExtend > 1 ? 's' : ''}!`,
            data: {
              bookingId,
              roomId,
              daysExtended: daysToExtend,
              newCheckoutDate: result.newCheckoutDate,
              timestamp: new Date().toISOString()
            }
          });
        }
        
        res.json({ 
          success: true, 
          message: `Stay extended successfully by ${daysToExtend} day${daysToExtend > 1 ? 's' : ''}!`,
          newCheckoutDate: result.newCheckoutDate,
          totalDays: result.totalDays
        });
      } else {
        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error processing stay extension:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Get extended data for real-time updates
  static async getExtendedData(req, res) {
    try {
      const extendedDetails = await DashboardModel.getExtendedDetails(req.propertyId);
      
      res.json({
        success: true,
        data: extendedDetails
      });
    } catch (error) {
      console.error('Error fetching extended data:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Get occupied rooms for guest app
  // Get today checkout details (API endpoint)
  static async getTodayCheckoutDetails(req, res) {
    try {
      const propertyId = await resolvePropertyId(req);
      const todayCheckedOutDetails = await DashboardModel.getTodayCheckedOutDetails(propertyId);
      res.json({
        success: true,
        data: todayCheckedOutDetails,
        message: 'Today checkout details retrieved successfully'
      });
    } catch (error) {
      console.error('Error fetching today checkout details:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch today checkout details',
        error: error.message
      });
    }
  }

  // Get occupied rooms (API endpoint)
  static async getOccupiedRoomsAPI(req, res) {
    try {
      const propertyId = await resolvePropertyId(req);
      const roomDetails = await DashboardModel.getRoomDetails(propertyId);
      const occupiedRooms = roomDetails.occupied || [];
      res.json({
        success: true,
        data: occupiedRooms,
        message: 'Occupied rooms retrieved successfully'
      });
    } catch (error) {
      console.error('Error fetching occupied rooms:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch occupied rooms',
        error: error.message
      });
    }
  }

  // Get cleaning rooms (API endpoint)
  static async getCleaningRoomsAPI(req, res) {
    try {
      const propertyId = await resolvePropertyId(req);
      const roomDetails = await DashboardModel.getRoomDetails(propertyId);
      const cleaningRooms = roomDetails.cleaning || [];
      res.json({
        success: true,
        data: cleaningRooms,
        message: 'Cleaning rooms retrieved successfully'
      });
    } catch (error) {
      console.error('Error fetching cleaning rooms:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch cleaning rooms',
        error: error.message
      });
    }
  }

  // Get housekeeping summary (for housekeeping app)
  static async getHousekeepingSummary(req, res) {
    try {
      const propertyId = await resolvePropertyId(req);
      // Get all required data in parallel
      const [
        todayCheckedOutDetails,
        roomDetails,
        complaintRequestSummary
      ] = await Promise.all([
        DashboardModel.getTodayCheckedOutDetails(propertyId),
        DashboardModel.getRoomDetails(propertyId),
        DashboardModel.getComplaintRequestSummary().catch(() => ({ complaintsPending: 0, requestsPending: 0 }))
      ]);

      // Count today checkout
      const todayCheckout = todayCheckedOutDetails ? todayCheckedOutDetails.length : 0;

      // Count occupied rooms
      const occupied = roomDetails.occupied ? roomDetails.occupied.length : 0;

      // Count cleaning rooms (need cleaning)
      const needCleaning = roomDetails.cleaning ? roomDetails.cleaning.length : 0;

      // Count special requests (pending complaints + pending requests)
      const specialRequest = (complaintRequestSummary.complaintsPending || 0) + (complaintRequestSummary.requestsPending || 0);

      res.json({
        success: true,
        data: {
          todayCheckout,
          occupied,
          needCleaning,
          specialRequest
        },
        message: 'Housekeeping summary retrieved successfully'
      });
    } catch (error) {
      console.error('Error fetching housekeeping summary:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch housekeeping summary',
        error: error.message
      });
    }
  }

  static async getOccupiedRooms(req, res) {
    try {
      const propertyId = await resolvePropertyId(req);
      const roomDetails = await DashboardModel.getRoomDetails(propertyId);
      const occupiedRooms = roomDetails.occupied || [];
      
      // Format the data for the guest app
      const formattedRooms = occupiedRooms.map(room => ({
        ROOM_NUMBER: room.ROOM_NUMBER,
        NAME: room.CustomerName,
        CUSTOMER_NAME: room.CustomerName,
        CHECK_IN_DATE: room.CHECK_IN_DATE,
        CHECK_OUT_DATE: room.CHECK_OUT_DATE,
        TOTAL_DAYS: room.TotalDays,
        BOOKING_STATUS: room.BookingStatus,
        ROOM_TYPE: room.RoomType,
        ROOM_FLOOR: room.ROOM_FLOOR,
        GUEST_COUNT: room.GuestCount,
        CONFIRMATION_NUMBER: room.CONFIRMATION_NUMBER,
        BOOKING_CHANNEL: room.BOOKING_CHANNEL
      }));
      
      res.json({
        success: true,
        data: formattedRooms
      });
    } catch (error) {
      console.error('Error fetching occupied rooms:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }
}

module.exports = DashboardController;
