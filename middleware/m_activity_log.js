// ========================================
// ACTIVITY LOG MIDDLEWARE (auto audit trail)
// ========================================
// Drop-in middleware that records every state-changing request (POST/PUT/PATCH/
// DELETE) hitting a mounted route group into the `activity_log` table. This
// guarantees that *every* function reachable from a screen (e.g. the Room
// Reservation Details modal) leaves an audit-trail entry without having to
// hand-instrument each controller method.
//
// Usage in routes/route.js:
//   const { auditTrail } = require('../middleware/m_activity_log');
//   router.use('/dashboard', AuthMiddleware.requireAuth, auditTrail({ module: 'dashboard' }), dashboardRoutes);
//
// Notes:
//  - Read-only endpoints that happen to use POST (lookups / availability checks)
//    are listed in IGNORE_PATHS so they do not pollute the trail.
//  - Never throws and never blocks the response (logs on the 'finish' event).
//  - ActivityLogModel.log() already swallows its own errors.

const ActivityLogModel = require('../models/activityLogModel');
const { getRequestMeta } = require('../utils/activityLogger');
const { queryDatabasePromise } = require('../config/database');

// METHOD + normalized-path  ->  human-friendly ACTION label.
// Numeric path segments are normalized to "#" before lookup.
const ACTION_MAP = {
  // ----- dashboard / room reservation modal -----
  'POST /dashboard/transfer-room': 'ROOM_TRANSFER',
  'POST /dashboard/late-checkout': 'LATE_CHECKOUT',
  'POST /dashboard/extend-stay': 'BOOKING_EXTEND',
  'POST /dashboard/move-to-occupied': 'MOVE_TO_OCCUPIED',
  'POST /dashboard/booking/update_status': 'BOOKING_STATUS_UPDATE',
  'POST /dashboard/booking/check-in-with-deposit': 'CHECK_IN_WITH_DEPOSIT',
  'POST /dashboard/booking/refund-security-deposit': 'SECURITY_DEPOSIT_REFUND',
  'POST /dashboard/booking/revert-security-deposit': 'SECURITY_DEPOSIT_REVERT',
  'PUT /dashboard/room_maintenance/updateStatus/#': 'ROOM_STATUS_UPDATE',

  // ----- booking module -----
  'POST /booking/checkout': 'CHECKOUT',
  'POST /booking/update_status': 'BOOKING_STATUS_UPDATE',
  'POST /booking/add_booking': 'BOOKING_CREATE',
  'POST /booking/edit_booking/#': 'BOOKING_UPDATE',
  'POST /booking/cancel': 'BOOKING_CANCEL',
  'POST /booking/cancel_group': 'GROUP_BOOKING_CANCEL',
  'POST /booking/save-booking-services': 'SERVICE_ADD',
  'POST /booking/remove-service': 'SERVICE_REMOVE',
  'POST /booking/update-service-status': 'SERVICE_STATUS_UPDATE',
  'POST /booking/apply-discount': 'DISCOUNT_APPLY',
  'POST /booking/process-payment': 'PAYMENT_ADD',
  'POST /booking/pay-service': 'PAYMENT_ADD',
  'POST /booking/pay-room': 'PAYMENT_ADD',
  'POST /booking/late_checkout': 'LATE_CHECKOUT',
  'POST /booking/set-maintenance': 'MAINTENANCE_SET',
  'POST /booking/reopen-maintenance': 'MAINTENANCE_REOPEN',
  'POST /booking/complete-maintenance': 'MAINTENANCE_COMPLETE',
  'POST /booking/update-room-payment-status': 'PAYMENT_STATUS_UPDATE',
  'POST /booking/update-extend-payment-status': 'EXTEND_PAYMENT_STATUS_UPDATE',
  'POST /booking/remarks': 'REMARK_ADD',
  'PUT /booking/remarks/#': 'REMARK_UPDATE',
  'DELETE /booking/remarks/#': 'REMARK_DELETE',
  'POST /booking/group_remarks': 'GROUP_REMARK_ADD',
  'POST /booking/complaint-request': 'COMPLAINT_REQUEST_ADD',
  'PUT /booking/complaint-request/#': 'COMPLAINT_REQUEST_UPDATE',
  'PUT /booking/complaint-request/#/status': 'COMPLAINT_REQUEST_STATUS',
  'DELETE /booking/complaint-request/#': 'COMPLAINT_REQUEST_DELETE',
  'POST /booking/add_group_booking': 'GROUP_BOOKING_CREATE',
  'POST /booking/update_group_booking': 'GROUP_BOOKING_UPDATE',
  'POST /booking/group_payment': 'GROUP_PAYMENT_ADD',
  'POST /booking/assign-room-to-direct-reservation': 'DIRECT_RESERVATION_ASSIGN_ROOM',
  'POST /booking/assign_room_to_direct_reservation': 'DIRECT_RESERVATION_ASSIGN_ROOM',
  'POST /booking/mark_notifications_as_read': 'NOTIFICATIONS_MARK_READ',
  'POST /booking/check-in-notifier/notify': 'CHECK_IN_NOTIFY',

  // ----- payments / receipts -----
  'POST /payments/receipts/api/create': 'RECEIPT_CREATE',
  'POST /payments/receipts/api/update': 'RECEIPT_UPDATE',
  'DELETE /payments/receipts/api/#': 'RECEIPT_DELETE',

  // ----- integration / card writer (REGISTER CARD) -----
  'POST /integration/api/card-writer/register': 'CARD_REGISTER',
  'POST /integration/api/card-writer/renew': 'CARD_TOKEN_RENEW',
  'POST /integration/api/card-writer': 'CARD_WRITER_CONFIG_SAVE',
  'POST /integration/api/card-writer/credentials': 'CARD_WRITER_CREDENTIALS_SAVE',
  'POST /integration/api/rooms/update': 'INTEGRATION_ROOM_UPDATE',

  // ----- dashboard / booking / payments: routes that used to fall back to POST_<LAST_SEGMENT> -----
  'POST /dashboard/booking/out-pending': 'BOOKING_PENDING',
  'PUT /dashboard/room_maintenance/updateStatusBulk': 'ROOM_STATUS_BULK_UPDATE',
  'POST /booking/reduce-service': 'SERVICE_REDUCE',
  'POST /booking/add-service-to-group-rooms': 'GROUP_SERVICE_ADD',
  'POST /booking/remove-group-services': 'GROUP_SERVICE_REMOVE',
  'POST /booking/receipt-pdf': 'RECEIPT_PRINT',
  'POST /booking/update-receipt-no': 'RECEIPT_NO_UPDATE',
  'POST /booking/overpay-refund': 'OVERPAYMENT_REFUND',
  'POST /booking/delete': 'BOOKING_DELETE',
  'POST /booking/generate-quotation': 'QUOTATION_GENERATE',
  'POST /payments/end-shift': 'SHIFT_END',

  // ----- user accounts (Admin) and the signed-in person's own profile -----
  'POST /user_info/api/users/create': 'USER_CREATE',
  'POST /user_info/api/users/update': 'USER_UPDATE',
  'DELETE /user_info/api/users/#': 'USER_DELETE',
  'POST /user_info/profile/update': 'PROFILE_UPDATE',
  'POST /user_info/profile/change-password': 'PASSWORD_CHANGE',   // security-audit: ignore route path -> action label, no secret value
  'POST /user_info/profile/photo': 'PROFILE_PHOTO_UPDATE',

  // ----- guests -----
  'POST /guest/api/guests/create': 'GUEST_CREATE',
  'POST /guest/api/guests/update': 'GUEST_UPDATE',
  'DELETE /guest/api/guests/#': 'GUEST_DELETE',
  'POST /guest/guest_type/add': 'GUEST_TYPE_ADD',
  'PUT /guest/guest_type/edit/#': 'GUEST_TYPE_UPDATE',
  'PUT /guest/guest_type/toggle/#': 'GUEST_TYPE_TOGGLE',
  'DELETE /guest/guest_type/delete/#': 'GUEST_TYPE_DELETE',
  'POST /guest/guest_level/add': 'GUEST_LEVEL_ADD',
  'PUT /guest/guest_level/edit/#': 'GUEST_LEVEL_UPDATE',
  'PUT /guest/guest_level/toggle/#': 'GUEST_LEVEL_TOGGLE',
  'DELETE /guest/guest_level/delete/#': 'GUEST_LEVEL_DELETE',

  // ----- expenses -----
  'POST /expenses/add': 'EXPENSE_ADD',
  'POST /expenses/edit_expense/#': 'EXPENSE_UPDATE',
  'DELETE /expenses/delete/#': 'EXPENSE_DELETE',
  'POST /expenses/categories': 'EXPENSE_CATEGORY_ADD',
  'POST /expenses/categories/#': 'EXPENSE_CATEGORY_RENAME',
  'DELETE /expenses/categories/#': 'EXPENSE_CATEGORY_DELETE',

  // ----- employees / services / vehicles -----
  'POST /employee/api/employees/create': 'EMPLOYEE_CREATE',
  'POST /employee/api/employees/update': 'EMPLOYEE_UPDATE',
  'DELETE /employee/api/employees/#': 'EMPLOYEE_DELETE',
  'POST /services/api/services/create': 'SERVICE_ITEM_CREATE',
  'POST /services/api/services/update': 'SERVICE_ITEM_UPDATE',
  'DELETE /services/api/services/#': 'SERVICE_ITEM_DELETE',
  'POST /vehicle/api/vehicles/create': 'VEHICLE_CREATE',
  'POST /vehicle/api/vehicles/update': 'VEHICLE_UPDATE',
  'DELETE /vehicle/api/vehicles/#': 'VEHICLE_DELETE',

  // ----- rooms (the rooms themselves are logged by controller/c_room.js) -----
  'POST /room/api/rooms/create': 'ROOM_CREATE',
  'POST /room/api/rooms/update': 'ROOM_UPDATE',
  'DELETE /room/api/rooms/#': 'ROOM_DELETE',
  'POST /room/api/room-types/create': 'ROOM_TYPE_CREATE',
  'POST /room/api/room-types/update': 'ROOM_TYPE_UPDATE',
  'DELETE /room/api/room-types/#': 'ROOM_TYPE_DELETE',
  'POST /room/api/amenities/create': 'AMENITY_CREATE',
  'POST /room/api/amenities/update': 'AMENITY_UPDATE',
  'DELETE /room/api/amenities/#': 'AMENITY_DELETE',
  'POST /room/api/seasons/create': 'SEASON_CREATE',
  'POST /room/api/seasons/update': 'SEASON_UPDATE',
  'POST /room/api/room-control/update': 'ROOM_CONTROL_SETTINGS_SAVE',
  'POST /room/api/room-control/emergency': 'ROOM_CONTROL_EMERGENCY',

  // ----- room rates -----
  'POST /room-rates/save': 'ROOM_RATES_SAVE',
  'POST /room-rates/category': 'RATE_CATEGORY_ADD',
  'PUT /room-rates/category/#': 'RATE_CATEGORY_RENAME',
  'DELETE /room-rates/category/#': 'RATE_CATEGORY_DELETE',
  'POST /room-rates/save-season-months': 'SEASON_MONTHS_SAVE',
  'POST /room-rates/save-pool-villa-rates': 'POOL_VILLA_RATES_SAVE',

  // ----- booking channels / agencies / credit -----
  'POST /booking_channel/api/channels/create': 'CHANNEL_CREATE',
  'POST /booking_channel/api/channels/update': 'CHANNEL_UPDATE',
  'PUT /booking_channel/toggleStatus/#': 'CHANNEL_TOGGLE',
  'POST /agency/add': 'AGENCY_ADD',
  'POST /agency/edit_agency/#': 'AGENCY_UPDATE',
  'DELETE /agency/delete/#': 'AGENCY_DELETE',
  'POST /agency/#/bulk-payment': 'AGENCY_BULK_PAYMENT',
  'POST /credit/settle/#': 'CREDIT_SETTLE',
  'POST /credit/settle-group': 'CREDIT_SETTLE',
  'POST /credit/settle-selected': 'CREDIT_SETTLE',
  'POST /credit/pay-credit': 'CREDIT_PAY',

  // ----- Telegram / KakaoTalk -----
  'POST /telegram/config': 'TELEGRAM_CONFIG_SAVE',
  'DELETE /telegram/config': 'TELEGRAM_CONFIG_DELETE',
  'POST /telegram/send': 'TELEGRAM_MESSAGE_SEND',
  'POST /telegram/webhook': 'TELEGRAM_WEBHOOK_SET',
  'DELETE /telegram/webhook': 'TELEGRAM_WEBHOOK_DELETE',
  'POST /telegram/polling/start': 'TELEGRAM_POLLING_START',
  'POST /telegram/polling/stop': 'TELEGRAM_POLLING_STOP',
  'POST /telegram/settlement/send': 'SETTLEMENT_SEND',
  'POST /telegram/kakao/config': 'KAKAO_CONFIG_SAVE',
  'DELETE /telegram/kakao/config': 'KAKAO_CONFIG_DELETE',
  'POST /telegram/kakao/login': 'KAKAO_LOGIN',
  'POST /telegram/settlement/send/kakaotalk': 'SETTLEMENT_SEND_KAKAO',

  // ----- flights / pickup & drop / test-data purge / Channex -----
  'POST /flight-schedule/api/flights/create': 'FLIGHT_CREATE',
  'POST /flight-schedule/api/flights/update': 'FLIGHT_UPDATE',
  'DELETE /flight-schedule/api/flights/#': 'FLIGHT_DELETE',
  'POST /pickup-drop/api/records/update': 'PICKUP_DROP_UPDATE',
  'DELETE /pickup-drop/api/records/#': 'PICKUP_DROP_DELETE',
  'POST /delete-data/purge': 'TEST_DATA_PURGE',
  'POST /channex/sync-room-types': 'CHANNEX_ROOM_TYPES_SYNC',

  // ----- room requests (front desk screen; the Housekeeping app logs its own) / room clearance -----
  'POST /room-requests': 'ROOM_REQUEST_CREATE',
  'POST /room-requests/#/done': 'ROOM_REQUEST_COMPLETE',
  'POST /room-requests/#/cancel': 'ROOM_REQUEST_CANCEL',
  'POST /room-requests/#/accept': 'ROOM_REQUEST_ACCEPT',
  'POST /room-requests/#/release': 'ROOM_REQUEST_RELEASE',
  'POST /room-requests/rooms/#/status': 'ROOM_STATUS_UPDATE',
  'POST /room-requests/rooms/#/charges': 'SERVICE_ADD',
  'POST /room_clearance/add': 'ROOM_CLEARANCE_ADD',
  'POST /room_clearance/edit/#': 'ROOM_CLEARANCE_UPDATE',
  'DELETE /room_clearance/delete/#': 'ROOM_CLEARANCE_DELETE'
};

