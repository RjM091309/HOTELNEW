// ========================================
// ACTIVITY LOG / AUDIT TRAIL VIEWER
// End-user friendly: plain-language rows, click a row for before/after detail.
// ========================================

let activityLogTable = null;
let activityLogRows = [];

const AL_ACTION_PHRASES = {
	BOOKING_CREATE: 'New booking', BOOKING_UPDATE: 'Booking edited', BOOKING_CANCEL: 'Booking cancelled',
	BOOKING_STATUS_UPDATE: 'Status changed', CHECKOUT: 'Check-out', CHECK_IN: 'Check-in',
	CHECK_IN_WITH_DEPOSIT: 'Check-in (deposit)', CHECK_IN_RESERVATION: 'Check-in',
	MOVE_TO_OCCUPIED: 'Moved to occupied', ROOM_TRANSFER: 'Room transfer', BOOKING_EXTEND: 'Stay extended', BOOKING_REDUCE: 'Stay reduced',
	LATE_CHECKOUT: 'Late check-out', DISCOUNT_APPLY: 'Discount', PAYMENT_ADD: 'Payment',
	GROUP_PAYMENT_ADD: 'Group payment', PAYMENT_STATUS_UPDATE: 'Payment status', EXTEND_PAYMENT_STATUS_UPDATE: 'Ext. payment status',
	SERVICE_ADD: 'Service added', SERVICE_REMOVE: 'Service removed', SERVICE_STATUS_UPDATE: 'Service status',
	SECURITY_DEPOSIT_REFUND: 'Deposit refund', SECURITY_DEPOSIT_REVERT: 'Deposit revert',
	ROOM_CREATE: 'Room added', ROOM_UPDATE: 'Room edited', ROOM_DELETE: 'Room deleted',
	ROOM_STATUS_UPDATE: 'Room status',  MAINTENANCE_SET: 'Maintenance', MAINTENANCE_REOPEN: 'Maintenance reopen',
	MAINTENANCE_COMPLETE: 'Maintenance done', RESERVATION_REOPEN: 'Reopened',
	REMARK_ADD: 'Remark added', REMARK_UPDATE: 'Remark edited', REMARK_DELETE: 'Remark deleted',
	DELETE: 'Deleted', UPDATE: 'Edited',
	COMPLAINT_REQUEST_ADD: 'Request added', COMPLAINT_REQUEST_UPDATE: 'Request edited',
	COMPLAINT_REQUEST_STATUS: 'Request status', COMPLAINT_REQUEST_DELETE: 'Request deleted',
	VOUCHER_GENERATE: 'Voucher', CARD_REGISTER: 'Key card', RECEIPT_CREATE: 'Receipt created',
	RECEIPT_UPDATE: 'Receipt edited', RECEIPT_DELETE: 'Receipt deleted',
	LOGIN: 'Signed in', LOGOUT: 'Signed out', LOGIN_FAILED: 'Failed sign-in',
	// bookings / front desk
	BOOKING_PENDING: 'Marked Pending', BOOKING_DELETE: 'Booking deleted', GROUP_BOOKING_CREATE: 'New group booking',
	GROUP_BOOKING_UPDATE: 'Group booking edited', GROUP_BOOKING_CANCEL: 'Group booking cancelled', GROUP_REMARK_ADD: 'Group remark added',
	DIRECT_RESERVATION_ASSIGN_ROOM: 'Room assigned', NOTIFICATIONS_MARK_READ: 'Notifications read', CHECK_IN_NOTIFY: 'Check-in notice',
	ROOM_STATUS_BULK_UPDATE: 'Room status (bulk)', SERVICE_REDUCE: 'Service reduced', GROUP_SERVICE_ADD: 'Group service added',
	GROUP_SERVICE_REMOVE: 'Group service removed', RECEIPT_PRINT: 'Receipt printed', RECEIPT_NO_UPDATE: 'Receipt no. changed',
	OVERPAYMENT_REFUND: 'Overpayment refund', QUOTATION_GENERATE: 'Quotation', SHIFT_END: 'Shift ended',
	GUEST_CREDIT_USED: 'Guest credit used', CLEANING_STARTED: 'Cleaning started', CARD_TOKEN_RENEW: 'Key card renewed',
	CARD_WRITER_CONFIG_SAVE: 'Card writer settings', CARD_WRITER_CREDENTIALS_SAVE: 'Card writer login', INTEGRATION_ROOM_UPDATE: 'Integration room',
	ROOM_REQUEST_CREATE: 'Room request added', ROOM_REQUEST_COMPLETE: 'Room request done', ROOM_REQUEST_CANCEL: 'Room request cancelled',
	ROOM_REQUEST_ACCEPT: 'Room request accepted', ROOM_REQUEST_RELEASE: 'Room request released',
	ROOM_CLEARANCE_ADD: 'Clearance added', ROOM_CLEARANCE_UPDATE: 'Clearance edited', ROOM_CLEARANCE_DELETE: 'Clearance deleted',
	// accounts
	USER_CREATE: 'Account created', USER_UPDATE: 'Account edited', USER_DELETE: 'Account deleted',
	PROFILE_UPDATE: 'Own profile edited', PASSWORD_CHANGE: 'Password changed', PROFILE_PHOTO_UPDATE: 'Profile photo',
	// guests / expenses / staff / lists
	GUEST_CREATE: 'Guest added', GUEST_UPDATE: 'Guest edited', GUEST_DELETE: 'Guest deleted',
	GUEST_TYPE_ADD: 'Guest type added', GUEST_TYPE_UPDATE: 'Guest type edited', GUEST_TYPE_TOGGLE: 'Guest type on/off', GUEST_TYPE_DELETE: 'Guest type deleted',
	GUEST_LEVEL_ADD: 'Guest level added', GUEST_LEVEL_UPDATE: 'Guest level edited', GUEST_LEVEL_TOGGLE: 'Guest level on/off', GUEST_LEVEL_DELETE: 'Guest level deleted',
	EXPENSE_ADD: 'Expense added', EXPENSE_UPDATE: 'Expense edited', EXPENSE_DELETE: 'Expense deleted',
	EXPENSE_CATEGORY_ADD: 'Expense category added', EXPENSE_CATEGORY_RENAME: 'Expense category renamed', EXPENSE_CATEGORY_DELETE: 'Expense category deleted',
	EMPLOYEE_CREATE: 'Employee added', EMPLOYEE_UPDATE: 'Employee edited', EMPLOYEE_DELETE: 'Employee deleted',
	SERVICE_ITEM_CREATE: 'Service listed', SERVICE_ITEM_UPDATE: 'Service list edited', SERVICE_ITEM_DELETE: 'Service unlisted',
	VEHICLE_CREATE: 'Vehicle added', VEHICLE_UPDATE: 'Vehicle edited', VEHICLE_DELETE: 'Vehicle deleted',
	// rooms / rates
	ROOM_TYPE_CREATE: 'Room type added', ROOM_TYPE_UPDATE: 'Room type edited', ROOM_TYPE_DELETE: 'Room type deleted',
	AMENITY_CREATE: 'Amenity added', AMENITY_UPDATE: 'Amenity edited', AMENITY_DELETE: 'Amenity deleted',
	SEASON_CREATE: 'Season added', SEASON_UPDATE: 'Season edited', ROOM_CONTROL_SETTINGS_SAVE: 'Room control settings', ROOM_CONTROL_EMERGENCY: 'Room control emergency',
	ROOM_RATES_SAVE: 'Room rates saved', RATE_CATEGORY_ADD: 'Rate category added', RATE_CATEGORY_RENAME: 'Rate category renamed',
	RATE_CATEGORY_DELETE: 'Rate category deleted', SEASON_MONTHS_SAVE: 'Season months', POOL_VILLA_RATES_SAVE: 'Pool villa rates',
	// channels / agencies / credit
	CHANNEL_CREATE: 'Channel added', CHANNEL_UPDATE: 'Channel edited', CHANNEL_TOGGLE: 'Channel on/off',
	AGENCY_ADD: 'Agency added', AGENCY_UPDATE: 'Agency edited', AGENCY_DELETE: 'Agency deleted', AGENCY_BULK_PAYMENT: 'Agency bulk payment',
	CREDIT_SETTLE: 'Credit settled', CREDIT_PAY: 'Credit paid',
	// messaging
	TELEGRAM_CONFIG_SAVE: 'Telegram settings', TELEGRAM_CONFIG_DELETE: 'Telegram removed', TELEGRAM_MESSAGE_SEND: 'Telegram message',
	TELEGRAM_WEBHOOK_SET: 'Telegram webhook set', TELEGRAM_WEBHOOK_DELETE: 'Telegram webhook removed',
	TELEGRAM_POLLING_START: 'Telegram bot started', TELEGRAM_POLLING_STOP: 'Telegram bot stopped',
	SETTLEMENT_SEND: 'Settlement sent', KAKAO_CONFIG_SAVE: 'KakaoTalk settings', KAKAO_CONFIG_DELETE: 'KakaoTalk removed',
	KAKAO_LOGIN: 'KakaoTalk sign-in', SETTLEMENT_SEND_KAKAO: 'Settlement sent (Kakao)',
	// transport / system
	FLIGHT_CREATE: 'Flight added', FLIGHT_UPDATE: 'Flight edited', FLIGHT_DELETE: 'Flight deleted',
	PICKUP_DROP_UPDATE: 'Pickup/drop edited', PICKUP_DROP_DELETE: 'Pickup/drop deleted',
	TEST_DATA_PURGE: 'Test data purged', CHANNEX_ROOM_TYPES_SYNC: 'Channex sync',
	// codes written before the actions had names (older rows)
	POST_OUT_PENDING: 'Marked Pending', POST_OVERPAY_REFUND: 'Overpayment refund', POST_RECEIPT_PDF: 'Receipt printed',
	POST_UPDATE_RECEIPT_NO: 'Receipt no. changed', POST_GENERATE_QUOTATION: 'Quotation', POST_ADD_SERVICE_TO_GROUP_ROOMS: 'Group service added',
	POST_REMOVE_GROUP_SERVICES: 'Group service removed', POST_REDUCE_SERVICE: 'Service reduced', POST_DELETE: 'Booking deleted',
	PUT_UPDATESTATUSBULK: 'Room status (bulk)', POST_CANCEL_PREVIEW: 'Refund preview', POST_END_SHIFT: 'Shift ended'
};

