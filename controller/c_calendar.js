const CalendarModel = require('../models/calendarModel');
const RoomMoveModel = require('../models/roomMoveModel');
const ReduceStayModel = require('../models/reduceStayModel');
const RoomModel = require('../models/roomModel');
const ActivityLogModel = require('../models/activityLogModel');
const { logActivity } = require('../utils/activityLogger');
const { quoteRoomTransfer } = require('../helpers/roomTransferCharge');

// Best-effort "before" snapshot of a booking for the audit trail. Never throws.
async function snapshotBooking(bookingId) {
  try {
    if (!bookingId) return null;
    return (await CalendarModel.getBookingDetails(bookingId)) || null;
  } catch (e) {
    return null;
  }
}

class CalendarController {
  // Main calendar controller
  static async getCalendar(req, res) {
    try {
      // Get user from JWT token
      const user = req.user || null;
      const userId = user?.userId || null;
      const tabOrder = user?.TAB_ORDER || null;

      res.render('calendar/calendar', {
        title: 'Calendar',
        subTitle: 'Calendar',
        hideBreadcrumb: true,
        activePage: 'calendar',
        user,
        userId,
        tabOrder,
        script: `<script>document.body.setAttribute('data-user-id', '${userId}');</script>`
      });
    } catch (error) {
      console.error('Error fetching calendar data:', error);
      res.status(500).render('error', { message: 'Server error' });
    }
  }