// Routes whose controller writes its own (more detailed) entry when it works: here only a FAILED try is logged,
// so one action is never two rows.
const LOG_FAILURES_ONLY = new Set([
  'POST /dashboard/booking/out-pending',      // controller/c_dashboard.js: BOOKING_PENDING + room status
  'POST /booking/overpay-refund',             // controller/c_overpay.js: OVERPAYMENT_REFUND
  'POST /room/api/rooms/create',              // controller/c_room.js: ROOM_CREATE / ROOM_UPDATE / ROOM_DELETE
  'POST /room/api/rooms/update',
  'DELETE /room/api/rooms/#',
  'POST /room-requests/rooms/#/status',       // controller/c_room_request.js: ROOM_STATUS_UPDATE / SERVICE_ADD
  'POST /room-requests/rooms/#/charges'
]);

// Readable labels of user_info.PERMISSIONS (views/user_info/user-info-management.ejs)
const ROLE_NAMES = { 1: 'Admin', 2: 'Frontdesk', 3: 'Manager', 4: 'Housekeeping', 5: 'GuestRoom', 6: 'GuestApp', 7: 'DriverApp' };

// What a non-booking action was about ("Account updated — Juan Dela Cruz #12"): a name-like field of the request,
// never anything secret. Request bodies are otherwise not stored.
const SUBJECT_KEY = /^(full_?name|name|username|user_?name|guest_?name|employee_?name|(main_?|sub_?)?category(_?name)?|type_?name|room_?type(_?name)?|amenity(_?name)?|level(_?name)?|season(_?name)?|channel(_?name)?|agency(_?name)?|service(_?name)?|plate(_?number|_?no)?|vehicle(_?name)?|flight(_?number|_?no)?|description|title)$/i;
const SECRET_KEY = /pass|token|secret|key|pin|otp|hash|credential/i;
function pickSubject(req, params) {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  let name = null;
  for (const k of Object.keys(b)) {
    if (SECRET_KEY.test(k) || !SUBJECT_KEY.test(k)) continue;
    const v = b[k];
    if (typeof v === 'string' && v.trim() && v.trim().length <= 80) { name = v.trim(); break; }
  }
  const p = params || {};
  const id = p.id || p.ID || b.id || b.IDNo || b.userId || b.guestId || b.employeeId || null;
  const idText = id != null && /^\d{1,12}$/.test(String(id)) ? `#${id}` : '';
  return [name, idText].filter(Boolean).join(' ') || null;
}