// Source = the landing page / menu where the function lives.
const AL_CATEGORY = {
	dashboard: 'Dashboard',
	calendar: 'Calendar',
	booking: 'Booking',
	payments: 'Payment Management',
	integration: 'Settings',
	room: 'Rooms',
	auth: 'Sign-in',
	housekeeping: 'Housekeeping app',
	payment: 'Payment Management',
	user: 'User Accounts',
	guest: 'Guests',
	expenses: 'Expenses',
	employee: 'Employees',
	services: 'Services',
	vehicle: 'Vehicles',
	room_rates: 'Room Rates',
	booking_channel: 'Booking Channels',
	credit: 'Credit',
	deposits: 'Deposits',
	telegram: 'Telegram / Kakao',
	agency: 'Agencies',
	flight: 'Flights',
	pickup_drop: 'Pickup / Drop',
	delete_data: 'Delete Data',
	channex: 'Channex',
	property: 'Property',
	room_request: 'Room Requests',
	room_clearance: 'Room Clearance',
	general: 'System'
};

// One badge colour per Source (class suffix -> defined in the page <style>).
const AL_SOURCE_CLASS = {
	dashboard: 'dashboard',
	calendar: 'calendar',
	booking: 'booking',
	payments: 'payments',
	integration: 'settings',
	room: 'rooms',
	auth: 'auth',
	housekeeping: 'rooms',
	payment: 'payments',
	credit: 'payments',
	deposits: 'payments',
	agency: 'payments',
	user: 'auth',
	room_rates: 'rooms',
	room_request: 'rooms',
	room_clearance: 'rooms',
	booking_channel: 'settings',
	telegram: 'settings',
	channex: 'settings',
	property: 'settings',
	delete_data: 'danger',
	general: 'system'
};

