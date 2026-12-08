const express = require('express');
const router = express.Router();

// Import route modules
const loginRoutes = require('./r_login');
const dashboardRoutes = require('./r_dashboard');
const bookingRoutes = require('./r_booking');
const userRoutes = require('./r_user');
const guestRoutes = require('./r_guest');
const roomRoutes = require('./r_room');
const calendarRoutes = require('./r_calendar');
const expensesRoutes = require('./r_expenses');
const employeeRoutes = require('./r_employee');
const servicesRoutes = require('./r_services');
const vehicleRoutes = require('./r_vehicle');
const integrationRoutes = require('./r_integration');
const roomClearanceRoutes = require('./r_room_clearance');
const bookingChannelRoutes = require('./r_booking_channel');
const paymentsRoutes = require('./r_payments');
const creditRoutes = require('./r_credit');
const telegramRoutes = require('./r_telegram');
const agencyRoutes = require('./r_agency');
const deleteDataRoutes = require('./r_delete_data');
const activityLogRoutes = require('./r_activity_log');
const apiRoutes = require('./r_api');
const mapsRoutes = require('./r_maps');
const gpsTrackerRoutes = require('./r_gps_tracker');
const flightScheduleRoutes = require('./r_flight_schedule');
const pickupDropRoutes = require('./r_pickup_drop');
const depositsRoutes = require('./r_deposits');
const channexRoutes = require('./r_channex');
const roomRatesRoutes = require('./r_room_rates');
const propertyRoutes = require('./r_property');
const roomRequestRoutes = require('./r_room_request');

// Auth middleware
const AuthMiddleware = require('../middleware/m_auth');

// Auto audit-trail middleware (writes every state-changing request to activity_log)
const { auditTrail } = require('../middleware/m_activity_log');

// The Housekeeping phone app: its own sign-in (bearer token). "/clark_central/api/staff-app" = signed in to that property.
const staffAppRoutes = require('./r_staff_app');
router.use(['/api/staff-app', '/:propertyCode/api/staff-app'], staffAppRoutes);

// Public routes (no authentication required)
router.use('/', loginRoutes);
router.use('/api', apiRoutes);
router.use('/api/maps', mapsRoutes);
router.use('/api/gps-tracker', gpsTrackerRoutes);

// Telegram webhook endpoint (public - Telegram needs to access this)
const TelegramController = require('../controller/c_telegram');
router.post('/telegram/webhook/update', TelegramController.handleWebhook);


// Protected routes (require authentication). auditTrail writes every change (POST/PUT/DELETE) to the Activity Log
// (middleware/m_activity_log.js). Calendar writes its own entries (controller/c_calendar.js).
router.use('/dashboard', AuthMiddleware.requireAuth, auditTrail({ module: 'dashboard' }), dashboardRoutes);
router.use('/booking', AuthMiddleware.requireAuth, auditTrail({ module: 'booking' }), bookingRoutes);
router.use('/room-requests', AuthMiddleware.requireAuth, auditTrail({ module: 'room_request' }), roomRequestRoutes);
router.use('/user_info', AuthMiddleware.requireAuth, auditTrail({ module: 'user' }), userRoutes);
router.use('/guest', AuthMiddleware.requireAuth, auditTrail({ module: 'guest' }), guestRoutes);
router.use('/calendar', AuthMiddleware.requireAuth, calendarRoutes);
router.use('/expenses', AuthMiddleware.requireAuth, auditTrail({ module: 'expenses' }), expensesRoutes);
router.use('/employee', AuthMiddleware.requireAuth, auditTrail({ module: 'employee' }), employeeRoutes);
router.use('/services', AuthMiddleware.requireAuth, auditTrail({ module: 'services' }), servicesRoutes);
router.use('/vehicle', AuthMiddleware.requireAuth, auditTrail({ module: 'vehicle' }), vehicleRoutes);
router.use('/room', AuthMiddleware.requireAuth, auditTrail({ module: 'room' }), roomRoutes);
router.use('/room-rates', AuthMiddleware.requireAuth, auditTrail({ module: 'room_rates' }), roomRatesRoutes);
router.use('/integration', AuthMiddleware.requireAuth, auditTrail({ module: 'integration' }), integrationRoutes);
router.use('/booking_channel', AuthMiddleware.requireAuth, auditTrail({ module: 'booking_channel' }), bookingChannelRoutes);
router.use('/payments', AuthMiddleware.requireAuth, auditTrail({ module: 'payments' }), paymentsRoutes);
router.use('/credit', AuthMiddleware.requireAuth, auditTrail({ module: 'credit' }), creditRoutes);
router.use('/deposits', AuthMiddleware.requireAuth, auditTrail({ module: 'deposits' }), depositsRoutes);
router.use('/room_clearance', AuthMiddleware.requireAuth, auditTrail({ module: 'room_clearance' }), roomClearanceRoutes);
router.use('/telegram', AuthMiddleware.requireAuth, auditTrail({ module: 'telegram' }), telegramRoutes);
router.use('/agency', AuthMiddleware.requireAuth, auditTrail({ module: 'agency' }), agencyRoutes);
router.use('/flight-schedule', AuthMiddleware.requireAuth, auditTrail({ module: 'flight' }), flightScheduleRoutes);
router.use('/pickup-drop', AuthMiddleware.requireAuth, auditTrail({ module: 'pickup_drop' }), pickupDropRoutes);
router.use('/delete-data', AuthMiddleware.requireAuth, auditTrail({ module: 'delete_data' }), deleteDataRoutes);
router.use('/activity-log', AuthMiddleware.requireAuth, activityLogRoutes);
router.use('/channex', AuthMiddleware.requireAuth, auditTrail({ module: 'channex' }), channexRoutes);
router.use('/property', AuthMiddleware.requireAuth, auditTrail({ module: 'property' }), propertyRoutes);

// Redirect root to dashboard if authenticated, otherwise to login
router.get('/', AuthMiddleware.redirectIfAuthenticated, (req, res) => {
  res.redirect('/login');
});

module.exports = router;