// The account an Admin is creating / editing / deleting (user_info), or the person editing their own profile.
function userTargetId(req, params) {
  const b = req.body || {};
  const p = params || {};
  const id = b.userId || p.id || null;
  return /^\d{1,12}$/.test(String(id || '')) ? Number(id) : null;
}
// Flat snapshot of an account for the before/after diff - never the password.
async function userSnapshot(id) {
  if (!id) return null;
  try {
    const rows = await queryDatabasePromise(
      `SELECT ui.FULLNAME, ui.USERNAME, ui.PERMISSIONS, pr.name AS ROLE_NAME, ui.ACTIVE,
              (SELECT GROUP_CONCAT(p.NAME ORDER BY p.NAME SEPARATOR ', ') FROM property p WHERE FIND_IN_SET(p.IDNo, ui.PROPERTY_ID)) AS PROPERTIES
         FROM user_info ui LEFT JOIN pms_roles pr ON pr.id = ui.PERMISSIONS WHERE ui.IDno = ? LIMIT 1`, [id]);
    if (!rows || !rows[0]) return null;
    const u = rows[0];
    return {
      fullName: u.FULLNAME || '',
      username: u.USERNAME || '',
      role: u.ROLE_NAME || ROLE_NAMES[Number(u.PERMISSIONS)] || String(u.PERMISSIONS ?? ''), // pms_roles (renamed / added roles), else the built-in
      active: Number(u.ACTIVE) === 1 ? 'Yes' : 'No',
      properties: u.PROPERTIES || '(all / default)'
    };
  } catch (e) {
    return null;
  }
}
const USER_FIELD_LABELS = { fullName: 'Name', username: 'Username', role: 'Role', active: 'Active', properties: 'Properties' };
function diffUser(before, after) {
  const out = [];
  for (const k of Object.keys(USER_FIELD_LABELS)) {
    const from = before ? before[k] : null;
    const to = after ? after[k] : null;
    if (String(from ?? '') !== String(to ?? '')) out.push({ field: k, label: USER_FIELD_LABELS[k], from: from ?? null, to: to ?? null });
  }
  return out;
}
const USER_ACTIONS = new Set(['USER_CREATE', 'USER_UPDATE', 'USER_DELETE', 'PROFILE_UPDATE', 'PASSWORD_CHANGE', 'PROFILE_PHOTO_UPDATE']);