const AL_FIELD_LABELS = {
	guestName: 'Guest', roomNumber: 'Room', checkIn: 'Check-in', checkOut: 'Check-out',
	nights: 'Nights', bookingStatus: 'Booking Status', checkInStatus: 'Check-in Status',
	guests: 'Guests', bedCount: 'Beds', remarks: 'Remarks', roomRate: 'Room Rate',
	discount: 'Discount', reservationFee: 'Reservation Fee', paymentStatus: 'Payment Status',
	totalCost: 'Total Cost', paidAmount: 'Paid Amount', balance: 'Balance',
	securityDeposit: 'Security Deposit', extended: 'Extended', extendedDays: 'Extended Days',
	lateCheckout: 'Late Check-out', holdPending: 'Hold Pending', servicesTotal: 'Extra Services'
};

const AL_MONEY_HINT = /(rate|cost|amount|deposit|fee|discount|balance|total|charge|paid|price)/i;
const AL_DATE_HINT = /(date|check ?-?in|check ?-?out)/i;

const AL_TZ = 'Asia/Manila';   // every time on this page is Manila time, wherever the admin's browser is

let alRangeFrom = null;   // 'YYYY-MM-DD' (a Manila calendar day)
let alRangeTo = null;
let alFlatpickr = null;
let alOptionsLoaded = false;

// Table column -> the key the server sorts on (controller / model SORTABLE)
const AL_SORT_KEYS = ['description', 'source', 'amount', 'action', 'user', 'ip', 'date'];

function alInit() {
	if (typeof $ === 'undefined' || typeof $.fn.DataTable === 'undefined') { setTimeout(alInit, 100); return; }
	alInitTable();
	alInitDateRange();
	alLoadFilterOptions();
	alBindEvents();
}