  // Get bookings for FullCalendar
  static async getBookingsForCalendar(req, res) {
    try {
      const { start, end } = req.query;

      if (!start || !end) {
        return res.status(400).json({ success: false, message: 'Missing start or end date.' });
      }

      const events = await CalendarModel.getBookingsForCalendar(start, end, req.propertyId);
      res.json(events);
    } catch (error) {
      console.error('Error fetching bookings for calendar:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // NEW: Get optimized bookings for FullCalendar with pre-processed data
  static async getOptimizedBookingsForCalendar(req, res) {
    try {
      // Make start and end parameters optional to match original behavior
      const { start, end } = req.query;

      // Maintenance blocks past their check-out end by themselves (a failure here must not stop the calendar)
      try { await CalendarModel.finishPastMaintenance(req.propertyId); } catch (e) { console.error('finishPastMaintenance:', e.message); }

      // unpaid=1: every booking of all time that is not fully paid (the legend's unpaid counts)
      if (req.query.unpaid === '1') {
        const all = await CalendarModel.getOptimizedBookingsForCalendar(null, null, req.propertyId, { allTime: true });
        // not fully paid, or still checked in past the check-out day (the legend's "Need to Check Out")
        const { listOverdue, listMissed } = require('../helpers/overdueRooms');
        const overdueIds = new Set((await listOverdue(req.propertyId)).map((o) => String(o.bookingId)));
        (await listMissed(req.propertyId)).forEach((m) => overdueIds.add(String(m.bookingId)));   // ("Need to Check In")
        return res.json(all.filter((event) => event.extendedProps.paymentStatus !== 'paid' || overdueIds.has(String(event.id))));
      }

      // If no date range provided, get all bookings (like original endpoint)
      const events = await CalendarModel.getOptimizedBookingsForCalendar(start, end, req.propertyId);
      res.json(events);
    } catch (error) {
      console.error('Error fetching optimized bookings for calendar:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Get detailed bookings for a specific date
  static async getDetailedBookings(req, res) {
    try {
      const { date } = req.query;

      if (!date) {
        console.log('Missing date parameter');
        return res.status(400).json({ success: false, message: 'Missing date parameter.' });
      }

      // console.log(`Fetching bookings for date: ${date}`); // Debugging

      const bookings = await CalendarModel.getDetailedBookings(date, req.propertyId);
      res.json({ success: true, bookings });
    } catch (error) {
      console.error('Error fetching detailed bookings:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Update booking - ENHANCED with better validation and error handling
  static async updateBooking(req, res) {
    try {
      const { 
        id, 
        room, 
        checkIn, 
        checkOut, 
        isExtended, 
        originalCheckOut, 
        extensionDate,
        isRoomTransfer = false,
        oldRoomNumber = null,
        newRoomId = null 
      } = req.body;
      
      // the price of the nights in the new room, as confirmed in the transfer window (empty = the price stays)
      const rawRoomPrice = req.body.newRoomPrice;
      const newRoomPrice = rawRoomPrice === undefined || rawRoomPrice === null || rawRoomPrice === '' ? null : Number(String(rawRoomPrice).replace(/,/g, ''));
      if (newRoomPrice !== null && (!Number.isFinite(newRoomPrice) || newRoomPrice < 0)) {
        return res.status(400).json({ success: false, message: 'The new room price is not a valid amount.' });
      }

      // a booking that has to be settled (overdue guest / reservation never checked in) is not dragged or stretched around the restriction
      {
        const lock = await require('../helpers/overdueRooms').settleLock(id);
        if (lock) return res.status(409).json({ success: false, message: lock.message });
      }

      // Enhanced input validation
      const validation = CalendarController.validateBookingUpdate({ id, room, checkIn, checkOut });
      if (!validation.isValid) {
        return res.status(400).json({ 
          success: false, 
          message: 'Validation failed',
          errors: validation.errors 
        });
      }

      // console.log('📥 Calendar API processing update:', { 
      //   bookingId: id, 
      //   room, 
      //   checkIn, 
      //   checkOut, 
      //   isExtended,
      //   isRoomTransfer,
      //   oldRoomNumber,
      //   newRoomId
      // });

      // dragged / moved to ANOTHER room that is Out of order: not allowed
      if (isRoomTransfer || (oldRoomNumber && String(oldRoomNumber) !== String(room))) {
        const leaveMsg = await require('../helpers/overdueRooms').leaveBlockedBy(id);
        if (leaveMsg) return res.status(409).json({ success: false, message: leaveMsg });
        const BookingModelOoo = require('../models/bookingModel');
        const ooo = await BookingModelOoo.findOutOfOrderRoom({ roomIds: newRoomId ? [newRoomId] : [], roomNumbers: room ? [room] : [], propertyId: req.propertyId });
        if (ooo) return res.status(409).json({ success: false, message: ooo.message || `Room ${ooo.roomNumber} is ${ooo.label || 'Out of order'}, so it cannot be booked. Set it to Available in Rooms first.` });
      }

      const beforeSnapshot = await snapshotBooking(id);

      const result = await CalendarModel.updateBooking(
        id,
        room,
        checkIn,
        checkOut,
        {
          isExtended: Boolean(isExtended),
          originalCheckOut: originalCheckOut || null,
          extensionDate: extensionDate || null,
          isRoomTransfer: Boolean(isRoomTransfer),
          oldRoomNumber: oldRoomNumber || null,
          newRoomId: newRoomId || null,
          userId: req.user?.userId || null,
          newRoomPrice
        },
        req.propertyId
      );
      
      if (result && result.success) {
        // Emit Socket.IO event for real-time updates
        const io = req.app.get('io');
        if (io) {
          let action = 'booking-updated';
          let message = 'Booking updated successfully';
          
          if (isExtended && originalCheckOut) {
            action = 'booking-extended';
            message = 'Booking extended successfully';
          }
          
          const eventData = {
            action,
            message,
            data: { 
              bookingId: id, 
              newRoom: room, 
              checkIn, 
              checkOut,
              isRoomTransfer: result.isRoomTransfer,
              isExtended: isExtended,
              originalCheckOut: originalCheckOut,
              timestamp: new Date().toISOString()
            }
          };
          
          io.to('dashboard-room').emit('dashboard-refresh', eventData);
          // Also emit to calendar for real-time updates
          io.emit('calendar-booking-updated', eventData);
        }
        
        const resolvedAction = (isExtended && originalCheckOut)
          ? 'BOOKING_EXTEND'
          : ((Boolean(isRoomTransfer) || result.isRoomTransfer) ? 'ROOM_TRANSFER' : 'UPDATE');

        await logActivity(req, {
          module: 'calendar',
          action: resolvedAction,
          entityType: 'booking',
          entityId: id,
          description: `Booking #${id} ${resolvedAction === 'ROOM_TRANSFER' ? 'transferred to' : 'updated - room'} ${room}, ${checkIn} → ${checkOut}`,
          oldData: beforeSnapshot,
          newData: {
            id, room, checkIn, checkOut,
            isExtended: Boolean(isExtended),
            originalCheckOut: originalCheckOut || null,
            isRoomTransfer: Boolean(isRoomTransfer) || Boolean(result.isRoomTransfer),
            oldRoomNumber, newRoomId
          }
        });

        res.json({
          success: true,
          message: result.isRoomTransfer
            ? 'Room transfer completed successfully.'
            : 'Booking updated successfully.',
          data: {
            bookingId: id,
            isRoomTransfer: result.isRoomTransfer,
            isExtended: Boolean(isExtended),
            priceDifference: result.priceDifference || 0
          }
        });
      } else {
        await logActivity(req, {
          module: 'calendar',
          action: 'UPDATE',
          entityType: 'booking',
          entityId: id,
          status: 'FAILED',
          description: `Failed to update booking #${id} (room ${room}, ${checkIn} → ${checkOut})`,
          oldData: beforeSnapshot,
          newData: { id, room, checkIn, checkOut }
        });

        res.status(400).json({
          success: false,
          message: 'Failed to update booking. Please check if the booking exists and you have permission to modify it.',
          errorCode: 'BOOKING_UPDATE_FAILED'
        });
      }
    } catch (error) {
      console.error('❌ Calendar booking update error:', {
        error: error.message,
        stack: error.stack,
        bookingData: { id: req.body.id, room: req.body.room, checkIn: req.body.checkIn, checkOut: req.body.checkOut }
      });

      await logActivity(req, {
        module: 'calendar',
        action: 'UPDATE',
        entityType: 'booking',
        entityId: req.body?.id,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error updating booking #${req.body?.id}`,
        newData: { id: req.body?.id, room: req.body?.room, checkIn: req.body?.checkIn, checkOut: req.body?.checkOut }
      });

      // Determine error type and provide appropriate response
      let errorMessage = 'Internal server error occurred';
      let statusCode = 500;

      if (error.code === 'ER_DUP_ENTRY') {
        errorMessage = 'Room conflict detected. Please choose a different room or time slot.';
        statusCode = 409;
      } else if (error.code === 'ER_NO_REFERENCED_ROW_2') {
        errorMessage = 'Invalid booking or room reference.';
        statusCode = 404;
      } else if (error.code === 'ECONNREFUSED') {
        errorMessage = 'Unable to connect to database. Please try again.';
        statusCode = 503;
      }

      res.status(statusCode).json({
        success: false,
        message: errorMessage,
        errorCode: 'BOOKING_UPDATE_SERVER_ERROR',
        timestamp: new Date().toISOString()
      });
    }
  }

  // Input validation helper
  static validateBookingUpdate(data) {
    const errors = [];
    const { id, room, checkIn, checkOut } = data;

    // Required fields check
    if (!id || !room || !checkIn || !checkOut) {
      errors.push('All fields are required (id, room, checkIn, checkOut)');
    }

    // Data type validation
    if (id && !/^\d+$/.test(id)) {
      errors.push('Booking ID must be a valid number');
    }

    // Date validation
    if (checkIn && checkOut) {
      const checkInDate = new Date(checkIn);
      const checkOutDate = new Date(checkOut);
      const earliest = new Date(Date.now() - 6 * 3600 * 1000);   // the hotel day turns at 6 AM
      earliest.setHours(0, 0, 0, 0);
      earliest.setDate(earliest.getDate() - 1);                  // and one day back can still be booked

      if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
        errors.push('Invalid date format');
      } else {
        if (checkInDate < earliest) {
          errors.push('Check-in date can only be one day back at most');
        }
        if (checkOutDate <= checkInDate) {
          errors.push('Check-out date must be after check-in date');
        }
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  // Get available rooms
  static async getAvailableRooms(req, res) {
    try {
      const rooms = await CalendarModel.getAvailableRooms(req.propertyId);
      res.json({ success: true, rooms });
    } catch (error) {
      console.error('Error fetching available rooms:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Get rooms
  static async getRooms(req, res) {
    try {
      const rooms = await CalendarModel.getAllRooms(req.propertyId);
      // console.log('📅 Rooms data:', rooms);
      // console.log('📅 Rooms data type:', typeof rooms);
      // console.log('📅 Rooms is array:', Array.isArray(rooms));
      res.json(rooms);
    } catch (error) {
      console.error('Error fetching rooms:', error);
      res.status(500).json({ error: 'Failed to fetch rooms' });
    }
  }

  // Get bookings
  static async getBookings(req, res) {
    try {
      const bookings = await CalendarModel.getAllBookings(null, req.propertyId);
      // console.log('📅 Bookings data:', bookings);
      res.json(bookings);
    } catch (error) {
      console.error('Error fetching bookings:', error);
      res.status(500).json({ error: 'Failed to fetch bookings' });
    }
  }

  // "Move Rooms": body { moves: [{ bookingId, newRoomId }], dryRun }. All the bookings move or none does.
  static async moveRooms(req, res) {
    try {
      const { moves, dryRun } = req.body || {};
      const valid = Array.isArray(moves) && moves.length > 0 && moves.length <= 100
        && moves.every((m) => m && Number.isInteger(Number(m.bookingId)) && Number(m.bookingId) > 0
          && Number.isInteger(Number(m.newRoomId)) && Number(m.newRoomId) > 0)
        && new Set(moves.map((m) => Number(m.bookingId))).size === moves.length;
      if (!valid) return res.status(400).json({ success: false, message: 'Nothing to move.' });
      if (!req.propertyId) return res.status(400).json({ success: false, message: 'No active property.' });

      const checkOnly = dryRun === true || dryRun === 'true';
      const result = await RoomMoveModel.moveRooms({ moves, propertyId: req.propertyId, userId: req.user?.userId || null, dryRun: checkOnly });

      if (result.success && !checkOnly) {
        for (const m of result.moves) {
          await logActivity(req, {
            module: 'calendar',
            action: 'ROOM_TRANSFER',
            entityType: 'booking',
            entityId: m.bookingId,
            description: `Booking #${m.bookingId} moved from room ${m.fromRoom} to room ${m.toRoom} (Move Rooms)`,
            oldData: { roomId: m.fromRoomId, room: m.fromRoom },
            newData: { roomId: m.toRoomId, room: m.toRoom }
          });
        }
        const io = req.app.get('io');
        if (io) {
          const eventData = { action: 'booking-updated', message: 'Rooms moved', data: { moves: result.moves, isRoomTransfer: true, timestamp: new Date().toISOString() } };
          io.to('dashboard-room').emit('dashboard-refresh', eventData);
          io.emit('calendar-booking-updated', eventData);
        }
      }
      return res.json(result);
    } catch (error) {
      console.error('Error moving rooms:', error);
      return res.status(500).json({ success: false, message: 'Server error. Nothing was moved.' });
    }
  }

  // Get available rooms for transfer
  static async getTransferAvailableRooms(req, res) {
    try {
      const { currentRoom, checkOutDate } = req.query;

      if (!currentRoom || !checkOutDate) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing currentRoom or checkOutDate parameter.' 
        });
      }

      // Get available rooms for transfer using the same logic as dashboard
      const availableRooms = await CalendarModel.getTransferAvailableRooms(currentRoom, checkOutDate, req.propertyId);
      res.json(availableRooms);
    } catch (error) {
      console.error('Error fetching transfer available rooms:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // What a room move costs (helpers/roomTransferCharge.js): the transfer window shows it and lets staff change the new price.
  // Read only. POST { bookingId, newRoomId, transferDate }
  static async transferQuote(req, res) {
    try {
      const { bookingId, newRoomId, transferDate, checkIn, checkOut } = req.body || {};
      if (!Number(bookingId) || !Number(newRoomId)) return res.status(400).json({ success: false, message: 'Booking and new room are required.' });
      const quote = await quoteRoomTransfer({ bookingId: Number(bookingId), newRoomId: Number(newRoomId), transferDate: transferDate || new Date(), propertyId: req.propertyId, checkIn: checkIn || null, checkOut: checkOut || null });
      if (!quote) return res.status(404).json({ success: false, message: 'Booking or room not found.' });
      res.json({ success: true, data: quote });
    } catch (error) {
      console.error('Error quoting room transfer:', error);
      res.status(500).json({ success: false, message: 'Failed to work out the transfer price.' });
    }
  }

  // Transfer room
  static async transferRoom(req, res) {
    try {
      const { bookingId, oldRoomNumber, newRoomId, transferDate } = req.body;
      // the price of the remaining nights in the new room, as confirmed in the transfer window (empty = the price stays)
      const rawPrice = req.body.newRoomPrice;
      const newRoomPrice = rawPrice === undefined || rawPrice === null || rawPrice === '' ? null : Number(String(rawPrice).replace(/,/g, ''));
      if (newRoomPrice !== null && (!Number.isFinite(newRoomPrice) || newRoomPrice < 0)) {
        return res.status(400).json({ success: false, message: 'The new room price is not a valid amount.' });
      }

      if (!bookingId || !oldRoomNumber || !newRoomId || !transferDate) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters for room transfer.' 
        });
      }

      {
        const leaveMsg = await require('../helpers/overdueRooms').leaveBlockedBy(bookingId);
        if (leaveMsg) return res.status(409).json({ success: false, message: leaveMsg });
      }

      // console.log('🔄 Calendar transfer request:', { bookingId, oldRoomNumber, newRoomId, transferDate });

      const beforeSnapshot = await snapshotBooking(bookingId);

      // Process room transfer using the same logic as dashboard
      {
        const BookingModelOoo = require('../models/bookingModel');
        const ooo = await BookingModelOoo.findOutOfOrderRoom({ roomIds: [newRoomId], propertyId: req.propertyId });
        if (ooo) return res.status(409).json({ success: false, message: ooo.message || `Room ${ooo.roomNumber} is ${ooo.label || 'Out of order'}, so it cannot be booked. Set it to Available in Rooms first.` });
      }
      const result = await CalendarModel.transferRoom(bookingId, oldRoomNumber, newRoomId, transferDate, req.propertyId, req.user?.userId || null, newRoomPrice);
      if (!result.success) return res.status(409).json({ success: false, message: result.error || 'Room transfer failed.' });

      if (result.success) {
        await logActivity(req, {
          module: 'calendar',
          action: 'ROOM_TRANSFER',
          entityType: 'booking',
          entityId: bookingId,
          description: `Booking #${bookingId} transferred from room ${oldRoomNumber} to room id ${newRoomId} on ${transferDate}`,
          oldData: beforeSnapshot,
          newData: { bookingId, oldRoomNumber, newRoomId, transferDate, newRoomPrice, priceDifference: result.priceDifference }
        });

        // Calendar transfer successful
        res.json({
          success: true,
          message: result.message,
          priceDifference: result.priceDifference
        });
      } else {
        await logActivity(req, {
          module: 'calendar',
          action: 'ROOM_TRANSFER',
          entityType: 'booking',
          entityId: bookingId,
          status: 'FAILED',
          description: `Failed room transfer for booking #${bookingId}`,
          errorMessage: result.error || null,
          oldData: beforeSnapshot,
          newData: { bookingId, oldRoomNumber, newRoomId, transferDate }
        });

        // console.log('❌ Calendar transfer failed:', result);
        res.status(400).json({ error: result.error });
      }
    } catch (error) {
      console.error('❌ Error transferring room:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'ROOM_TRANSFER',
        entityType: 'booking',
        entityId: req.body?.bookingId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error transferring room for booking #${req.body?.bookingId}`,
        newData: {
          bookingId: req.body?.bookingId,
          oldRoomNumber: req.body?.oldRoomNumber,
          newRoomId: req.body?.newRoomId,
          transferDate: req.body?.transferDate
        }
      });
      
      // Provide more specific error messages based on error type
      let errorMessage = 'Server error occurred during room transfer.';
      if (error.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD') {
        errorMessage = 'Database field type mismatch. Please contact support.';
      } else if (error.code === 'ER_NO_REFERENCED_ROW_2') {
        errorMessage = 'Referenced room or booking not found.';
      } else if (error.code === 'ER_DUP_ENTRY') {
        errorMessage = 'Duplicate entry detected.';
      }
      
      res.status(500).json({
        success: false,
        message: errorMessage,
        error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
      });
    }
  }

  // Get transfer logs for a booking
  static async getTransferLogs(req, res) {
    try {
      const { bookingId } = req.params;

      if (!bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing bookingId parameter.' 
        });
      }

      const transferLogs = await CalendarModel.getTransferLogs(bookingId);
      res.json(transferLogs);
    } catch (error) {
      console.error('Error fetching transfer logs:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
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

      const result = await CalendarModel.checkExtendRoom(roomId, checkoutDate, daysToExtend, req.propertyId);
      res.json(result);
    } catch (error) {
      console.error('Error checking room availability for extension:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Extend stay
  static async extendStay(req, res) {
    try {
      const { currentRoomId, newRoomId, daysToExtend, bookingId, cost } = req.body;
      const userId = req.user?.userId || null;
      {
        const lock = await require('../helpers/overdueRooms').settleLock(bookingId);
        if (lock && lock.kind === 'missed') return res.status(409).json({ success: false, message: lock.message });   // (an overdue guest may be extended: that is a guest really staying)
      }

      if (!currentRoomId || !daysToExtend || !bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters for extension.' 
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

      const beforeSnapshot = await snapshotBooking(bookingId);

      const result = await CalendarModel.extendStay(currentRoomId, newRoomId, daysToExtend, bookingId, cost, userId);

      if (result.success) {
        await logActivity(req, {
          module: 'calendar',
          action: 'BOOKING_EXTEND',
          entityType: 'booking',
          entityId: bookingId,
          description: `Booking #${bookingId} stay extended by ${daysToExtend} day(s)${newRoomId ? ` (moved to room id ${newRoomId})` : ''}`,
          oldData: beforeSnapshot,
          newData: { currentRoomId, newRoomId, daysToExtend, bookingId, cost }
        });

        res.json({ success: true, message: 'Stay extended successfully!' });
      } else {
        await logActivity(req, {
          module: 'calendar',
          action: 'BOOKING_EXTEND',
          entityType: 'booking',
          entityId: bookingId,
          status: 'FAILED',
          description: `Failed to extend stay for booking #${bookingId}`,
          errorMessage: result.message || null,
          oldData: beforeSnapshot,
          newData: { currentRoomId, newRoomId, daysToExtend, bookingId, cost }
        });

        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error extending stay:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'BOOKING_EXTEND',
        entityType: 'booking',
        entityId: req.body?.bookingId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error extending stay for booking #${req.body?.bookingId}`,
        newData: {
          currentRoomId: req.body?.currentRoomId,
          newRoomId: req.body?.newRoomId,
          daysToExtend: req.body?.daysToExtend,
          bookingId: req.body?.bookingId,
          cost: req.body?.cost
        }
      });

      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Reduce stay: what shortening this booking would do (nothing is changed)
  static async reduceStayPreview(req, res) {
    try {
      const { bookingId, checkOut } = req.query;
      if (!bookingId) return res.status(400).json({ success: false, message: 'Missing bookingId parameter.' });
      const plan = await ReduceStayModel.plan(bookingId, checkOut, req.propertyId);
      res.json({ success: true, plan });
    } catch (error) {
      if (!error.refused) console.error('Error previewing reduced stay:', error);
      res.status(error.refused ? 400 : 500).json({ success: false, message: error.refused ? error.message : 'Server error' });
    }
  }

  static async reduceStay(req, res) {
    const { bookingId, checkOut, mode } = req.body || {};
    try {
      if (!bookingId) return res.status(400).json({ success: false, message: 'Missing booking ID.' });
      {
        const lock = await require('../helpers/overdueRooms').settleLock(bookingId);
        if (lock && lock.kind === 'missed') return res.status(409).json({ success: false, message: lock.message });
      }
      const beforeSnapshot = await snapshotBooking(bookingId);
      const result = await ReduceStayModel.apply({ bookingId, newCheckOut: checkOut, mode, userId: req.user?.userId || null, propertyId: req.propertyId });
      const peso = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2 });
      const moneyNote = result.mode === 'keep' ? 'no refund, same charges' : result.refunded > 0 ? `refund ${peso(result.refunded)}` : `charges reduced by ${peso(result.netChange)}`;
      await logActivity(req, {
        module: 'calendar',
        action: 'BOOKING_REDUCE',
        entityType: 'booking',
        entityId: bookingId,
        description: `Booking #${bookingId}${result.room ? ` (Room ${result.room})` : ''} stay reduced: check-out ${result.checkOut} → ${result.newCheckOut} (${result.removedNights} night(s) removed, ${moneyNote})`,
        oldData: beforeSnapshot,
        newData: { bookingId, checkOut: result.newCheckOut, removedNights: result.removedNights, mode: result.mode, refunded: result.refunded, total: result.newTotal }
      });
      res.json({ success: true, result });
    } catch (error) {
      if (!error.refused) console.error('Error reducing stay:', error);
      await logActivity(req, {
        module: 'calendar', action: 'BOOKING_REDUCE', entityType: 'booking', entityId: bookingId, status: 'FAILED',
        description: `Failed to reduce the stay of booking #${bookingId}`, errorMessage: error.message, newData: { bookingId, checkOut, mode }
      });
      res.status(error.refused ? 400 : 500).json({ success: false, message: error.refused ? error.message : 'Server error' });
    }
  }

  // Get booking extensions
  static async getBookingExtensions(req, res) {
    try {
      const { bookingId } = req.query;

      if (!bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing bookingId parameter.' 
        });
      }

      const extensions = await CalendarModel.getBookingExtensions(bookingId);
      res.json({ success: true, extensions });
    } catch (error) {
      console.error('Error fetching booking extensions:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Remove booking extension
  static async removeBookingExtension(req, res) {
    try {
      const { extensionId, bookingId } = req.body;

      if (!extensionId || !bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      const result = await CalendarModel.removeBookingExtension(extensionId, bookingId);

      await logActivity(req, {
        module: 'calendar',
        action: 'DELETE',
        bookingId,
        entityType: 'booking_extension',
        entityId: extensionId,
        status: (result && result.success === false) ? 'FAILED' : 'SUCCESS',
        description: `Removed extension #${extensionId} from booking #${bookingId}`,
        errorMessage: (result && result.success === false) ? (result.message || null) : null,
        newData: { extensionId, bookingId }
      });

      res.json(result);
    } catch (error) {
      console.error('Error removing booking extension:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'DELETE',
        bookingId: req.body?.bookingId,
        entityType: 'booking_extension',
        entityId: req.body?.extensionId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error removing extension #${req.body?.extensionId} from booking #${req.body?.bookingId}`,
        newData: { extensionId: req.body?.extensionId, bookingId: req.body?.bookingId }
      });

      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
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

      const result = await CalendarModel.checkLateCheckRoom(roomId, checkoutDate, currentBookingId, req.propertyId);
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

      const beforeSnapshot = await snapshotBooking(bookingId);

      const result = await CalendarModel.processLateCheckout(
        currentRoomId,
        newRoomId,
        bookingId,
        lateCheckoutFee,
        req.user?.userId || null
      );

      if (result.success) {
        await logActivity(req, {
          module: 'calendar',
          action: 'LATE_CHECKOUT',
          entityType: 'booking',
          entityId: bookingId,
          description: `Late check-out processed for booking #${bookingId} (fee: ${result.lateCheckoutFee}${result.isFree ? ', free' : ''})`,
          oldData: beforeSnapshot,
          newData: { currentRoomId, newRoomId, bookingId, lateCheckoutFee, resolvedFee: result.lateCheckoutFee, isFree: result.isFree }
        });

        res.json({
          success: true,
          message: 'Late check-out processed successfully!',
          lateCheckoutFee: result.lateCheckoutFee,
          isFree: result.isFree
        });
      } else {
        await logActivity(req, {
          module: 'calendar',
          action: 'LATE_CHECKOUT',
          entityType: 'booking',
          entityId: bookingId,
          status: 'FAILED',
          description: `Failed late check-out for booking #${bookingId}`,
          errorMessage: result.message || null,
          oldData: beforeSnapshot,
          newData: { currentRoomId, newRoomId, bookingId, lateCheckoutFee }
        });

        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error processing late check-out:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'LATE_CHECKOUT',
        entityType: 'booking',
        entityId: req.body?.bookingId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error processing late check-out for booking #${req.body?.bookingId}`,
        newData: {
          currentRoomId: req.body?.currentRoomId,
          newRoomId: req.body?.newRoomId,
          bookingId: req.body?.bookingId,
          lateCheckoutFee: req.body?.lateCheckoutFee
        }
      });

      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Get late check-out services
  static async getLateCheckoutServices(req, res) {
    try {
      const { bookingId } = req.query;

      if (!bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing bookingId parameter.' 
        });
      }

      const lateCheckoutServices = await CalendarModel.getLateCheckoutServices(bookingId);
      res.json({ success: true, lateCheckoutServices });
    } catch (error) {
      console.error('Error fetching late check-out services:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Remove late check-out service
  static async removeLateCheckoutService(req, res) {
    try {
      const { serviceId, bookingId } = req.body;

      if (!serviceId || !bookingId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      const result = await CalendarModel.removeLateCheckoutService(serviceId, bookingId);

      await logActivity(req, {
        module: 'calendar',
        action: 'DELETE',
        bookingId,
        entityType: 'late_checkout_service',
        entityId: serviceId,
        status: (result && result.success === false) ? 'FAILED' : 'SUCCESS',
        description: `Removed late check-out service #${serviceId} from booking #${bookingId}`,
        errorMessage: (result && result.success === false) ? (result.message || null) : null,
        newData: { serviceId, bookingId }
      });

      res.json(result);
    } catch (error) {
      console.error('Error removing late check-out service:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'DELETE',
        bookingId: req.body?.bookingId,
        entityType: 'late_checkout_service',
        entityId: req.body?.serviceId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error removing late check-out service #${req.body?.serviceId} from booking #${req.body?.bookingId}`,
        newData: { serviceId: req.body?.serviceId, bookingId: req.body?.bookingId }
      });

      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Reopen cancelled reservation
  static async reopenReservation(req, res) {
    try {
      const { bookingId, action, newStatus, checkInStatus } = req.body;

      if (!bookingId || !action || !newStatus) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      if (action !== 'reopen' || newStatus !== 'pending') {
        return res.status(400).json({ 
          success: false, 
          message: 'Invalid action or status.' 
        });
      }

      // Validate checkInStatus (0 = late check-in, 1 = regular check-in, 2 = early check-in)
      if (checkInStatus !== 0 && checkInStatus !== 1 && checkInStatus !== 2) {
        return res.status(400).json({
          success: false,
          message: 'Invalid check-in status. Must be 0 (late), 1 (regular) or 2 (early).'
        });
      }

      // reopening puts the reservation back in its room: refused while that room is blocked (an overdue guest / a reservation never checked in)
      {
        const BookingModelGuard = require('../models/bookingModel');
        const row = (await require('../config/database').queryDatabasePromise('SELECT ROOM_ID FROM booking WHERE IDNo = ? LIMIT 1', [bookingId]))[0];
        const blocked = row && await BookingModelGuard.findOutOfOrderRoom({ roomIds: [row.ROOM_ID], propertyId: req.propertyId, excludeBookingId: bookingId });
        if (blocked) return res.status(409).json({ success: false, message: blocked.message || `Room ${blocked.roomNumber} is ${blocked.label || 'Out of order'}, so it cannot be reopened.` });
      }

      const result = await CalendarModel.reopenReservation(bookingId, newStatus, checkInStatus);

      if (result.success) {
        await logActivity(req, {
          module: 'calendar',
          action: 'RESERVATION_REOPEN',
          entityType: 'booking',
          entityId: bookingId,
          description: `Reservation #${bookingId} reopened to status "${newStatus}" (check-in status ${checkInStatus})`,
          newData: { bookingId, newStatus, checkInStatus }
        });

        res.json({
          success: true,
          message: 'Reservation reopened successfully!',
          newStatus: newStatus,
          checkInStatus: checkInStatus
        });
      } else {
        await logActivity(req, {
          module: 'calendar',
          action: 'RESERVATION_REOPEN',
          entityType: 'booking',
          entityId: bookingId,
          status: 'FAILED',
          description: `Failed to reopen reservation #${bookingId}`,
          errorMessage: result.message || null,
          newData: { bookingId, newStatus, checkInStatus }
        });

        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error reopening reservation:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'RESERVATION_REOPEN',
        entityType: 'booking',
        entityId: req.body?.bookingId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error reopening reservation #${req.body?.bookingId}`,
        newData: { bookingId: req.body?.bookingId, newStatus: req.body?.newStatus, checkInStatus: req.body?.checkInStatus }
      });

      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Remove cancelled reservation
  static async removeReservation(req, res) {
    try {
      const { bookingId, action, setActive } = req.body;

      if (!bookingId || !action || setActive !== 0) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      if (action !== 'remove') {
        return res.status(400).json({ 
          success: false, 
          message: 'Invalid action.' 
        });
      }

      const beforeSnapshot = await snapshotBooking(bookingId);

      const result = await CalendarModel.removeReservation(bookingId);

      if (result.success) {
        await logActivity(req, {
          module: 'calendar',
          action: 'DELETE',
          entityType: 'booking',
          entityId: bookingId,
          description: `Reservation #${bookingId} removed (set inactive)`,
          oldData: beforeSnapshot,
          newData: { bookingId, setActive: 0 }
        });

        res.json({
          success: true,
          message: 'Reservation removed successfully!'
        });
      } else {
        await logActivity(req, {
          module: 'calendar',
          action: 'DELETE',
          entityType: 'booking',
          entityId: bookingId,
          status: 'FAILED',
          description: `Failed to remove reservation #${bookingId}`,
          errorMessage: result.message || null,
          oldData: beforeSnapshot,
          newData: { bookingId, setActive: 0 }
        });

        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error removing reservation:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'DELETE',
        entityType: 'booking',
        entityId: req.body?.bookingId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error removing reservation #${req.body?.bookingId}`,
        newData: { bookingId: req.body?.bookingId }
      });

      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Check-in reservation
  static async checkInReservation(req, res) {
    try {
      const { bookingId, action } = req.body;

      if (!bookingId || !action) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters.' 
        });
      }

      if (action !== 'check-in') {
        return res.status(400).json({ 
          success: false, 
          message: 'Invalid action.' 
        });
      }

      const beforeSnapshot = await snapshotBooking(bookingId);

      const result = await CalendarModel.checkInReservation(bookingId);

      if (result.success) {
        await logActivity(req, {
          module: 'calendar',
          action: 'CHECK_IN',
          entityType: 'booking',
          entityId: bookingId,
          description: `Guest checked in for booking #${bookingId} (room id ${result.roomId})`,
          oldData: beforeSnapshot,
          newData: { bookingId, newStatus: 'check-In', roomId: result.roomId, roomStatus: result.roomStatus, isOccupied: result.isOccupied }
        });

        res.json({
          success: true,
          message: 'Guest checked in successfully!',
          newStatus: 'check-In',
          isOccupied: result.isOccupied,
          roomId: result.roomId,
          roomStatus: result.roomStatus
        });
      } else {
        await logActivity(req, {
          module: 'calendar',
          action: 'CHECK_IN',
          entityType: 'booking',
          entityId: bookingId,
          status: 'FAILED',
          description: `Failed check-in for booking #${bookingId}`,
          errorMessage: result.message || null,
          oldData: beforeSnapshot,
          newData: { bookingId }
        });

        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error checking in reservation:', error);

      await logActivity(req, {
        module: 'calendar',
        action: 'CHECK_IN',
        entityType: 'booking',
        entityId: req.body?.bookingId,
        status: 'FAILED',
        errorMessage: error.message,
        description: `Error checking in booking #${req.body?.bookingId}`,
        newData: { bookingId: req.body?.bookingId }
      });

      res.status(500).json({
        success: false,
        message: error.message || 'Server error'
      });
    }
  }

  // Get Unassigned Rooms page
  static async getUnassignedRooms(req, res) {
    try {
      // Get user from JWT token
      const user = req.user || null;
      const userId = user?.userId || null;
      const tabOrder = user?.TAB_ORDER || null;

      const currentDate = new Date();
      const queryMonth = parseInt(req.query.month, 10) || currentDate.getMonth();
      const queryYear = parseInt(req.query.year, 10) || currentDate.getFullYear();

      // Get all calendar data in parallel
      const [
        allRooms,
        floors,
        calendarStats
      ] = await Promise.all([
        CalendarModel.getAllRooms(req.propertyId),
        CalendarModel.getFloors(req.propertyId),
        CalendarModel.getCalendarStats(req.propertyId)
      ]);

      // Process room data to include status and CSS classes
      const processedRooms = allRooms.map((room) => {
        let status = 'Unknown';
        let statusClass = 'label-secondary';
        const roomStatus = Number(room.ROOM_STATUS);

        switch (roomStatus) {
          case 1:
            status = 'Available';
            statusClass = 'label-success';
            break;
          case 2:
            status = 'Occupied';
            statusClass = 'label-danger';
            break;
          case 3:
            status = 'Under Maintenance';
            statusClass = 'label-secondary';
            break;
          case 4:
            status = 'Cleaning';
            statusClass = 'label-info';
            break;
          case 5:
            status = 'Tenant';
            statusClass = 'label-secondary';
            break;
          default:
            status = 'Unknown';
            statusClass = 'label-warning';
        }

        return {
          ROOM_NUMBER: room.ROOM_NUMBER,
          ROOM_TYPE_NAME: room.ROOM_TYPE || 'N/A',
          ROOM_BED: room.ROOM_BED || 'N/A',
          status,
          statusClass,
        };
      });

      res.render('calendar/unassigned_rooms', {
        title: 'Unassigned Rooms',
        subTitle: 'Unassigned Rooms',
        hideBreadcrumb: true,
        activePage: 'unassigned-rooms',
        user,
        userId,
        tabOrder,
        rooms: processedRooms,
        currentMonth: queryMonth,
        currentYear: queryYear,
        script: `<script>document.body.setAttribute('data-user-id', '${userId}');</script>`
      });
    } catch (error) {
      console.error('Error fetching unassigned rooms data:', error);
      res.status(500).render('error', { message: 'Server error' });
    }
  }

  // Room Checker - reuses the exact same room-status processing as Unassigned
  // Rooms (available = ROOM_STATUS 1, not tied to any selected date range),
  // just rendered on its own page with two stacked months instead of one.
  static async getRoomChecker(req, res) {
    try {
      const user = req.user || null;
      const userId = user?.userId || null;
      const tabOrder = user?.TAB_ORDER || null;

      res.render('calendar/room_checker', {
        title: 'Room Checker',
        subTitle: 'Room Checker',
        hideBreadcrumb: true,
        activePage: 'room-checker',
        user,
        userId,
        tabOrder,
        script: `<script>document.body.setAttribute('data-user-id', '${userId}');</script>`
      });
    } catch (error) {
      console.error('Error fetching room checker data:', error);
      res.status(500).render('error', { message: 'Server error' });
    }
  }

  // King/Queen nightly rate for the Room Checker's rate summary panel - defaults to
  // today (a walk-in quote is normally for right now) if no date is given.
  static async getRoomRateSummary(req, res) {
    try {
      const { bookingType, date } = req.query;
      const type = bookingType === 'agency' ? 'agency' : 'walk-in';
      const targetDate = date ? new Date(date) : new Date();

      // NOTE: RoomModel.getSeasonalRateSummary lives in roomModel.js (owned by a
      // different agent's slice of this plan, not this file). It currently scans
      // rooms/room-types system-wide to pick "the" King/Queen rate - the exact
      // risk the plan flags for Pool Villa. req.propertyId is passed through
      // here so the call is ready the moment that function accepts it; until
      // then this extra argument is simply ignored.
      const summary = await RoomModel.getSeasonalRateSummary(type, targetDate, req.propertyId);
      res.json({ success: true, ...summary });
    } catch (error) {
      console.error('Error fetching room rate summary:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }

  // Get Unassigned Rooms for FullCalendar
  static async getUnassignedRoomsForCalendar(req, res) {
    try {
      const { start, end } = req.query;

      if (!start || !end) {
        return res.status(400).json({ success: false, message: 'Missing start or end date.' });
      }

      const events = await CalendarModel.getUnassignedRoomsForCalendar(start, end, req.propertyId);
      res.json(events);
    } catch (error) {
      console.error('Error fetching unassigned rooms for calendar:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Remaining Single/Double bed rooms per day, for the Unassigned Rooms calendar
  static async getRoomBedAvailabilityForCalendar(req, res) {
    try {
      const { start, end } = req.query;

      if (!start || !end) {
        return res.status(400).json({ success: false, message: 'Missing start or end date.' });
      }

      const availability = await CalendarModel.getRoomBedAvailabilityForCalendar(start, end, req.propertyId);
      res.json({ success: true, availability });
    } catch (error) {
      console.error('Error fetching room bed availability for calendar:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Get detailed Unassigned Rooms for a specific date
  static async getDetailedUnassignedRooms(req, res) {
    try {
      const { date } = req.query;

      if (!date) {
        console.log('Missing date parameter');
        return res.status(400).json({ success: false, message: 'Missing date parameter.' });
      }

    
      const result = await CalendarModel.getDetailedUnassignedRooms(date, req.propertyId);
      
      if (result.success) {
        res.json({ success: true, bookings: result.bookings });
      } else {
        res.status(400).json({ success: false, message: result.message });
      }
    } catch (error) {
      console.error('Error fetching detailed unassigned rooms:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // NEW: Check booking overlaps - replaces frontend logic
  static async checkBookingOverlaps(req, res) {
    try {
      const { roomId, checkIn, checkOut, excludeBookingId } = req.query;

      if (!roomId || !checkIn || !checkOut) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters (roomId, checkIn, checkOut).' 
        });
      }

      let overlaps = await CalendarModel.checkBookingOverlaps(
        roomId, 
        checkIn, 
        checkOut, 
        excludeBookingId || null
      );

      // With the days of the new stay (checkInDay / checkOutDay, local dates) the overlap is judged by DAYS, not by hours: a booking that ends on
      // the day the new one starts (or starts on the day it ends) is a turnover, not an overlap. The hours of check-out and check-in are saved in
      // different ways, so comparing them made "Late check-out, then Late check-in" in the same room look like a conflict.
      const { checkInDay, checkOutDay } = req.query;
      const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
      if (isDay(checkInDay) && isDay(checkOutDay)) {
        const dayOf = (d) => { const x = new Date(d); return isNaN(x.getTime()) ? '' : x.toISOString().slice(0, 10); };
        overlaps = overlaps.filter((o) => dayOf(o.CHECK_IN_DATE) < checkOutDay && dayOf(o.CHECK_OUT_DATE) > checkInDay);
      }
      
      res.json({ 
        success: true, 
        overlaps: overlaps,
        hasOverlaps: overlaps.length > 0
      });
    } catch (error) {
      console.error('Error checking booking overlaps:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // NEW: Validate booking rules - replaces frontend logic
  static async validateBookingRules(req, res) {
    try {
      const { roomId, checkIn, checkOut, bookingId } = req.query;

      if (!roomId || !checkIn || !checkOut) {
        return res.status(400).json({ 
          success: false, 
          message: 'Missing required parameters (roomId, checkIn, checkOut).' 
        });
      }

      const conflicts = await CalendarModel.validateBookingRules(
        roomId, 
        checkIn, 
        checkOut, 
        bookingId || null
      );
      
      res.json({
        success: true,
        conflicts: conflicts,
        hasConflicts: conflicts.length > 0
      });
    } catch (error) {
      console.error('Error validating booking rules:', error);
      res.status(500).json({
        success: false,
        message: 'Server error'
      });
    }
  }

  // Audit trail viewer - returns activity_log rows, calendar module by default.
  static async getActivityLog(req, res) {
    try {
      const { action, entityType, entityId, userId, status, module, limit, offset } = req.query;

      const logs = await ActivityLogModel.getLogs({
        module: module || 'calendar',
        action: action || undefined,
        entityType: entityType || undefined,
        entityId: entityId || undefined,
        userId: userId || undefined,
        status: status || undefined,
        limit: limit || 100,
        offset: offset || 0
      });

      res.json({ success: true, count: logs.length, logs });
    } catch (error) {
      console.error('Error fetching activity log:', error);
      res.status(500).json({ success: false, message: 'Server error' });
    }
  }
}

module.exports = CalendarController;