// Mutating requests that are actually read-only lookups -> skip.
const IGNORE_PATHS = new Set([
  'POST /booking/available-rooms',
  'POST /booking/get-room-details',
  'POST /booking/available-rooms-bed-count',
  'POST /booking/get-direct-reservation-details',
  'POST /booking/get-booking-services',
  'POST /booking/find_consecutive_rooms',
  'POST /booking/find_consecutive_rooms_edit',
  'POST /booking/check_rooms_availability',
  'POST /booking/get_bookings_paid_amounts',
  'POST /booking/get_available_rooms_by_floor',
  'POST /booking/check_room_occupied',
  'POST /booking/cancel_preview',          // only works out the refund before a cancel: changes nothing
  'POST /dashboard/booking/check_room_occupied',
  // look-ups, tests and view switches: they change nothing
  'POST /user_info/api/users/check-username',
  'POST /user_info/profile/verify-password',
  'POST /telegram/test',
  'POST /telegram/kakao/test',
  'POST /property/switch',
  'POST /integration/api/card-writer/test',
  'POST /integration/api/card-writer/read',
  // Vouchers are auto-generated on booking create and re-generated on demand -
  // noise, not an audit event.
  'POST /booking/generate-voucher',
  'POST /booking/generate-group-voucher'
]);

function normalizePath(p) {
  return String(p || '')
    .split('/')
    .map((seg) => (/^\d+$/.test(seg) ? '#' : seg))
    .join('/')
    .replace(/\/$/, '');
}

// Booking id specifically (not any entity) - used for the dedicated BOOKING_ID column.
function pickBookingId(req, params, responseBody) {
  const b = req.body || {};
  const p = params || {};
  const fromReq =
    p.bookingId || p.bookingID || p.BookingID ||
    b.bookingId || b.booking_id || b.bookingID || b.BOOKING_ID || b.BookingID || b.bookingid ||
    (b.booking && (b.booking.id || b.booking.IDNo));
  if (fromReq) return fromReq;
  if (responseBody && typeof responseBody === 'object') {
    return (
      responseBody.bookingId || responseBody.booking_id || responseBody.BOOKING_ID ||
      (responseBody.data && (responseBody.data.bookingId || responseBody.data.booking_id)) ||
      (responseBody.booking && (responseBody.booking.id || responseBody.booking.IDNo)) ||
      null
    );
  }
  return null;
}

// Room id / number for room-centric actions that carry no booking id.
function pickRoomKey(req, params, responseBody) {
  const b = req.body || {};
  const p = params || {};
  const fromReq =
    p.roomId || p.roomID || p.room_id ||
    b.roomId || b.room_id || b.roomID || b.roomNumber || b.room_number || b.roomNo || b.room;
  if (fromReq) return fromReq;
  if (responseBody && typeof responseBody === 'object') {
    const d = responseBody.data || {};
    return responseBody.roomId || responseBody.roomNumber || d.roomId || d.roomNumber || null;
  }
  return null;
}

// Room-status body value for ROOM_STATUS_UPDATE (numeric code or word).
function pickRoomStatus(req, responseBody) {
  const b = req.body || {};
  if (b.status !== undefined) return b.status;
  if (responseBody && responseBody.data && responseBody.data.status !== undefined) return responseBody.data.status;
  return null;
}

function deriveAction(method, normFullPath) {
  const key = `${method} ${normFullPath}`;
  if (ACTION_MAP[key]) return ACTION_MAP[key];
  // Fallback: METHOD_LASTSEGMENT (skip trailing "#")
  const segs = normFullPath.split('/').filter((s) => s && s !== '#');
  const last = segs[segs.length - 1] || 'request';
  return `${method}_${last.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`.slice(0, 50);
}