function alInitDateRange() {
	const el = document.getElementById('al-date-range');
	if (!el || typeof flatpickr === 'undefined') return;

	alFlatpickr = flatpickr(el, {
		mode: 'range',
		showMonths: 2,
		altInput: true,
		altFormat: 'M j, Y',
		dateFormat: 'Y-m-d',
		locale: { firstDayOfWeek: 1 },
		onChange: function (dates, str, inst) {
			if (dates.length === 2) {
				// the calendar days as picked (sent as text, so the browser's own time zone plays no part)
				alRangeFrom = inst.formatDate(dates[0], 'Y-m-d');
				alRangeTo = inst.formatDate(dates[1], 'Y-m-d');
				alReload();
			} else if (dates.length === 0 && (alRangeFrom || alRangeTo)) {
				alRangeFrom = alRangeTo = null;
				alReload();
			}
		}
	});
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', alInit);
else alInit();

// The filters as the server reads them (controller readFilters)
function alFilters() {
	const v = (id) => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
	const f = {
		user: v('al-f-user'), action: v('al-f-action'), module: v('al-f-module'),
		status: v('al-f-status'), country: v('al-f-country'), ip: v('al-f-ip')
	};
	if (alRangeFrom && alRangeTo) { f.dateFrom = alRangeFrom; f.dateTo = alRangeTo; }
	Object.keys(f).forEach(k => { if (!f[k]) delete f[k]; });
	return f;
}

function alReload() {
	if (activityLogTable) activityLogTable.ajax.reload(null, true);
	alSyncQuickButtons();
}

function alInitTable() {
	activityLogTable = $('#activity_log_tbl').DataTable({
		serverSide: true,
		processing: true,
		searchDelay: 400,
		responsive: true,
		pageLength: 10,
		lengthMenu: [10, 25, 50, 100],
		order: [[6, 'desc']],
		autoWidth: false,
		ajax: function (dt, callback) {
			const ord = (dt.order && dt.order[0]) || { column: 6, dir: 'desc' };
			const params = Object.assign({
				draw: dt.draw, start: dt.start, length: dt.length,
				search: (dt.search && dt.search.value) || '',
				orderBy: AL_SORT_KEYS[ord.column] || 'date', orderDir: ord.dir
			}, alFilters());
			$.ajax({
				url: '/activity-log/data', type: 'GET', dataType: 'json', data: params,
				success: function (res) {
					if (!res || !res.success) { callback({ draw: dt.draw, recordsTotal: 0, recordsFiltered: 0, data: [] }); return; }
					activityLogRows = res.data || [];
					callback({ draw: res.draw, recordsTotal: res.recordsTotal, recordsFiltered: res.recordsFiltered, data: activityLogRows });
				},
				error: function (xhr) {
					callback({ draw: dt.draw, recordsTotal: 0, recordsFiltered: 0, data: [] });
					if (window.Swal) Swal.fire('Error', xhr && xhr.status === 403 ? 'Only an Admin can open the activity log.' : 'Could not load the activity log.', 'error');
				}
			});
		},
		columns: [
			{ data: null, width: '30%', render: function (d, t, r) { return alDescription(r, alFailed(r)); } },
			{ data: null, width: '10%', render: function (d, t, r) { return alSourceBadge(r.MODULE); } },
			{
				data: null, width: '10%',
				render: function (d, t, r) {
					const amt = alRowAmount(r);
					return amt != null ? '<span class="al-amt">' + alPeso(amt) + '</span>' : '<span class="al-muted">—</span>';
				}
			},
			{ data: null, width: '12%', render: function (d, t, r) { const a = alHumanAction(r.ACTION); return '<span class="al-act al-2line" title="' + alEsc(a) + '">' + alEsc(a) + '</span>'; } },
			{ data: null, width: '12%', render: function (d, t, r) { const u = r.PROCESSED_BY || 'System'; return '<span class="al-user al-2line" title="' + alEsc(u) + '">' + alEsc(u) + '</span>'; } },
			{ data: null, width: '13%', render: function (d, t, r) { return alIpCell(r); } },
			{ data: null, width: '13%', render: function (d, t, r) { return alDateCell(r.ENCODED_DT); } }
		],
		createdRow: function (row, r) {
			row.setAttribute('data-id', r.IDNo);
			if (alFailed(r)) row.classList.add('al-row-failed');
		},
		language: {
			search: '',
			searchPlaceholder: 'Search description, guest, room, IP…',
			lengthMenu: 'Show _MENU_',
			info: 'Showing _START_ to _END_ of _TOTAL_ activities',
			infoEmpty: 'No activities',
			infoFiltered: '(filtered from _MAX_)',
			zeroRecords: 'No matching activities found',
			processing: 'Loading…'
		}
	});
}

// Filter dropdowns: the values that occur in this property's log
function alLoadFilterOptions() {
	$.ajax({
		url: '/activity-log/filter-options', type: 'GET', dataType: 'json',
		success: function (res) {
			if (!res || !res.success) return;
			alFillSelect('al-f-user', res.users || [], v => v);
			alFillSelect('al-f-action', res.actions || [], alHumanAction);
			alFillSelect('al-f-module', res.modules || [], m => AL_CATEGORY[m] || alTitle(m));
			alFillSelect('al-f-country', res.countries || [], v => v);
			alOptionsLoaded = true;
		}
	});
}

function alFillSelect(id, values, label) {
	const sel = document.getElementById(id);
	if (!sel) return;
	const keep = sel.value;
	Array.from(sel.querySelectorAll('option[data-dyn]')).forEach(o => o.remove());
	values
		.map(v => ({ v: v, l: label(v) }))
		.sort((x, y) => String(x.l).localeCompare(String(y.l)))
		.forEach(o => {
			const opt = document.createElement('option');
			opt.value = o.v; opt.textContent = o.l; opt.setAttribute('data-dyn', '1');
			sel.appendChild(opt);
		});
	sel.value = keep;
}

// Quick buttons: preset filters
const AL_QUICK = {
	'logins': { action: 'LOGIN', status: '' },
	'failed-logins': { action: 'LOGIN_FAILED', status: '' },
	'failed': { action: '', status: 'FAILED' }
};
function alApplyQuick(key) {
	const q = AL_QUICK[key];
	if (!q) return;
	const on = alQuickActive() === key;
	alSetSelect('al-f-action', on ? '' : q.action);
	alSetSelect('al-f-status', on ? '' : q.status);
	alReload();
}
function alSetSelect(id, value) {
	const sel = document.getElementById(id);
	if (!sel) return;
	if (value && !Array.from(sel.options).some(o => o.value === value)) {
		const opt = document.createElement('option');
		opt.value = value; opt.textContent = alHumanAction(value); opt.setAttribute('data-dyn', '1');
		sel.appendChild(opt);
	}
	sel.value = value;
}
function alQuickActive() {
	const f = alFilters();
	return Object.keys(AL_QUICK).find(k => (f.action || '') === AL_QUICK[k].action && (f.status || '') === AL_QUICK[k].status) || null;
}
function alSyncQuickButtons() {
	const active = alQuickActive();
	document.querySelectorAll('.al-quick-btn').forEach(b => b.classList.toggle('is-on', b.getAttribute('data-quick') === active));
}

function alClearFilters() {
	['al-f-user', 'al-f-action', 'al-f-module', 'al-f-status', 'al-f-country', 'al-f-ip'].forEach(id => {
		const el = document.getElementById(id); if (el) el.value = '';
	});
	if (alFlatpickr) alFlatpickr.clear();
	alRangeFrom = alRangeTo = null;
	if (activityLogTable) activityLogTable.search('');
	alReload();
}

function alGuestRoom(r) {
	const p = [];
	const nd = alParse(r.NEW_DATA) || {};
	const guest = r.BOOKING_GUEST_NAME || nd.guest;
	const room = r.BOOKING_ROOM_NUMBER || nd.room;
	if (guest) p.push(guest);
	if (room) p.push('Room ' + room);
	return p.join(' · ');
}

function alRowChanges(r) {
	const nd = alParse(r.NEW_DATA);
	if (nd && Array.isArray(nd.changes) && nd.changes.length) {
		return nd.changes.map(c => ({ label: c.label || AL_FIELD_LABELS[c.field] || c.field, from: c.from, to: c.to }));
	}
	return [];
}

function alRowAmount(r) {
	if (r.AMOUNT != null && r.AMOUNT !== '' && !isNaN(parseFloat(r.AMOUNT))) return Math.abs(parseFloat(r.AMOUNT));
	const nd = alParse(r.NEW_DATA);
	if (nd && nd.amount != null && !isNaN(parseFloat(nd.amount))) return Math.abs(parseFloat(nd.amount));
	const changes = alRowChanges(r);
	for (const f of ['Paid Amount', 'Discount', 'Extra Services', 'Security Deposit', 'Total Cost']) {
		const c = changes.find(x => x.label === f);
		if (c) { const d = Math.abs(Number(c.to || 0) - Number(c.from || 0)); if (d) return d; }
	}
	return null;
}

// A stored description that looks like developer output (endpoint, HTTP, ACTION token).
function alIsTechnical(s) {
	return /\((?:POST|PUT|DELETE|PATCH|GET)\s|\bHTTP\b|\[HTTP|^[A-Z][A-Z0-9_]{3,}\s+(?:booking|via|#)/i.test(s || '');
}

// Plain-language activity sentence (plain string, no markup).
function alSentence(r) {
	let base = (r.DESCRIPTION || '')
		.replace(/^FAILED:\s*/i, '')
		.replace(/\s*\(₱\s*[\d,]+(?:\.\d{1,2})?\)/g, '')   // amount has its own column
		.replace(/\bRm\.?\s+(?=\d)/g, 'Room ')              // "Rm 311" -> "Room 311" (legacy rows)
		.trim();

	// older rows were written with the action code as words ("Post out pending — ..."): use the action's name instead
	// (only the old fallback codes like POST_OUT_PENDING, and only a whole-word match: "Booking updated" stays as it is)
	const codeWords = alTitle(r.ACTION);
	if (/^(POST|PUT|PATCH|DELETE)_/.test(String(r.ACTION || '')) && AL_ACTION_PHRASES[r.ACTION]
		&& base.toLowerCase().indexOf(codeWords.toLowerCase()) === 0 && !/[a-z0-9]/i.test(base.charAt(codeWords.length))) {
		base = AL_ACTION_PHRASES[r.ACTION] + base.slice(codeWords.length);
	}

	if (!base || alIsTechnical(base)) {
		// Rebuild a clean sentence from structured fields (covers legacy rows).
		base = alHumanAction(r.ACTION);
		if (r.BOOKING_ID) base += ' — Booking #' + r.BOOKING_ID;
		const gr = alGuestRoom(r);
		if (gr) base += ' · ' + gr;
	} else {
		const gr = alGuestRoom(r);
		if (gr && base.indexOf(gr) === -1 && r.BOOKING_GUEST_NAME && base.indexOf(r.BOOKING_GUEST_NAME) === -1) {
			base += ' · ' + gr;
		}
	}
	return base;
}

// HTML cell for the first column - single line, ellipsis, full text on hover.
function alDescription(r, failed) {
	const text = alSentence(r);
	const prefix = failed ? '<span class="al-badge al-badge-failed" style="margin-right:6px;">FAILED</span>' : '';
	return '<span class="al-desc-1line" title="' + alEsc(text) + '">' + prefix + alEsc(text) + '</span>';
}

function alBindEvents() {
	document.getElementById('al-refresh').addEventListener('click', function () { alLoadFilterOptions(); alReload(); });
	document.getElementById('al-export').addEventListener('click', alExport);
	document.getElementById('al-filters-clear').addEventListener('click', alClearFilters);
	['al-f-user', 'al-f-action', 'al-f-module', 'al-f-status', 'al-f-country'].forEach(id => {
		document.getElementById(id).addEventListener('change', alReload);
	});
	let ipTimer = null;
	document.getElementById('al-f-ip').addEventListener('input', function () {
		clearTimeout(ipTimer);
		ipTimer = setTimeout(alReload, 450);
	});
	document.querySelectorAll('.al-quick-btn').forEach(b => b.addEventListener('click', function () { alApplyQuick(b.getAttribute('data-quick')); }));

	$('#activity_log_tbl tbody').on('click', 'tr', function () {
		const id = this.getAttribute('data-id');
		if (id) alShowDetails(id);
	});
}

function alShowDetails(id) {
	const r = activityLogRows.find(x => String(x.IDNo) === String(id));
	if (!r) return;

	document.getElementById('al-d-desc').textContent = alSentence(r);
	document.getElementById('al-d-dt').textContent = alDateNice(r.ENCODED_DT, true) + ' (Manila)';
	document.getElementById('al-d-user').textContent = r.PROCESSED_BY || 'System';
	document.getElementById('al-d-module').innerHTML = alSourceBadge(r.MODULE);
	document.getElementById('al-d-action').textContent = alHumanAction(r.ACTION);
	document.getElementById('al-d-booking').textContent = r.BOOKING_ID ? ('#' + r.BOOKING_ID) : '—';
	document.getElementById('al-d-guestroom').textContent = alGuestRoom(r) || '—';
	const amt = alRowAmount(r);
	document.getElementById('al-d-amount').textContent = amt != null ? alPeso(amt) : '—';
	document.getElementById('al-d-status').innerHTML = alStatusBadge(r.STATUS);
	document.getElementById('al-d-ip').textContent = r.IP_ADDRESS || '—';
	document.getElementById('al-d-location').textContent = alLocation(r) || '—';
	document.getElementById('al-d-device').textContent = alDevice(r.USER_AGENT) || '—';
	document.getElementById('al-d-ua').textContent = r.USER_AGENT ? ' ' + r.USER_AGENT : '';

	const errWrap = document.getElementById('al-d-error-wrap');
	if (r.ERROR_MESSAGE) { document.getElementById('al-d-error').textContent = r.ERROR_MESSAGE; errWrap.hidden = false; }
	else errWrap.hidden = true;

	const changes = alRowChanges(r);
	const tbl = document.getElementById('al-d-changes-tbl');
	const empty = document.getElementById('al-d-changes-empty');
	const tbody = tbl.querySelector('tbody');
	tbody.innerHTML = '';

	// Bulk "move to occupied" - list the affected bookings.
	const nd = alParse(r.NEW_DATA) || {};
	const moved = Array.isArray(nd.movedBookings) ? nd.movedBookings : [];
	const movedWrap = document.getElementById('al-d-moved-wrap');
	const movedBody = document.getElementById('al-d-moved-tbl').querySelector('tbody');
	movedBody.innerHTML = '';
	if (moved.length) {
		moved.forEach(m => {
			const tr = document.createElement('tr');
			tr.innerHTML =
				'<td>#' + alEsc(m.bookingId || '') + '</td>' +
				'<td>' + alEsc(m.guest || '(no name)') + '</td>' +
				'<td>' + alEsc(m.room ? 'Room ' + m.room : '—') + '</td>';
			movedBody.appendChild(tr);
		});
		movedWrap.hidden = false;
	} else {
		movedWrap.hidden = true;
	}

	if (changes.length) {
		changes.forEach(c => {
			const tr = document.createElement('tr');
			tr.innerHTML =
				'<td>' + alEsc(c.label) + '</td>' +
				'<td class="al-chg-from">' + alEsc(alFmtVal(c.label, c.from)) + '</td>' +
				'<td class="al-chg-to">' + alEsc(alFmtVal(c.label, c.to)) + '</td>';
			tbody.appendChild(tr);
		});
		tbl.style.display = ''; empty.style.display = 'none';
	} else {
		tbl.style.display = 'none';
		empty.style.display = moved.length ? 'none' : '';
	}

	if (window.bootstrap && bootstrap.Modal) bootstrap.Modal.getOrCreateInstance(document.getElementById('al-details-modal')).show();
	else $('#al-details-modal').modal('show');
}

function alExport() {
	if (typeof XLSX === 'undefined') { if (window.Swal) Swal.fire('Unavailable', 'Excel export is not available right now.', 'warning'); return; }
	const btn = document.getElementById('al-export');
	btn.disabled = true;
	const ord = (activityLogTable && activityLogTable.order()[0]) || [6, 'desc'];
	const params = Object.assign({
		export: '1',
		search: activityLogTable ? activityLogTable.search() : '',
		orderBy: AL_SORT_KEYS[ord[0]] || 'date', orderDir: ord[1]
	}, alFilters());
	$.ajax({
		url: '/activity-log/data', type: 'GET', dataType: 'json', data: params,
		success: function (res) {
			if (!res || !res.success) { if (window.Swal) Swal.fire('Error', 'Could not export the activity log.', 'error'); return; }
			alWriteExcel(res.data || []);
			if (res.truncated && window.Swal) Swal.fire('Export limited', 'Only the first ' + (res.data || []).length.toLocaleString() + ' matching activities were exported. Narrow the date range to export the rest.', 'info');
		},
		error: function () { if (window.Swal) Swal.fire('Error', 'Could not export the activity log.', 'error'); },
		complete: function () { btn.disabled = false; }
	});
}

function alWriteExcel(rows) {
	const data = rows.map(r => {
		const changes = alRowChanges(r);
		const amt = alRowAmount(r);
		return {
			'Description': alSentence(r),
			'Source': AL_CATEGORY[r.MODULE] || alTitle(r.MODULE),
			'Amount': amt != null ? amt : '',
			'Action': alHumanAction(r.ACTION),
			'Booking No.': r.BOOKING_ID || '',
			'Guest': r.BOOKING_GUEST_NAME || '',
			'Room': r.BOOKING_ROOM_NUMBER || '',
			'Result': alFailed(r) ? 'Failed' : 'Successful',
			'Processed By': r.PROCESSED_BY || 'System',
			'IP Address': r.IP_ADDRESS || '',
			'Location': alLocation(r) || '',
			'Device / Browser': alDevice(r.USER_AGENT) || '',
			'Date & Time (Manila)': alDateNice(r.ENCODED_DT, true),
			'Changes': changes.map(c => c.label + ': ' + alFmtVal(c.label, c.from) + ' -> ' + alFmtVal(c.label, c.to)).join(' | ')
		};
	});
	const ws = XLSX.utils.json_to_sheet(data);
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, ws, 'Activity Log');
	const f = alFilters();
	const span = f.dateFrom ? '_' + f.dateFrom + '_to_' + f.dateTo : '';
	XLSX.writeFile(wb, 'activity_log' + span + '_' + alManilaParts(new Date()).ymd + '.xlsx');
}

// ---------- helpers ----------
function alHumanAction(a) {
	if (!a) return 'Action';
	return AL_ACTION_PHRASES[a] || alTitle(a);
}
function alTitle(s) {
	s = String(s || '').replace(/_/g, ' ').toLowerCase().trim();
	return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}
function alStatusBadge(status) {
	return String(status).toUpperCase() === 'FAILED'
		? '<span class="al-badge al-badge-failed">Failed</span>'
		: '<span class="al-badge al-badge-success">Successful</span>';
}
function alParse(v) {
	if (v === null || v === undefined || v === '') return null;
	if (typeof v === 'object') return v;
	try { return JSON.parse(v); } catch (e) { return null; }
}
function alPeso(v) {
	const n = Number(v);
	if (!isFinite(n)) return String(v);
	return '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function alFmtVal(label, v) {
	if (v === null || v === undefined || v === '') return '(none)';
	const key = String(label || '');
	if (AL_MONEY_HINT.test(key) && !isNaN(parseFloat(v)) && isFinite(v)) return alPeso(v);
	if (AL_DATE_HINT.test(key)) {
		const d = new Date(v);
		if (!isNaN(d.getTime())) return window.moment ? moment(v).format('MMM D, YYYY') : d.toISOString().slice(0, 10);
	}
	if (v === true || v === 1 || v === '1') return 'Yes';
	if (v === false || v === 0 || v === '0') return 'No';
	return String(v);
}
// A stored time shown as Manila time ("Dec 7, 2026, 10:44 PM"), whatever the browser's own time zone.
function alManilaParts(d) {
	const dt = d instanceof Date ? d : new Date(d);
	if (isNaN(dt.getTime())) return null;
	const parts = {};
	new Intl.DateTimeFormat('en-US', {
		timeZone: AL_TZ, year: 'numeric', month: 'short', day: 'numeric',
		hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true
	}).formatToParts(dt).forEach(p => { parts[p.type] = p.value; });
	const num = new Intl.DateTimeFormat('en-CA', { timeZone: AL_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt);
	parts.ymd = num;
	return parts;
}
function alDateNice(d, withSeconds) {
	if (!d) return '';
	const p = alManilaParts(d);
	if (!p) return String(d);
	return p.month + ' ' + p.day + ', ' + p.year + ', ' + p.hour + ':' + p.minute + (withSeconds ? ':' + p.second : '') + ' ' + p.dayPeriod;
}
// Date on the first line, time under it (Manila)
function alDateCell(d) {
	const p = d ? alManilaParts(d) : null;
	if (!p) return '<span class="al-muted">—</span>';
	return '<span class="al-dt-date">' + alEsc(p.month + ' ' + p.day + ', ' + p.year) + '</span>'
		+ '<span class="al-dt-time">' + alEsc(p.hour + ':' + p.minute + ' ' + p.dayPeriod) + '</span>';
}
function alFailed(r) {
	return String(r.STATUS).toUpperCase() === 'FAILED';
}
function alSourceBadge(module) {
	return '<span class="al-cat al-cat--' + (AL_SOURCE_CLASS[module] || 'system') + '">'
		+ alEsc(AL_CATEGORY[module] || alTitle(module)) + '</span>';
}
function alLocation(r) {
	return [r.CITY, r.COUNTRY].filter(Boolean).join(', ');
}
function alIpCell(r) {
	if (!r.IP_ADDRESS) return '<span class="al-muted">—</span>';
	const loc = alLocation(r);
	return '<span class="al-ip" title="' + alEsc(r.IP_ADDRESS + (loc ? ' · ' + loc : '')) + '">' + alEsc(r.IP_ADDRESS) + '</span>'
		+ (loc ? '<span class="al-loc">' + alEsc(loc) + '</span>' : '');
}
// "Chrome 131 · Windows" from a user agent (a rough read; the full text is in the details window)
function alDevice(ua) {
	if (!ua) return '';
	const s = String(ua);
	let browser = '';
	let m;
	if ((m = /Edg(?:e|A|iOS)?\/(\d+)/.exec(s))) browser = 'Edge ' + m[1];
	else if ((m = /OPR\/(\d+)/.exec(s))) browser = 'Opera ' + m[1];
	else if ((m = /SamsungBrowser\/(\d+)/.exec(s))) browser = 'Samsung Internet ' + m[1];
	else if ((m = /(?:Chrome|CriOS)\/(\d+)/.exec(s))) browser = 'Chrome ' + m[1];
	else if ((m = /(?:Firefox|FxiOS)\/(\d+)/.exec(s))) browser = 'Firefox ' + m[1];
	else if ((m = /Version\/(\d+).*Safari/.exec(s))) browser = 'Safari ' + m[1];
	else if (/okhttp|Dart|Dalvik/i.test(s)) browser = 'Phone app';
	let os = '';
	if (/Windows/i.test(s)) os = 'Windows';
	else if (/Android/i.test(s)) os = 'Android';
	else if (/iPhone|iPad|iOS/i.test(s)) os = 'iOS';
	else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
	else if (/Linux/i.test(s)) os = 'Linux';
	return [browser, os].filter(Boolean).join(' · ') || s.slice(0, 40);
}
function alEsc(s) {
	return String(s == null ? '' : s)
		.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