// Short readable phrase for an ACTION token, e.g. BOOKING_UPDATE -> "Booking updated".
const ACTION_PHRASES = {
  BOOKING_CREATE: 'Booking created',
  BOOKING_UPDATE: 'Booking updated',
  BOOKING_CANCEL: 'Booking cancelled',
  BOOKING_STATUS_UPDATE: 'Booking status changed',
  CHECKOUT: 'Checked out',
  CHECK_IN_WITH_DEPOSIT: 'Checked in (with deposit)',
  MOVE_TO_OCCUPIED: 'Moved to occupied',
  ROOM_TRANSFER: 'Room transferred',
  BOOKING_EXTEND: 'Stay extended',
  LATE_CHECKOUT: 'Late check-out processed',
  DISCOUNT_APPLY: 'Discount applied',
  PAYMENT_ADD: 'Payment added',
  GROUP_PAYMENT_ADD: 'Group payment added',
  PAYMENT_STATUS_UPDATE: 'Payment status changed',
  EXTEND_PAYMENT_STATUS_UPDATE: 'Extension payment status changed',
  SERVICE_ADD: 'Extra service added',
  SERVICE_REMOVE: 'Extra service removed',
  SERVICE_STATUS_UPDATE: 'Service status changed',
  SECURITY_DEPOSIT_REFUND: 'Security deposit refunded',
  SECURITY_DEPOSIT_REVERT: 'Security deposit refund reverted',
  ROOM_STATUS_UPDATE: 'Room status changed',
  MAINTENANCE_SET: 'Room set to maintenance',
  MAINTENANCE_REOPEN: 'Maintenance reopened',
  MAINTENANCE_COMPLETE: 'Maintenance completed',
  REMARK_ADD: 'Remark added',
  REMARK_UPDATE: 'Remark updated',
  REMARK_DELETE: 'Remark deleted',
  COMPLAINT_REQUEST_ADD: 'Complaint/Request added',
  COMPLAINT_REQUEST_UPDATE: 'Complaint/Request updated',
  COMPLAINT_REQUEST_STATUS: 'Complaint/Request status changed',
  COMPLAINT_REQUEST_DELETE: 'Complaint/Request deleted',
  VOUCHER_GENERATE: 'Voucher generated',
  CARD_REGISTER: 'Key card registered',
  RECEIPT_CREATE: 'Receipt created',
  RECEIPT_UPDATE: 'Receipt updated',
  RECEIPT_DELETE: 'Receipt deleted',
  // the ones below used to fall back to "Post <last segment>" or had no phrase
  BOOKING_PENDING: 'Marked Pending (guest outside)',
  ROOM_STATUS_BULK_UPDATE: 'Room statuses changed (bulk)',
  SERVICE_REDUCE: 'Extra service reduced',
  GROUP_SERVICE_ADD: 'Extra service added to group rooms',
  GROUP_SERVICE_REMOVE: 'Extra service removed from group rooms',
  RECEIPT_PRINT: 'Receipt printed',
  RECEIPT_NO_UPDATE: 'Receipt number changed',
  OVERPAYMENT_REFUND: 'Overpayment refunded',
  BOOKING_DELETE: 'Checked-out booking deleted',
  QUOTATION_GENERATE: 'Quotation generated',
  SHIFT_END: 'Shift ended',
  GROUP_BOOKING_CREATE: 'Group booking created',
  GROUP_BOOKING_UPDATE: 'Group booking updated',
  GROUP_BOOKING_CANCEL: 'Group booking cancelled',
  GROUP_REMARK_ADD: 'Group remark added',
  DIRECT_RESERVATION_ASSIGN_ROOM: 'Room assigned to reservation',
  NOTIFICATIONS_MARK_READ: 'Notifications marked as read',
  CHECK_IN_NOTIFY: 'Check-in notice sent',
  CARD_TOKEN_RENEW: 'Key card renewed',
  CARD_WRITER_CONFIG_SAVE: 'Card writer settings saved',
  CARD_WRITER_CREDENTIALS_SAVE: 'Card writer credentials saved',
  INTEGRATION_ROOM_UPDATE: 'Integration room updated',
  MAINTENANCE_SET: 'Room set to maintenance',
  MAINTENANCE_REOPEN: 'Maintenance reopened',
  MAINTENANCE_COMPLETE: 'Maintenance completed',
  USER_CREATE: 'Account created',
  USER_UPDATE: 'Account updated',
  USER_DELETE: 'Account deleted',
  PROFILE_UPDATE: 'Own profile updated',
  PASSWORD_CHANGE: 'Own password changed',
  PROFILE_PHOTO_UPDATE: 'Own profile photo changed',
  GUEST_CREATE: 'Guest added',
  GUEST_UPDATE: 'Guest updated',
  GUEST_DELETE: 'Guest deleted',
  GUEST_TYPE_ADD: 'Guest type added',
  GUEST_TYPE_UPDATE: 'Guest type updated',
  GUEST_TYPE_TOGGLE: 'Guest type turned on/off',
  GUEST_TYPE_DELETE: 'Guest type deleted',
  GUEST_LEVEL_ADD: 'Guest level added',
  GUEST_LEVEL_UPDATE: 'Guest level updated',
  GUEST_LEVEL_TOGGLE: 'Guest level turned on/off',
  GUEST_LEVEL_DELETE: 'Guest level deleted',
  EXPENSE_ADD: 'Expense added',
  EXPENSE_UPDATE: 'Expense updated',
  EXPENSE_DELETE: 'Expense deleted',
  EXPENSE_CATEGORY_ADD: 'Expense category added',
  EXPENSE_CATEGORY_RENAME: 'Expense category renamed',
  EXPENSE_CATEGORY_DELETE: 'Expense category deleted',
  EMPLOYEE_CREATE: 'Employee added',
  EMPLOYEE_UPDATE: 'Employee updated',
  EMPLOYEE_DELETE: 'Employee deleted',
  SERVICE_ITEM_CREATE: 'Service added to the list',
  SERVICE_ITEM_UPDATE: 'Service in the list updated',
  SERVICE_ITEM_DELETE: 'Service removed from the list',
  VEHICLE_CREATE: 'Vehicle added',
  VEHICLE_UPDATE: 'Vehicle updated',
  VEHICLE_DELETE: 'Vehicle deleted',
  ROOM_CREATE: 'Room added',
  ROOM_UPDATE: 'Room edited',
  ROOM_DELETE: 'Room deleted',
  ROOM_TYPE_CREATE: 'Room type added',
  ROOM_TYPE_UPDATE: 'Room type updated',
  ROOM_TYPE_DELETE: 'Room type deleted',
  AMENITY_CREATE: 'Amenity added',
  AMENITY_UPDATE: 'Amenity updated',
  AMENITY_DELETE: 'Amenity deleted',
  SEASON_CREATE: 'Season added',
  SEASON_UPDATE: 'Season updated',
  ROOM_CONTROL_SETTINGS_SAVE: 'Room control settings saved',
  ROOM_CONTROL_EMERGENCY: 'Room control emergency action',
  ROOM_RATES_SAVE: 'Room rates saved',
  RATE_CATEGORY_ADD: 'Rate category added',
  RATE_CATEGORY_RENAME: 'Rate category renamed',
  RATE_CATEGORY_DELETE: 'Rate category deleted',
  SEASON_MONTHS_SAVE: 'Season months saved',
  POOL_VILLA_RATES_SAVE: 'Pool villa rates saved',
  CHANNEL_CREATE: 'Booking channel added',
  CHANNEL_UPDATE: 'Booking channel updated',
  CHANNEL_TOGGLE: 'Booking channel turned on/off',
  AGENCY_ADD: 'Agency added',
  AGENCY_UPDATE: 'Agency updated',
  AGENCY_DELETE: 'Agency deleted',
  AGENCY_BULK_PAYMENT: 'Agency bulk payment',
  CREDIT_SETTLE: 'Credit settled',
  CREDIT_PAY: 'Credit paid',
  TELEGRAM_CONFIG_SAVE: 'Telegram settings saved',
  TELEGRAM_CONFIG_DELETE: 'Telegram settings deleted',
  TELEGRAM_MESSAGE_SEND: 'Telegram message sent',
  TELEGRAM_WEBHOOK_SET: 'Telegram webhook set',
  TELEGRAM_WEBHOOK_DELETE: 'Telegram webhook removed',
  TELEGRAM_POLLING_START: 'Telegram bot started',
  TELEGRAM_POLLING_STOP: 'Telegram bot stopped',
  SETTLEMENT_SEND: 'Daily settlement sent (Telegram)',
  KAKAO_CONFIG_SAVE: 'KakaoTalk settings saved',
  KAKAO_CONFIG_DELETE: 'KakaoTalk settings deleted',
  KAKAO_LOGIN: 'KakaoTalk signed in',
  SETTLEMENT_SEND_KAKAO: 'Daily settlement sent (KakaoTalk)',
  FLIGHT_CREATE: 'Flight added',
  FLIGHT_UPDATE: 'Flight updated',
  FLIGHT_DELETE: 'Flight deleted',
  PICKUP_DROP_UPDATE: 'Pickup / drop updated',
  PICKUP_DROP_DELETE: 'Pickup / drop deleted',
  TEST_DATA_PURGE: 'Test data purged',
  CHANNEX_ROOM_TYPES_SYNC: 'Channex room types synced',
  ROOM_REQUEST_CREATE: 'Room request added',
  ROOM_REQUEST_COMPLETE: 'Room request done',
  ROOM_REQUEST_CANCEL: 'Room request cancelled',
  ROOM_REQUEST_ACCEPT: 'Room request accepted',
  ROOM_REQUEST_RELEASE: 'Room request released',
  ROOM_CLEARANCE_ADD: 'Room clearance added',
  ROOM_CLEARANCE_UPDATE: 'Room clearance updated',
  ROOM_CLEARANCE_DELETE: 'Room clearance deleted'
};

function humanizeAction(action) {
  if (ACTION_PHRASES[action]) return ACTION_PHRASES[action];
  const s = String(action || '').replace(/_/g, ' ').toLowerCase().trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Action';
}

// Common request-body keys that carry a peso amount for an action.
const AMOUNT_KEYS = [
  'amount', 'amountPaid', 'amount_paid', 'paidAmount', 'paid_amount',
  'payment_amount', 'paymentAmount', 'cost', 'lateCheckoutFee', 'late_checkout_fee',
  'discount', 'discountAmount', 'discount_amount', 'depositAmount', 'deposit_amount',
  'securityDeposit', 'security_deposit', 'refundAmount', 'refund_amount',
  'deductAmount', 'deduct_amount', 'total', 'grandTotal'
];

function extractAmount(body) {
  if (!body || typeof body !== 'object') return null;
  for (const k of AMOUNT_KEYS) {
    if (body[k] !== undefined && body[k] !== null && body[k] !== '') {
      const n = parseFloat(String(body[k]).replace(/[, ]/g, ''));
      if (Number.isFinite(n) && n !== 0) return n;
    }
  }
  return null;
}

// Money delta pulled out of a before/after diff (for the Amount column).
const MONEY_DIFF_FIELDS = ['paidAmount', 'discount', 'servicesTotal', 'securityDeposit', 'totalCost'];
function amountFromChanges(changes) {
  if (!Array.isArray(changes)) return null;
  for (const f of MONEY_DIFF_FIELDS) {
    const c = changes.find((x) => x.field === f);
    if (c) {
      const delta = Math.abs(Number(c.to || 0) - Number(c.from || 0));
      if (delta) return delta;
    }
  }
  return null;
}

// Booking id straight from the URL (before the sub-router populates req.params).
function urlBookingId(req) {
  const path = String(req.originalUrl || req.url || '').split('?')[0];
  let m = path.match(/(?:edit_booking|booking_details|booking)\/(\d+)/i);
  if (m) return m[1];
  m = path.match(/\/(\d+)(?:\/[a-z_-]+)?\/?$/i);
  return m ? m[1] : null;
}

// Room id straight from the URL (e.g. /room_maintenance/updateStatus/12).
function urlRoomKey(req) {
  const path = String(req.originalUrl || req.url || '').split('?')[0];
  const m = path.match(/(?:updateStatus|room[s_-]?(?:maintenance)?)\/(\d+)/i) || path.match(/\/(\d+)\/?$/);
  return m ? m[1] : null;
}

// Actions where a before/after booking snapshot diff is worth taking.
const SNAPSHOT_ACTIONS = new Set([
  'BOOKING_UPDATE', 'BOOKING_STATUS_UPDATE', 'BOOKING_CANCEL', 'CHECKOUT',
  'CHECK_IN_WITH_DEPOSIT', 'ROOM_TRANSFER', 'BOOKING_EXTEND',
  'LATE_CHECKOUT', 'DISCOUNT_APPLY', 'PAYMENT_ADD', 'GROUP_PAYMENT_ADD',
  'PAYMENT_STATUS_UPDATE', 'EXTEND_PAYMENT_STATUS_UPDATE', 'SERVICE_ADD', 'SERVICE_REMOVE',
  'SECURITY_DEPOSIT_REFUND', 'SECURITY_DEPOSIT_REVERT'
]);

/**
 * @param {Object} opts
 * @param {string} opts.module   module label stored on each row (e.g. 'dashboard')
 * @param {boolean} [opts.logReads=false]  also log GET/HEAD (default: no)
 */
function auditTrail(opts = {}) {
  const moduleName = opts.module || 'general';
  const logReads = Boolean(opts.logReads);
  const mutating = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

  return async function auditTrailMiddleware(req, res, next) {
    let beforeSnapshot = null;
    let beforeRoom = null;
    let pendingMoves = null;
    try {
      const method = req.method;
      if (!logReads && !mutating.has(method)) return next();

      const fullPath = normalizePath((req.baseUrl || '') + (req.path || ''));
      const matchKey = `${method} ${fullPath}`;
      if (IGNORE_PATHS.has(matchKey)) return next();

      const plannedAction = deriveAction(method, fullPath);

      // Grab a monetary amount from the request while req.body is still intact.
      const reqAmount = extractAmount(req.body);
      const race = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]).catch(() => null);

      // Take a "before" snapshot for edit-type actions so we can show what changed.
      if (SNAPSHOT_ACTIONS.has(plannedAction)) {
        const preBookingId = pickBookingId(req, null, null) || urlBookingId(req);
        if (preBookingId) beforeSnapshot = await race(ActivityLogModel.snapshotForAudit(preBookingId), 2500);
      } else if (plannedAction === 'ROOM_STATUS_UPDATE') {
        const rk = pickRoomKey(req, null, null) || urlRoomKey(req);
        if (rk) beforeRoom = await race(ActivityLogModel.roomContext(rk, req.propertyId), 2000);
      } else if (plannedAction === 'MOVE_TO_OCCUPIED') {
        pendingMoves = await race(ActivityLogModel.pendingCheckInsSnapshot(), 2500);
      }

      // Accounts: who is being changed, and how it looked before (role, name, properties...).
      // The sub-router's :id is not parsed yet here, so a DELETE takes it from the URL.
      let userTarget = null;
      let beforeUser = null;
      if (USER_ACTIONS.has(plannedAction)) {
        if (plannedAction === 'USER_CREATE') userTarget = null;
        else if (plannedAction === 'USER_UPDATE') userTarget = userTargetId(req, null);
        else if (plannedAction === 'USER_DELETE') { const m = /\/(\d{1,12})\/?$/.exec(String(req.originalUrl || '').split('?')[0]); userTarget = m ? Number(m[1]) : null; }
        else userTarget = req.user ? Number(req.user.userId || req.user.IDNo) || null : null;   // own profile / password / photo
        if (userTarget) beforeUser = await race(userSnapshot(userTarget), 2000);
      }

      // Capture the response body + route params without altering behaviour.
      // req.params is snapshotted here because Express restores it to the parent
      // router's params once the sub-router finishes (i.e. before 'finish' fires).
      let responseBody = null;
      let capturedParams = req.params && Object.keys(req.params).length ? { ...req.params } : null;
      const origJson = res.json;
      const origSend = res.send;

      res.json = function (body) {
        responseBody = body;
        if (!capturedParams && req.params && Object.keys(req.params).length) capturedParams = { ...req.params };
        return origJson.call(this, body);
      };
      res.send = function (body) {
        if (responseBody === null) responseBody = body;
        if (!capturedParams && req.params && Object.keys(req.params).length) capturedParams = { ...req.params };
        return origSend.call(this, body);
      };

      let logged = false;
      const writeEntry = async () => {
        if (logged) return;
        logged = true;
        try {
          const meta = getRequestMeta(req);
          const action = deriveAction(method, fullPath);

          let parsedResponse = responseBody;
          if (typeof parsedResponse === 'string') {
            try { parsedResponse = JSON.parse(parsedResponse); } catch (e) { /* keep string */ }
          }
          // a 200 that says { success: false } did not work either
          const success = res.statusCode < 400 && !(parsedResponse && typeof parsedResponse === 'object' && parsedResponse.success === false);
          if (success && LOG_FAILURES_ONLY.has(matchKey)) return;   // the controller wrote its own entry

          const respMsg =
            parsedResponse && typeof parsedResponse === 'object'
              ? (parsedResponse.message || parsedResponse.error || null)
              : null;

          const bookingId = pickBookingId(req, capturedParams, parsedResponse);

          // "After" snapshot + field-level diff for edit-type actions.
          let changes = null;
          let afterSnapshot = null;
          if (success && SNAPSHOT_ACTIONS.has(action) && bookingId) {
            afterSnapshot = await Promise.race([
              ActivityLogModel.snapshotForAudit(bookingId),
              new Promise((resolve) => setTimeout(() => resolve(null), 2500))
            ]).catch(() => null);
            if (beforeSnapshot && afterSnapshot) {
              const d = ActivityLogModel.diffSnapshots(beforeSnapshot, afterSnapshot);
              changes = d.length ? d : null;
            }
          }

          // Guest / room context for a readable description.
          const bkCtx = afterSnapshot || beforeSnapshot || null;
          let guestName = bkCtx && bkCtx.guestName ? bkCtx.guestName : null;
          let roomNumber = bkCtx && bkCtx.roomNumber ? bkCtx.roomNumber : null;

          // Room-centric actions (no booking id): resolve room number + current guest.
          let roomCtx = null;
          if (!bookingId && !roomNumber && !USER_ACTIONS.has(action)) {   // (an account's roomId is its guest-room login, not the action's room)
            const roomKey = pickRoomKey(req, capturedParams, parsedResponse);
            if (roomKey) {
              roomCtx = await Promise.race([
                ActivityLogModel.roomContext(roomKey, req.propertyId),
                new Promise((resolve) => setTimeout(() => resolve(null), 2000))
              ]).catch(() => null);
              if (roomCtx) {
                roomNumber = roomCtx.roomNumber || roomNumber;
                guestName = guestName || roomCtx.guestName || null;
              }
            }
          }

          // Accounts: name the account, and what changed on it (Role: Frontdesk -> Admin). A password is only ever "changed".
          let userLabel = null;
          if (USER_ACTIONS.has(action)) {
            let afterUser = null;
            if (success && action !== 'USER_DELETE') {
              let id = userTarget;
              if (!id && action === 'USER_CREATE' && req.body && req.body.username) {
                const rows = await queryDatabasePromise('SELECT IDno FROM user_info WHERE USERNAME = ? ORDER BY IDno DESC LIMIT 1', [String(req.body.username)]).catch(() => []);
                id = rows && rows[0] ? rows[0].IDno : null;
              }
              if (id) afterUser = await Promise.race([userSnapshot(id), new Promise((r) => setTimeout(() => r(null), 2000))]).catch(() => null);
            }
            const who = afterUser || beforeUser;
            if (who) userLabel = `${who.fullName || who.username}${who.username && who.fullName ? ` (${who.username})` : ''}`;
            else if (req.body && (req.body.fullname || req.body.username)) userLabel = String(req.body.fullname || req.body.username).slice(0, 80);
            if (success) {
              const d = action === 'USER_DELETE' ? diffUser(beforeUser, null) : diffUser(action === 'USER_CREATE' ? null : beforeUser, afterUser);
              const pwChanged = action === 'PASSWORD_CHANGE' || (action === 'USER_UPDATE' && req.body && String(req.body.password || '').length > 0);
              if (pwChanged) d.push({ field: 'password', label: 'Password', from: null, to: 'changed' });
              if (action === 'PROFILE_PHOTO_UPDATE') d.push({ field: 'photo', label: 'Profile photo', from: null, to: 'changed' });
              changes = d.length ? d : null;
            }
          }

          // Amount for this action (request value, or the money delta from the diff).
          // (a form with a file upload, e.g. an expense, is parsed by the route itself: its body is only there now)
          const amount = reqAmount != null ? reqAmount : (extractAmount(req.body) ?? amountFromChanges(changes));

          // ---- Build a description + detail that always names what/who/where ----
          let description;
          let movedBookings = null;
          let roomForDetail = roomNumber || null;

          if (action === 'MOVE_TO_OCCUPIED') {
            const moved = Array.isArray(pendingMoves) ? pendingMoves : [];
            const n = moved.length;
            if (n) {
              const names = moved.slice(0, 3)
                .map((m) => `${m.guest || 'Guest'}${m.room ? ` (Room ${m.room})` : ''}`).join(', ');
              description = `Moved ${n} guest${n > 1 ? 's' : ''} to occupied: ${names}${n > 3 ? ` +${n - 3} more` : ''}`;
              movedBookings = moved;
            } else {
              description = respMsg ? respMsg.charAt(0).toUpperCase() + respMsg.slice(1) : 'Moved pending check-ins to occupied';
            }
          } else if (action === 'ROOM_STATUS_UPDATE') {
            const newCode = (roomCtx && roomCtx.roomStatus != null) ? roomCtx.roomStatus : pickRoomStatus(req, parsedResponse);
            const newStatusName = ActivityLogModel.roomStatusName(newCode);
            const oldStatusName = beforeRoom ? ActivityLogModel.roomStatusName(beforeRoom.roomStatus) : null;
            if (beforeRoom && beforeRoom.roomNumber) roomForDetail = beforeRoom.roomNumber;

            description = 'Room status changed';
            if (roomForDetail) description += ` — Room ${roomForDetail}`;
            if (oldStatusName && newStatusName) description += `: ${oldStatusName} → ${newStatusName}`;
            else if (newStatusName) description += ` → ${newStatusName}`;
            if (guestName) description += ` · ${guestName}`;

            if (oldStatusName && newStatusName && oldStatusName !== newStatusName) {
              changes = [{ field: 'roomStatus', label: 'Room Status', from: oldStatusName, to: newStatusName }];
            }
          } else {
            description = humanizeAction(action);
            if (bookingId) description += ` — Booking #${bookingId}`;
            if (guestName) {
              description += ` · ${guestName}${roomNumber ? ` (Room ${roomNumber})` : ''}`;
            } else if (roomNumber) {
              description += ` · Room ${roomNumber}`;
            }
            // not about a booking or a room: say what it was about (an account, an expense, a guest...)
            let subject = null;
            if (!bookingId && !roomNumber) {
              subject = userLabel || pickSubject(req, capturedParams);
              if (subject) description += ` — ${subject}`;
            }
            // Amount is shown in its own column - keep it out of the sentence. The server's own message is added only when
            // nothing else says what it was about ("... — User created successfully" after the name says nothing new).
            if (!bookingId && !roomNumber && !(success && subject) && respMsg && description.toLowerCase().indexOf(respMsg.toLowerCase()) === -1) {
              description += ` — ${respMsg}`;
            }
          }
          if (!success) description = `FAILED: ${description}${respMsg ? ` — ${respMsg}` : ''}`;

          // NEW_DATA holds only what a reader needs: changed fields, amount,
          // affected rooms/guests, and a short outcome. Raw payload is dropped.
          const newData = {};
          if (changes) newData.changes = changes;
          if (amount != null) newData.amount = amount;
          if (roomForDetail && !bookingId) newData.room = roomForDetail;
          if (guestName && !bookingId) newData.guest = guestName;
          if (movedBookings) newData.movedBookings = movedBookings;
          if (respMsg) newData.result = respMsg;

          ActivityLogModel.log({
            module: moduleName,
            action,
            bookingId: bookingId || (roomCtx && roomCtx.bookingId) || null,
            status: success ? 'SUCCESS' : 'FAILED',
            errorMessage: success ? null : (respMsg || `HTTP ${res.statusCode}`),
            description,
            amount: amount != null ? amount : null,
            oldData: changes ? beforeSnapshot : null,
            newData: Object.keys(newData).length ? newData : null,
            userId: meta.userId,
            userName: meta.userName,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            propertyId: req.propertyId || null
          });
        } catch (e) {
          console.error('⚠️ auditTrail middleware failed:', e.message);
        }
      };

      res.on('finish', () => { writeEntry(); });
      res.on('close', () => { writeEntry(); });
    } catch (e) {
      console.error('⚠️ auditTrail middleware setup failed:', e.message);
    }
    next();
  };
}

module.exports = { auditTrail };
