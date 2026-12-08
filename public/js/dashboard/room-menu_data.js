// Room Menu Data Scripts
// Extracted from dashboard.ejs

let selectedCard = null; // Store the currently selected card
let addedServicesMap = {}; // Store added services for each room

// Make functions globally accessible for onclick events
window.addService = function(bookingId) {
    if (typeof addServiceLocal === 'function') {
        return addServiceLocal(bookingId);
    } else {
        console.error('❌ addServiceLocal function not found!');
        return false;
    }
};

// Also make other functions globally accessible
window.calculateBalance = calculateBalance;
window.calculateTotalCost = calculateTotalCost;
window.updateAddedServicesList = updateAddedServicesList;
window.saveServices = saveServices;
window.removeService = removeService;
window.loadServices = loadServices;
window.loadExistingServicesForModal = loadExistingServicesForModal;
window.loadBookingDetails = loadBookingDetails;
window.handleServiceSelectionChange = handleServiceSelectionChange;
window.toggleCustomCost = toggleCustomCost;
window.toggleCustomService = toggleCustomService;
window.loadGuestDetails = loadGuestDetails;
window.loadTransferHistory = loadTransferHistory;
window.openExtendModal = openExtendModal;
window.triggerTransferFromMenu = triggerTransferFromMenu;
window.openRoomMenuModal = openRoomMenuModal;
window.createDynamicRoomModal = createDynamicRoomModal;
// Dark theme for the windows opened from the booking details: Remarks, Complaint / Request and their edit windows (one stylesheet, added once)
(function () {
    const X = 'html[data-theme="dark"] :is([id^="remarksModal_"], [id^="complaintRequestModal_"], [id^="editRemarkModal_"], [id^="editComplaintRequestModal_"])';
    const A = 'var(--property-accent, #e8590c)';
    const AL = 'color-mix(in srgb, var(--property-accent, #e8590c) 78%, #ffffff)';
    const css = `
    ${X} .modal-content { background: #11141d !important; border: 1px solid color-mix(in srgb, ${A} 30%, #2a2f3d) !important; border-image: none !important; color: #e8ecf5 !important; }
    ${X} .modal-header, ${X} .modal-footer { background: #0d1018 !important; border-color: #262b3a !important; }
    ${X} .modal-title, ${X} .modal-title strong { color: ${AL} !important; }
    ${X} .modal-body { background: #11141d !important; color: #e8ecf5 !important; }
    ${X} .card { background: linear-gradient(135deg, color-mix(in srgb, ${A} 10%, #181c28) 0%, #141824 62%) !important; border: 1px solid color-mix(in srgb, ${A} 26%, #2a3042) !important; color: #e8ecf5 !important; }
    ${X} .card-header { background: color-mix(in srgb, ${A} 12%, #181c28) !important; border-bottom: 1px solid color-mix(in srgb, ${A} 30%, transparent) !important; }
    ${X} .card-header h6, ${X} .text-primary, ${X} .text-success { color: ${AL} !important; }
    ${X} .form-label, ${X} label { color: #b4bccd !important; }
    ${X} .form-control, ${X} .form-select, ${X} textarea, ${X} select { background-color: #151a27 !important; color: #e8ecf5 !important; border-color: #323a50 !important; color-scheme: dark; }
    ${X} option { background: #151a27 !important; color: #e8ecf5 !important; }
    ${X} .form-control::placeholder { color: #7f889c !important; }
    ${X} .form-control:focus, ${X} .form-select:focus { border-color: ${A} !important; box-shadow: 0 0 0 .15rem color-mix(in srgb, ${A} 25%, transparent) !important; }
    ${X} table { background: transparent !important; color: #e8ecf5 !important; --bs-table-bg: transparent; --bs-table-color: #e8ecf5; --bs-table-hover-bg: #1a2030; --bs-table-hover-color: #ffffff; --bs-table-border-color: #262b3a; }
    ${X} thead { background: #1a2030 !important; }
    ${X} thead th { background: #1a2030 !important; color: #dfe5f2 !important; border-color: #262b3a !important; }
    ${X} tbody { background: transparent !important; color: #e8ecf5 !important; }
    ${X} tbody td, ${X} tbody th { background: transparent !important; color: #e8ecf5 !important; border-color: #262b3a !important; }
    ${X} .text-muted { color: #8b93a7 !important; }
    ${X} .btn-close { filter: invert(1) grayscale(1) brightness(1.8); }
    ${X} .btn-secondary { background: #222838 !important; border-color: #323a50 !important; color: #dfe5f2 !important; }
    ${X} .btn-primary { background: ${A} !important; border-color: ${A} !important; color: #fff !important; }
    `;
    const add = () => {
        if (document.getElementById('bd-dark-submodals-css')) return;
        const st = document.createElement('style');
        st.id = 'bd-dark-submodals-css';
        st.textContent = css;
        document.head.appendChild(st);
    };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
})();
// Discount helpers
// Two entry modes share one input: 'pernight' (amount x nights, matches the
// long-standing per-night behavior) and 'manual' (flat total amount, as it
// worked before per-night was added). Clicking the same mode button again
// while it's open collapses the row instead of re-opening it.
window.toggleDiscountInput = function(bookingId, mode){
    mode = mode === 'manual' ? 'manual' : 'pernight';
    const input = document.getElementById(`discountAmountManual-${bookingId}`);
    const remarks = document.getElementById(`discountRemarks-${bookingId}`);
    const applyBtn = document.getElementById(`applyDiscountBtn-${bookingId}`);
    const hint = document.getElementById(`discount-pernight-hint-${bookingId}`);
    const perNightBtn = document.getElementById(`discountModePerNightBtn-${bookingId}`);
    const manualBtn = document.getElementById(`discountModeManualBtn-${bookingId}`);
    if (!input || !applyBtn) return;

    const isOpen = input.style.display === 'block';
    const currentMode = input.getAttribute('data-mode') || 'pernight';

    if (isOpen && currentMode === mode) {
        input.style.display = 'none';
        if (remarks) remarks.style.display = 'none';
        applyBtn.style.display = 'none';
        if (hint) hint.style.display = 'none';
        if (perNightBtn) perNightBtn.classList.remove('discount-mode-active');
        if (manualBtn) manualBtn.classList.remove('discount-mode-active');
        return;
    }

    input.setAttribute('data-mode', mode);
    input.placeholder = mode === 'pernight' ? 'Amount / night' : 'Amount';
    input.style.display = 'block';
    if (remarks) remarks.style.display = 'block';
    applyBtn.style.display = 'inline-block';
    if (hint) hint.style.display = mode === 'pernight' ? 'block' : 'none';
    if (perNightBtn) perNightBtn.classList.toggle('discount-mode-active', mode === 'pernight');
    if (manualBtn) manualBtn.classList.toggle('discount-mode-active', mode === 'manual');
    setTimeout(() => input.focus(), 0);
};

// Live preview of the discount: while the amount is typed (before Apply) the Grand Total and the Balance already show what they
// will be. Nothing is saved until Apply; the real numbers come back from the server after that (calculateBalance).
(function () {
    const peso = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const num = (txt) => { const m = String(txt == null ? '' : txt).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : 0; };
    const state = {};   // bookingId -> { grand, balance, discount, shownGrand }
    function paint(bookingId, grandEl, balEl, st, on) {
        [grandEl, balEl].forEach((el) => { if (!el) return; el.style.textDecoration = on ? 'underline dotted' : ''; el.style.textUnderlineOffset = on ? '3px' : ''; el.title = on ? 'Preview: press Apply to save this discount' : ''; });
    }
    function preview(bookingId) {
        const input = document.getElementById(`discountAmountManual-${bookingId}`);
        const grandEl = document.getElementById(`grand-total-${bookingId}`);
        const balEl = document.getElementById(`Balance-${bookingId}`);
        if (!input || !grandEl || !balEl) return;
        let st = state[bookingId];
        // the numbers on screen are not the ones this preview drew: they are the real ones (page just loaded / refreshed), take them again
        if (!st || grandEl.textContent !== st.shownGrand) {
            const row = document.getElementById(`discount-row-${bookingId}`);
            const shown = row && row.style.display !== 'none' ? num((document.getElementById(`discount-amount-${bookingId}`) || {}).textContent) : 0;
            st = state[bookingId] = { grand: num(grandEl.textContent), balance: num(balEl.textContent), discount: Math.abs(shown), shownGrand: null };
        }
        const raw = String(input.value || '').trim();
        if (raw === '') { grandEl.textContent = peso(st.grand); balEl.textContent = peso(st.balance); st.shownGrand = grandEl.textContent; paint(bookingId, grandEl, balEl, st, false); return; }
        const amount = Math.max(0, parseFloat(raw) || 0);
        const mode = input.getAttribute('data-mode') || 'pernight';
        const nights = Math.max(1, parseInt((document.getElementById(`total-days-${bookingId}`) || {}).textContent, 10) || 1);
        const base = st.grand + st.discount;                                   // the price with no discount at all
        const wanted = mode === 'pernight' ? amount * nights : amount;       // Apply replaces the discount that is already there
        const applied = Math.min(wanted, base);
        grandEl.textContent = peso(base - applied);
        balEl.textContent = peso(Math.max(0, st.balance + st.discount - applied));
        st.shownGrand = grandEl.textContent;
        paint(bookingId, grandEl, balEl, st, true);
    }
    window.__discPreviewReset = (id) => { delete state[id]; const g = document.getElementById(`grand-total-${id}`), b = document.getElementById(`Balance-${id}`); paint(id, g, b, null, false); };
    document.addEventListener('input', (e) => {
        const el = e.target;
        if (el && typeof el.id === 'string' && el.id.indexOf('discountAmountManual-') === 0) preview(el.id.slice('discountAmountManual-'.length));
    });
    // changing the mode (per night / manual price) changes the preview too
    document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.discount-mode-btn');
        if (!b || typeof b.id !== 'string') return;
        const id = b.id.replace(/^discountMode(PerNight|Manual)Btn-/, '');
        setTimeout(() => preview(id), 0);
    });
})();

window.applyManualDiscount = function(bookingId){
    const amountInput = document.getElementById(`discountAmountManual-${bookingId}`);
    const remarksInput = document.getElementById(`discountRemarks-${bookingId}`);
    if (!amountInput) return;
    const amount = parseFloat(amountInput.value);
    if (isNaN(amount) || amount < 0){
        toastWarning('Validation', 'Please enter a valid discount amount.');
        return;
    }
    const mode = amountInput.getAttribute('data-mode') || 'pernight';
    fetch('/booking/apply-discount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: new URLSearchParams({ bookingId: bookingId, amount: amount, perNight: mode === 'pernight' ? '1' : '0', remarks: (remarksInput ? remarksInput.value : '') }).toString()
    })
    .then(res => {
        if (!res.ok) throw new Error('Failed to apply discount');
        return res.json();
    })
    .then((r) => {
        const applied = (r && r.result && r.result.appliedAmount != null) ? r.result.appliedAmount : null;
        toastSuccess('Success', applied != null
            ? `Discount applied: ₱${Number(applied).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
            : 'Discount applied');
        if (window.__discPreviewReset) window.__discPreviewReset(bookingId);
        calculateBalance(bookingId, bookingId);
    })
    .catch(err => {
        console.error('Failed to apply discount', err);
        toastError('Error', 'Failed to apply discount');
    });
};

// Remove an applied discount: sends amount 0 so the backend zeroes the billing
// discount, deletes the discount payment row, and clears the discount remark.
window.removeManualDiscount = function(bookingId){
    const run = () => {
        fetch('/booking/apply-discount', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            body: new URLSearchParams({ bookingId: bookingId, amount: 0, remarks: '' }).toString()
        })
        .then(res => { if (!res.ok) throw new Error('Failed to remove discount'); return res.json(); })
        .then(() => {
            toastSuccess('Success', 'Discount removed');
            const amt = document.getElementById(`discountAmountManual-${bookingId}`);
            if (amt) amt.value = '';
            const rem = document.getElementById(`discountRemarks-${bookingId}`);
            if (rem) rem.value = '';
            if (window.__discPreviewReset) window.__discPreviewReset(bookingId);
            calculateBalance(bookingId, bookingId);
        })
        .catch(err => {
            console.error('Failed to remove discount', err);
            toastError('Error', 'Failed to remove discount');
        });
    };

    if (typeof Swal !== 'undefined') {
        Swal.fire({
            title: 'Remove discount?',
            text: 'This clears the discount amount and its remark from this booking.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Yes, remove',
            cancelButtonText: 'Cancel',
            confirmButtonColor: '#dc3545'
        }).then((r) => { if (r.isConfirmed) run(); });
    } else if (confirm('Remove the discount from this booking?')) {
        run();
    }
};

// Add a function to refresh services when payment status changes
window.refreshServicesList = function(bookingId) {
    loadExistingServicesForModal(bookingId);
};

// Toast helpers using PMSCore when available, with safe fallbacks
function notifyToast(type, heading, message, options = {}) {
    try {
        if (typeof PMSCore !== 'undefined' && PMSCore.showToast) {
            PMSCore.showToast(type, heading, message, options);
            return;
        }
        if (typeof $ !== 'undefined' && typeof $.toast === 'function') {
            $.toast({
                heading: heading,
                text: message,
                position: (options && options.position) || 'top-right',
                loaderBg: '#0c2a42',
                icon: type === 'danger' ? 'error' : type,
                hideAfter: (options && options.hideAfter) || 5000,
                stack: (options && options.stack) || 6
            });
            return;
        }
        if (typeof Swal !== 'undefined' && Swal.fire) {
            Swal.fire({ icon: type === 'danger' ? 'error' : type, title: heading, text: message });
            return;
        }
        console[type === 'error' || type === 'danger' ? 'error' : 'log'](`${heading}: ${message}`);
    } catch (e) {
        console.error('Toast error:', e);
    }
}

function toastSuccess(heading, message, options = {}) { notifyToast('success', heading, message, options); }
function toastError(heading, message, options = {}) { notifyToast('error', heading, message, options); }
function toastWarning(heading, message, options = {}) { notifyToast('warning', heading, message, options); }
function toastInfo(heading, message, options = {}) { notifyToast('info', heading, message, options); }

// Function to open the Room Menu Modal and store the selected room card
/**
* Opens the full "Room Menu" modal if it exists,
* otherwise creates a dynamic modal with room details.
*
* @param {string|number} bookingId
* @param {FullCalendar.EventApi} [event]  – the clicked calendar event
*/
function formatBookingChannelLabel(channel) {
  if (!channel || channel === 'null' || channel === 'undefined') {
    return 'walk-in';
  }
  const normalized = String(channel).trim().toLowerCase();
  if (normalized === 'booking-channel' || normalized === 'booking channel') {
    return 'OTA';
  }
  if (normalized === 'contracted') return 'Contracted';
  return String(channel);
}

function updateBookingChannelLabel(bookingId, channel) {
  const labelEl = document.getElementById(`booking-channel-label-${bookingId}`);
  if (labelEl) {
    labelEl.textContent = formatBookingChannelLabel(channel);
  }
}

function formatAgencyPayerLabel(agencyPayer) {
  return agencyPayer === 'guest' ? 'Guest' : 'Agency';
}

function escapeRoomMenuHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPaymentRemarkSuffix(remarks) {
  const remark = String(remarks || '').trim();
  if (!remark) return '';

  const normalizedRemark = remark.replace(/^paid\s+/i, '').trim();
  const suffix = (normalizedRemark || remark).toUpperCase();
  return ` - ${suffix}`;
}

function formatPaymentMethodLabel(method) {
  const raw = String(method || '').trim();
  if (!raw) return 'None';

  const labels = {
    cash: 'Cash',
    credit_card: 'Credit Card',
    credit: 'Credit',
    marker: 'Credit',
    check: 'Check',
    bank_transfer: 'Bank Transfer',
    korean_bank: 'Korean Bank',
    guest_credit: 'Guest credit',
    agoda: 'AGODA',
    expedia: 'EXPEDIA'
  };

  const key = raw.toLowerCase();
  if (labels[key]) return labels[key];

  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function fetchLatestPaymentRemark(bookingId) {
  try {
    const response = await fetch(`/payments/get-payments/${bookingId}?_=${Date.now()}`);
    const result = await response.json();
    const payments = (result && result.data) ? result.data : (Array.isArray(result) ? result : []);
    const eligible = payments
      .filter((payment) => {
        const type = String(payment.PAYMENT_TYPE || '').toLowerCase();
        if (type === 'discount' || type === 'security_deposit' || type === 'refund') {
          return false;
        }
        return (parseFloat(payment.AMOUNT_PAID) || 0) > 0;
      })
      .sort((a, b) => new Date(b.PAYMENT_DATE) - new Date(a.PAYMENT_DATE));

    const withRemark = eligible.find((payment) => String(payment.REMARKS || '').trim());
    return String((withRemark || eligible[0])?.REMARKS || '').trim();
  } catch (error) {
    console.warn('Unable to load payment remark:', error);
    return '';
  }
}

function buildRoomCostPaymentBadgeHtml(paymentStatus, remarks) {
  let badge = '';
  if (paymentStatus === 'paid') {
    badge = '<span class="badge bg-success room-cost-status-badge">Paid</span>';
  } else if (paymentStatus === 'partial_paid') {
    badge = '<span class="badge bg-warning room-cost-status-badge">Partial Paid</span>';
  } else {
    badge = '<span class="badge bg-warning room-cost-status-badge">Unpaid</span>';
  }

  // Only the badge: the payment note (card receipt, who paid...) is read in Messages & Reports, not repeated under the Room Cost.
  return badge;
}

async function updateRoomCostPaymentDisplay(bookingId, paymentStatus, formattedRoomCost) {
  const totalRoomCostElement = document.getElementById(`total-room-cost-${bookingId}`);
  if (!totalRoomCostElement) return;

  totalRoomCostElement.innerHTML = `₱${formattedRoomCost} ${buildRoomCostPaymentBadgeHtml(paymentStatus)}`;
}

function formatStayDateTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function formatStayDateOnly(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: '2-digit'
  });
}

// Actual check-in / check-out timestamp -> "h:mm AM/PM" (server local time).
function formatActualTimeOnly(ts) {
  if (!ts) return '';
  const d = new Date(String(ts).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

// Actual event's own date + time when available, otherwise the scheduled
// date only: "09/22/26 · 3:04 AM". Deliberately uses the actual timestamp's
// OWN date (not the scheduled date) - a Late Check-In actually arriving
// 12:00 AM-5:59 AM gets rolled back to the previous day in the database
// (see bookingModel.js/updateBookingStatus), so the actual and scheduled
// dates can legitimately differ. Previously this always showed the
// scheduled date and only borrowed the time from actualTs, which silently
// hid that rollback.
function formatStayDateWithActual(scheduledValue, actualTs) {
  if (actualTs) {
    const d = new Date(String(actualTs).replace(' ', 'T'));
    if (!Number.isNaN(d.getTime())) {
      const datePart = d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' });
      const timePart = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      return `${datePart} · ${timePart}`;
    }
  }
  return formatStayDateOnly(scheduledValue);
}

function setInfoText(elementId, value, fallback = '-') {
  const el = document.getElementById(elementId);
  if (!el) return;
  const text = value == null || String(value).trim() === '' ? fallback : String(value);
  el.textContent = text;
}

// May this booking be checked in now? On its booked date at ANY hour, and afterwards - never before that date.
// (What is recorded for an arrival between 12:00 AM and 5:59 AM - Late, previous hotel day - is decided by the server.)
function canCheckInNow(checkInDate, now = new Date()) {
  const dayOf = (value) => { const d = new Date(value); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const booked = dayOf(checkInDate);
  return !Number.isNaN(booked) && booked <= dayOf(now.getTime());
}
window.canCheckInNow = canCheckInNow;

// CHECK_IN_STATUS: 1 = Regular, 0 = Late, 2 = Early
function checkInTimeBadge(status) {
  const s = String(status == null ? 1 : status);
  if (s === '2') return { label: 'Early Check-In', cls: 'bg-info' };
  if (s === '0') return { label: 'Late Check-In', cls: 'bg-warning text-dark' };
  return null; // regular - no badge
}

// LATE_CHECKOUT: 1 = Late check-out, otherwise regular
function checkOutTimeBadge(lateCheckout) {
  const isLate = lateCheckout === 1 || lateCheckout === '1' || lateCheckout === true;
  return isLate ? { label: 'Late Check-Out', cls: 'bg-warning text-dark' } : null;
}

function contractedRateBadge(isContractedRate) {
  const isContracted = isContractedRate === 1 || isContractedRate === '1' || isContractedRate === true;
  return isContracted ? { label: 'Contracted Rate (-₱200/night)', cls: 'bg-info text-dark' } : null;
}

function appendStayTimeBadge(elementId, badge) {
  const el = document.getElementById(elementId);
  if (!el) return;
  // Inline badge right after the date text (same pattern as the Room Cost row).
  el.querySelectorAll('.stay-time-badge').forEach((b) => b.remove());
  if (!badge) return;
  const span = document.createElement('span');
  span.className = `badge ${badge.cls} ms-1 stay-time-badge`;
  span.textContent = badge.label;
  el.appendChild(span);
}

// Text of a stay-date field without any inline status badge (for prompts/logs).
function stayDisplayDateText(elementId) {
  const el = document.getElementById(elementId);
  if (!el) return '-';
  let out = '';
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent;
  });
  out = out.trim();
  return out || '-';
}

function updateAgencyPayerDisplay(bookingId, channel, agencyPayer) {
  const row = document.getElementById(`agency-payer-row-${bookingId}`);
  const valueEl = document.getElementById(`agency-payer-value-${bookingId}`);
  if (!row || !valueEl) return;

  if (channel === 'agency') {
    row.style.display = '';
    valueEl.textContent = formatAgencyPayerLabel(agencyPayer);
    valueEl.style.color = agencyPayer === 'guest' ? '#f0ad4e' : '#5bc0de';
    valueEl.style.fontWeight = '600';
  } else {
    row.style.display = 'none';
  }
}

/** Ensure a nested modal (Payments/Remarks/etc.) stacks above the Room Reservation modal. */
function ensureNestedModalStackCss() {
  let style = document.getElementById('nested-room-modal-stack-css');
  if (!style) {
    style = document.createElement('style');
    style.id = 'nested-room-modal-stack-css';
    document.head.appendChild(style);
  }
  style.textContent = `
    [id^="paymentsModal_"],
    [id^="remarksModal_"],
    [id^="complaintRequestModal_"],
    [id^="editRemarkModal_"],
    [id^="editComplaintRequestModal_"],
    [id^="extendStayModal_"],
    #modal-cancel-booking {
      z-index: 1070 !important;
    }
    [id^="dynamicRoomModal_"].show,
    #modal-editbooking.show {
      z-index: 1055 !important;
    }
    .modal-backdrop.show {
      z-index: 1050 !important;
    }
    /* Extra nested backdrops must not stack opacity (looks pitch-black) */
    .modal-backdrop.show ~ .modal-backdrop.show {
      z-index: 1065 !important;
      opacity: 0 !important;
      pointer-events: none !important;
    }
    #modal-cancel-booking.show {
      pointer-events: auto !important;
      opacity: 1 !important;
    }
    #modal-cancel-booking.show .modal-dialog,
    #modal-cancel-booking.show .modal-content,
    #modal-cancel-booking.show .modal-footer,
    #modal-cancel-booking.show .modal-footer .btn {
      pointer-events: auto !important;
    }
    .voucher-action-wrap {
      position: relative;
      display: inline-block;
    }
    .voucher-action-menu {
      position: absolute;
      bottom: calc(100% + 8px);
      left: 50%;
      transform: translateX(-50%);
      display: none;
      flex-direction: column;
      gap: 6px;
      padding: 8px;
      background: #ffffff;
      border: 1px solid #dee2e6;
      border-radius: 8px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
      z-index: 20;
      min-width: 96px;
    }
    .voucher-action-menu.show {
      display: flex;
    }
    .voucher-action-menu::after {
      content: '';
      position: absolute;
      top: 100%;
      left: 50%;
      transform: translateX(-50%);
      border: 6px solid transparent;
      border-top-color: #ffffff;
    }
    .voucher-action-btn {
      white-space: nowrap;
      font-size: 12px;
      font-weight: 600;
      width: 100%;
    }
  `;
}

function isNestedUnderRoomOrEditModal() {
  return !!document.querySelector(
    '[id^="dynamicRoomModal_"].show, #modal-editbooking.show'
  );
}

/** Hard-clear orphaned Bootstrap backdrops (booking page Remarks → Voucher fade bug). */
function hardClearOrphanedModalBackdrops() {
  const openModals = document.querySelectorAll('.modal.show');
  const backdrops = Array.from(document.querySelectorAll('.modal-backdrop'));

  if (!openModals.length) {
    backdrops.forEach((el) => el.remove());
    document.body.classList.remove('modal-open');
    document.body.style.removeProperty('padding-right');
    document.body.style.removeProperty('overflow');
    return;
  }

  while (backdrops.length > openModals.length) {
    backdrops.shift()?.remove();
  }
}

window.hardClearOrphanedModalBackdrops = hardClearOrphanedModalBackdrops;

function fixNestedModalStack(topModalEl, topZ = 1070) {
  if (!topModalEl) return;
  ensureNestedModalStackCss();
  topModalEl.style.zIndex = String(topZ);

  document.querySelectorAll('[id^="dynamicRoomModal_"].show').forEach((roomModal) => {
    roomModal.style.zIndex = '1055';
  });

  const backdrops = Array.from(document.querySelectorAll('.modal-backdrop.show'));
  backdrops.forEach((backdrop, index) => {
    backdrop.style.zIndex = String(1050 + (index * 15));
  });
  if (backdrops.length) {
    backdrops[backdrops.length - 1].style.zIndex = String(topZ - 5);
  }
}

function resetSharedCancelModal(modalEl) {
  if (!modalEl || typeof bootstrap === 'undefined' || !bootstrap.Modal) return;

  const existing = bootstrap.Modal.getInstance(modalEl);
  if (existing) {
    existing.dispose();
  }

  modalEl.classList.remove('show');
  modalEl.setAttribute('aria-hidden', 'true');
  modalEl.removeAttribute('aria-modal');
  modalEl.style.removeProperty('display');
  modalEl.style.removeProperty('padding-right');
  modalEl.style.removeProperty('z-index');
}

function raiseStackedModal(modalEl, zIndex = 1065) {
  if (!modalEl) return;
  fixNestedModalStack(modalEl, zIndex);
}

function attachNestedModalCleanup(modalEl, zIndex = 1070) {
  if (!modalEl) return;

  const onShown = () => {
    fixNestedModalStack(modalEl, zIndex);
    const editModal = document.getElementById('modal-editbooking');
    if (editModal?.classList.contains('show')) {
      editModal.style.zIndex = '1055';
    }
  };

  const onHidden = () => {
    modalEl.removeEventListener('shown.bs.modal', onShown);
    modalEl.removeEventListener('hidden.bs.modal', onHidden);

    if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
      const instance = bootstrap.Modal.getInstance(modalEl);
      if (instance) instance.dispose();
    }

    modalEl.remove();

    hardClearOrphanedModalBackdrops();

    if (typeof window.cleanupAfterNestedModalClose === 'function') {
      window.cleanupAfterNestedModalClose();
    } else if (typeof window.cleanupModalOverlays === 'function') {
      window.cleanupModalOverlays();
    }
  };

  modalEl.addEventListener('shown.bs.modal', onShown);
  modalEl.addEventListener('hidden.bs.modal', onHidden);
}

window.raiseStackedModal = raiseStackedModal;
window.attachNestedModalCleanup = attachNestedModalCleanup;
window.fixNestedModalStack = fixNestedModalStack;
window.resetSharedCancelModal = resetSharedCancelModal;

// A room of a group: the cancel window starts with no fee and with the refund the rule gives (only the money paid above
// the new bill). One-bill group: the figures are this room's own. Single bookings keep the window as it was.
async function applyGroupCancelRules(bookingId) {
  const note = document.getElementById('cancelGroupRoomNote');
  if (note) { note.style.display = 'none'; note.textContent = ''; }
  $('#manualRefund').data('one-bill', false);
  const plan = await fetch('/booking/cancel_preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingIds: [bookingId], fee: 0 })
  }).then((x) => x.json()).catch(() => null);
  if (!plan || !plan.success || !plan.isGroup || String($('#cancelBookingId').val()) !== String(bookingId)) return;
  const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const room = plan.rooms[0];
  const shared = plan.oneBill;
  const say = (text) => { if (note) { note.textContent = text; note.style.display = 'block'; } };
  // refund and its limit for a fee (one-bill group): the same rule the server uses
  const figure = (fee) => {
    const max = Math.max(0, Math.min(shared.paid, plan.worth - fee));
    const over = Math.max(0, Math.min(shared.paid - (shared.net - plan.worth + fee), max));
    const round = (n) => Math.round(n * 100) / 100;
    return { max: round(max), refund: round(max >= 1 && max - over < 1 ? max : over < 1 ? 0 : over) };
  };
  const show = (max, refund, fee) => {
    if (shared) $('#manualRefund').data('min-refund', refund);
    $('#cancelMaxRefund').text(money(max));
    $('#manualRefund').attr('max', max).data('max-refund', max).data('paid-amount', max).val(refund.toFixed(2)).prop('readonly', max <= 0);
    $('#noPaymentNote').hide();
    // what each box does, right under it (the limits are checked as staff type: checkCancelAmounts in cancel_booking.js)
    $('#refundHelpText').text(max > 0 ? 'Money paid above the new bill. You can change it.'
      : !shared ? 'Locked at 0.00: nothing has been paid yet.'
      : shared.paid > 0 ? 'Locked at 0.00: the fee keeps this room’s whole price.' : 'Locked at 0.00: the group has not paid anything yet.');
    $('#feeHelpText').text(shared && fee > 0
      ? `${money(fee)} of this room's ${money(plan.worth)} stays on the group's bill as the fee.`
      : 'Leave 0.00 to just take the room off the bill.');
    if (shared) {
      say(`Room ${room.roomNo} of group ${shared.groupName}: the group's bill goes down by ${money(plan.worth - fee)}, to ${money(shared.net - plan.worth + fee)}. Refund: ${money(refund)}.`);
    }
  };

  $('#cancelTotalAmount').text(money(plan.worth));
  $('#cancelPaidAmount').text(money(room.paid));
  $('#cancelBalance').text(money(Math.max(0, plan.worth - room.paid)));
  $('#manualRefund').data('total-amount', plan.worth);
  $('#manualCancellationFee').data('total-amount', plan.worth).val('0.00');

  if (!shared) {
    // a room with a bill of its own: the refund and the fee still add up to what it paid
    const paid = Math.max(0, room.paid);
    $('#manualCancellationFee').attr('max', paid > 0 ? paid : plan.worth).data('paid-amount', paid).data('max-refund', paid);
    show(paid, plan.refund, 0);
    return;
  }

  $('#manualRefund').data('one-bill', true);
  $('#manualCancellationFee').attr('max', plan.worth);
  const start = figure(0);
  show(start.max, start.refund, 0);
  // The boxes keep what staff typed: a fee above the room's price, a refund above its limit or below what must be
  // refunded gets a red line and Confirm stays off (checkCancelAmounts) - they used to be changed without a word.
  $('#manualCancellationFee').off('input change').on('input change', function () {
    const fee = Math.min(plan.worth, Math.max(0, parseFloat($(this).val()) || 0));
    const next = figure(fee);
    show(next.max, next.refund, fee);
  });
  $('#manualRefund').off('input change');   // (the single-booking handler would turn the refund into a fee)
}
window.applyGroupCancelRules = applyGroupCancelRules;

async function openCancelBookingFromRoomMenu(bookingId) {
  const modalEl = document.getElementById('modal-cancel-booking');
  if (!modalEl) {
    if (typeof Swal !== 'undefined') {
      Swal.fire('Error', 'Cancel booking form is not available on this page.', 'error');
    }
    return;
  }

  resetSharedCancelModal(modalEl);

  if (typeof window.cleanupAfterNestedModalClose === 'function') {
    window.cleanupAfterNestedModalClose();
  } else if (typeof window.cleanupModalOverlays === 'function') {
    window.cleanupModalOverlays();
  }

  $('#cancelBookingId').val(bookingId);
  $('#cancelReason').val('');
  $('#manualRefund').val('');
  $('#manualCancellationFee').val('');
  $('#manualRefund').prop('readonly', false);
  $('#noPaymentNote').hide();
  $('#confirmCancelBtn').prop('disabled', false);

  const onCancelShown = () => {
    fixNestedModalStack(modalEl, 1070);
    setTimeout(() => fixNestedModalStack(modalEl, 1070), 50);
    setTimeout(() => fixNestedModalStack(modalEl, 1070), 150);
  };

  modalEl.removeEventListener('shown.bs.modal', modalEl._cancelStackHandler);
  modalEl._cancelStackHandler = onCancelShown;
  modalEl.addEventListener('shown.bs.modal', onCancelShown);

  modalEl.removeEventListener('hidden.bs.modal', modalEl._cancelHiddenHandler);
  modalEl._cancelHiddenHandler = () => {
    resetSharedCancelModal(modalEl);
    if (typeof window.cleanupAfterNestedModalClose === 'function') {
      window.cleanupAfterNestedModalClose();
    }
  };
  modalEl.addEventListener('hidden.bs.modal', modalEl._cancelHiddenHandler);

  try {
    const billingResponse = await fetch(`/booking/get-billing/${bookingId}?_=${Date.now()}`);
    const data = await billingResponse.json();
    const paymentsResponse = await fetch(`/payments/get-payments/${bookingId}?_=${Date.now()}`);
    const paymentsData = await paymentsResponse.json();
    const paymentsArray = (paymentsData && paymentsData.data) ? paymentsData.data : (Array.isArray(paymentsData) ? paymentsData : []);

    const totalPaymentsMade = paymentsArray.reduce((sum, payment) => {
      if (payment.PAYMENT_TYPE === 'reservation_fee' || payment.PAYMENT_TYPE === 'discount' || payment.PAYMENT_TYPE === 'security_deposit') {
        return sum;
      }
      return sum + parseFloat(payment.AMOUNT_PAID || 0);
    }, 0);

    const effectiveSubTotal = Number.isFinite(parseFloat(data.effectiveSubTotal))
      ? parseFloat(data.effectiveSubTotal)
      : parseFloat(data.subTotal || 0);
    const reservationFee = parseFloat(data.reservationFee || 0);
    const discountAmount = parseFloat(data.discountAmount || 0);
    const totalAmount = effectiveSubTotal - reservationFee - discountAmount;
    const maxRefund = totalPaymentsMade;
    const balance = Math.max(0, totalAmount - maxRefund);
    const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    $('#cancelTotalAmount').text(money(totalAmount));
    $('#cancelPaidAmount').text(money(maxRefund));
    $('#cancelBalance').text(money(balance));
    $('#cancelMaxRefund').text(money(maxRefund));
    $('#manualRefund').attr('max', maxRefund);
    const maxCancellationFee = maxRefund === 0 ? totalAmount : maxRefund;
    $('#manualCancellationFee').attr('max', maxCancellationFee);
    $('#manualRefund').data('max-refund', maxRefund);
    $('#manualRefund').data('paid-amount', maxRefund);
    $('#manualRefund').data('total-amount', totalAmount);
    $('#manualCancellationFee').data('paid-amount', maxRefund);
    $('#manualCancellationFee').data('total-amount', totalAmount);
    $('#manualCancellationFee').data('max-refund', maxRefund);

    if (maxRefund === 0) {
      $('#manualRefund').val('0.00');
      $('#manualRefund').prop('readonly', true);
      $('#manualCancellationFee').val(totalAmount.toFixed(2));
      $('#refundHelpText').text('No payment made - refund is locked at ₱0.00.');
      $('#feeHelpText').text('Set the cancellation penalty (can be less than total amount).');
      $('#noPaymentNote').show();
    } else {
      $('#manualRefund').prop('readonly', false);
      $('#refundHelpText').text('Enter the amount to refund.');
      $('#feeHelpText').text('Enter the cancellation penalty.');
      $('#noPaymentNote').hide();
    }

    $('#cancelBookingDetails').show();

    let isUpdating = false;
    $('#manualRefund').off('input change').on('input change', function() {
      if (isUpdating) return;
      isUpdating = true;
      let refundAmount = parseFloat($(this).val()) || 0;
      const maxRefundable = parseFloat($(this).attr('max')) || 0;
      const paidAmount = parseFloat($(this).data('paid-amount')) || 0;
      if (refundAmount > maxRefundable) {
        refundAmount = maxRefundable;
        $(this).val(refundAmount.toFixed(2));
      }
      $('#manualCancellationFee').val(Math.max(0, paidAmount - refundAmount).toFixed(2));
      isUpdating = false;
    });

    $('#manualCancellationFee').off('input change').on('input change', function() {
      if (isUpdating) return;
      isUpdating = true;
      let cancellationFee = parseFloat($(this).val()) || 0;
      const maxFee = parseFloat($(this).attr('max')) || 0;
      const paidAmount = parseFloat($(this).data('paid-amount')) || 0;
      const maxRefundVal = parseFloat($(this).data('max-refund')) || 0;
      if (cancellationFee > maxFee) {
        cancellationFee = maxFee;
        $(this).val(cancellationFee.toFixed(2));
      }
      if (maxRefundVal === 0) {
        $('#manualRefund').val('0.00');
      } else {
        let refundAmount = Math.max(0, paidAmount - cancellationFee);
        if (refundAmount > maxRefundVal) {
          refundAmount = maxRefundVal;
          cancellationFee = paidAmount - refundAmount;
          $(this).val(cancellationFee.toFixed(2));
        }
        $('#manualRefund').val(refundAmount.toFixed(2));
      }
      isUpdating = false;
    });
    await applyGroupCancelRules(bookingId);
  } catch (err) {
    console.error('Failed to fetch cancel billing data:', err);
    $('#cancelBookingDetails').hide();
  }

  if (window.bootstrap && bootstrap.Modal) {
    document.body.appendChild(modalEl);
    const cancelModal = new bootstrap.Modal(modalEl, {
      backdrop: true,
      keyboard: false,
      focus: true
    });
    cancelModal.show();
  } else if (typeof $ !== 'undefined') {
    $('#modal-cancel-booking').modal('show');
  }
}

window.openCancelBookingFromRoomMenu = openCancelBookingFromRoomMenu;

async function setBookingMaintenanceFromRoomMenu(bookingId) {
  const roomNo = document.getElementById(`room-number-${bookingId}`)?.textContent?.trim() || '-';
  const checkIn = stayDisplayDateText(`checkin-display-${bookingId}`);
  const checkOut = stayDisplayDateText(`checkout-display-${bookingId}`);
  const parentModalEl = document.getElementById(`dynamicRoomModal_${bookingId}`);

  const showPopup = window.showMaintenanceSchedulePopup;
  if (!showPopup) {
    const reason = prompt(`Room ${roomNo}\nSchedule: ${checkIn} - ${checkOut}\n\nEnter maintenance reason:`);
    if (reason === null) return;
    await submitBookingMaintenance(bookingId, reason);
    return;
  }

  const reason = await showPopup({ roomNo, checkIn, checkOut, parentModalEl });
  if (reason === null) return;

  await submitBookingMaintenance(bookingId, reason);
}

function closeRoomReservationModal(bookingId) {
  const roomModal = document.getElementById(`dynamicRoomModal_${bookingId}`);
  if (roomModal && window.bootstrap?.Modal) {
    const roomInst = bootstrap.Modal.getInstance(roomModal);
    if (roomInst) {
      roomInst.hide();
    }
  }

  setTimeout(() => {
    if (typeof window.cleanupAfterNestedModalClose === 'function') {
      window.cleanupAfterNestedModalClose();
    } else if (typeof window.cleanupModalOverlays === 'function') {
      window.cleanupModalOverlays();
    }
  }, 300);
}

function updateCalendarEventForMaintenance(bookingId, reason, originalGuestName) {
  const cal = window.calendar;
  if (!cal) return;

  const calEvent = cal.getEventById(String(bookingId));
  if (!calEvent) return;

  calEvent.setProp('title', 'Maintenance');
  calEvent.setProp('backgroundColor', '#000000');
  calEvent.setExtendedProp('bookingStatus', 'maintenance');
  if (reason) {
    calEvent.setExtendedProp('maintenanceReason', reason);
  }
  if (originalGuestName) {
    calEvent.setExtendedProp('maintenanceGuestName', originalGuestName);
  }
}

async function submitBookingMaintenance(bookingId, reason) {
  const guestName = document.getElementById(`guest-name-${bookingId}`)?.textContent?.trim() || '';

  try {
    const data = await new Promise((resolve, reject) => {
      $.post('/booking/set-maintenance', { bookingId, reason, guestName })
        .done(resolve)
        .fail((xhr) => {
          const message = xhr?.responseJSON?.message || 'Failed to set Maintenance.';
          reject(new Error(message));
        });
    });

    if (!data.success) {
      if (typeof Swal !== 'undefined') {
        Swal.fire('Error', data.message || 'Failed to set Maintenance.', 'error');
      }
      return;
    }

    const guestEl = document.getElementById(`guest-name-${bookingId}`);
    if (guestEl) guestEl.textContent = 'Maintenance';

    const statusEl = document.getElementById(`booking-status-summary-${bookingId}`);
    if (statusEl) statusEl.textContent = 'maintenance';

    closeRoomReservationModal(bookingId);

    updateCalendarEventForMaintenance(bookingId, reason, guestName);

    if (typeof refreshCalendarBookings === 'function') {
      refreshCalendarBookings();
    } else if (typeof loadCalendarData === 'function') {
      loadCalendarData();
    }

    if (typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'success',
        title: 'Maintenance',
        text: data.message || 'Booking set to Maintenance.',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 2500,
        timerProgressBar: true
      });
    }
  } catch (error) {
    console.error('Failed to set maintenance:', error);
    if (typeof Swal !== 'undefined') {
      Swal.fire('Error', error.message || 'Something went wrong while setting Maintenance.', 'error');
    }
  }
}

window.setBookingMaintenanceFromRoomMenu = setBookingMaintenanceFromRoomMenu;

async function reopenMaintenanceFromRoomMenu(bookingId) {
  if (typeof Swal !== 'undefined') {
    const confirmResult = await Swal.fire({
      title: 'Reopen Booking?',
      text: 'This will automatically restore the original guest name, booking status, and room data from before maintenance.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Yes, reopen',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#000000'
    });
    if (!confirmResult.isConfirmed) return;
  }

  try {
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        title: 'Reopening...',
        text: 'Please wait while we restore the booking data.',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
    }

    const response = await fetch('/booking/reopen-maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId })
    });
    const data = await response.json();

    if (!data.success) {
      if (typeof Swal !== 'undefined') {
        Swal.fire('Error', data.message || 'Failed to reopen booking.', 'error');
      }
      return;
    }

    closeRoomReservationModal(bookingId);

    if (typeof refreshCalendarBookings === 'function') {
      refreshCalendarBookings();
    } else if (typeof loadCalendarData === 'function') {
      loadCalendarData();
    }

    if (typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'success',
        title: 'Booking Reopened',
        text: data.guestName
          ? `${data.message || 'Previous booking data has been restored.'} (${data.guestName})`
          : (data.message || 'Previous booking data has been restored.'),
        confirmButtonColor: '#000000'
      });
    }
  } catch (error) {
    console.error('Failed to reopen maintenance booking:', error);
    if (typeof Swal !== 'undefined') {
      Swal.fire('Error', 'An unexpected error occurred while reopening the booking.', 'error');
    }
  }
}

window.reopenMaintenanceFromRoomMenu = reopenMaintenanceFromRoomMenu;

// Cancelled-reservation actions from the read-only room modal. These hand off to
// the calendar module's prompt flows (status pick + confirmation + API call),
// recovering the FullCalendar event so its bar updates in place.
// Close the details window FIRST and open the prompt only once it is fully gone. Opening the prompt while the window was still fading
// out (and its cleanup still pending) made the first click look like it only closed the window and did nothing.
function closeRoomModalThen(bookingId, next) {
  const el = document.getElementById(`dynamicRoomModal_${bookingId}`);
  let done = false;
  const go = () => { if (done) return; done = true; setTimeout(next, 120); };
  if (el && el.classList.contains('show') && window.bootstrap?.Modal) {
    el.addEventListener('hidden.bs.modal', go, { once: true });
    setTimeout(go, 900);   // safety: never leave the click without an answer
  }
  closeRoomReservationModal(bookingId);
  if (!el || !el.classList.contains('show')) go();
}

function getCalendarEventForBooking(bookingId) {
  try {
    if (window.calendar && typeof window.calendar.getEventById === 'function') {
      return window.calendar.getEventById(String(bookingId)) || null;
    }
  } catch (_) {}
  return null;
}

function reopenCancelledFromRoomMenu(bookingId) {
  const ev = getCalendarEventForBooking(bookingId);
  if (typeof window.promptReopenCancelledReservation === 'function' && ev) {
    window.promptReopenCancelledReservation(bookingId, ev, () => closeRoomReservationModal(bookingId));
    return;
  }
  if (typeof Swal !== 'undefined') {
    Swal.fire({ icon: 'info', title: 'Open from Calendar', text: 'Please reopen this cancelled reservation from the Calendar view.', confirmButtonColor: '#000000' });
  }
}

function removeCancelledFromRoomMenu(bookingId) {
  const ev = getCalendarEventForBooking(bookingId);
  if (typeof window.promptRemoveCancelledReservation === 'function' && ev) {
    window.promptRemoveCancelledReservation(bookingId, ev, () => closeRoomReservationModal(bookingId));
    return;
  }
  if (typeof Swal !== 'undefined') {
    Swal.fire({ icon: 'info', title: 'Open from Calendar', text: 'Please remove this cancelled reservation from the Calendar view.', confirmButtonColor: '#000000' });
  }
}

window.reopenCancelledFromRoomMenu = reopenCancelledFromRoomMenu;
window.removeCancelledFromRoomMenu = removeCancelledFromRoomMenu;

function updateStaySummaryFromBooking(bookingId, data) {
  if (!data) return;

  const sourceEl = document.getElementById(`booking-source-${bookingId}`);
  if (sourceEl) sourceEl.textContent = formatBookingChannelLabel(data.BOOKING_CHANNEL);

  const channelBookingId = String(data.CHANNEL_BOOKING_ID || data.channelBookingId || '').trim();
  const channelIdRow = document.getElementById(`channel-booking-id-row-${bookingId}`);
  const channelIdEl = document.getElementById(`channel-booking-id-${bookingId}`);
  if (channelIdRow && channelIdEl) {
    channelIdRow.style.display = '';
    channelIdEl.textContent = channelBookingId || '-';
  }

  const agencyRow = document.getElementById(`agency-name-row-${bookingId}`);
  const agencyNameEl = document.getElementById(`agency-name-${bookingId}`);
  if (agencyRow && agencyNameEl) {
    if (String(data.BOOKING_CHANNEL || '').toLowerCase() === 'agency') {
      agencyRow.style.display = '';
      agencyNameEl.textContent = data.AGENCY_NAME || '-';
    } else {
      agencyRow.style.display = 'none';
    }
  }

  setInfoText(
    `guest-name-${bookingId}`,
    String(data.BOOKING_STATUS || '').toLowerCase() === 'maintenance'
      ? (data.MAINTENANCE_GUEST_NAME || data.CustomerName || 'Maintenance')
      : data.CustomerName
  );
  setInfoText(`guest-contact-${bookingId}`, data.CONTACT_NO);
  setInfoText(`checkin-display-${bookingId}`, formatStayDateWithActual(data.CHECK_IN_DATE, data.ACTUAL_CHECK_IN_DT));
  setInfoText(`checkout-display-${bookingId}`, formatStayDateWithActual(data.CHECK_OUT_DATE, data.ACTUAL_CHECK_OUT_DT));

  // Show a badge next to the dates when the check-in / check-out is not the
  // regular time (Early / Late check-in, Late check-out).
  appendStayTimeBadge(`checkin-display-${bookingId}`, checkInTimeBadge(data.CHECK_IN_STATUS));
  appendStayTimeBadge(`checkout-display-${bookingId}`, checkOutTimeBadge(data.LATE_CHECKOUT));

  const hasPickup = !!(data.HAS_PICKUP === 1 || data.HAS_PICKUP === true || data.HAS_PICKUP === '1');
  const hasDropoff = !!(data.HAS_DROPOFF === 1 || data.HAS_DROPOFF === true || data.HAS_DROPOFF === '1');
  const breakfastQty = parseInt(data.BREAKFAST_QTY, 10) || 0;
  const lateCheckout = !!(data.LATE_CHECKOUT === 1 || data.LATE_CHECKOUT === true || data.LATE_CHECKOUT === '1');
  const reservationFee = parseFloat(data.RESERVATION_FEE) || 0;

  let pickupText = hasPickup ? 'Yes' : 'No';
  if (hasPickup && data.FLIGHT_NUMBER) {
    pickupText += ` · Flight ${data.FLIGHT_NUMBER}`;
  }
  if (hasPickup && data.PASSENGER_COUNT) {
    pickupText += ` · ${data.PASSENGER_COUNT} pax`;
  }
  if (hasPickup && data.PICKUP_DATE) {
    pickupText += ` · ${formatStayDateOnly(data.PICKUP_DATE)}`;
  }

  let dropoffText = hasDropoff ? 'Yes' : 'No';
  if (hasDropoff && data.DROPOFF_FLIGHT_NUMBER) {
    dropoffText += ` · Flight ${data.DROPOFF_FLIGHT_NUMBER}`;
  }

  setInfoText(`pickup-summary-${bookingId}`, pickupText);
  setInfoText(`dropoff-summary-${bookingId}`, dropoffText);
  setInfoText(
    `breakfast-summary-${bookingId}`,
    breakfastQty > 0 ? `${breakfastQty} BF` : 'None'
  );
  setInfoText(`late-checkout-summary-${bookingId}`, lateCheckout ? 'Yes' : 'No');
  setInfoText(
    `payment-method-summary-${bookingId}`,
    data.LATEST_PAYMENT_METHOD ? formatPaymentMethodLabel(data.LATEST_PAYMENT_METHOD) : 'None'
  );
  setInfoText(
    `reservation-fee-summary-${bookingId}`,
    reservationFee > 0
      ? `₱${reservationFee.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
      : 'None'
  );
  setInfoText(`encoded-by-summary-${bookingId}`, data.ENCODED_BY_NAME || 'System');
  setInfoText(`encoded-date-summary-${bookingId}`, formatStayDateTime(data.ENCODED_DT));
  setInfoText(`booking-status-summary-${bookingId}`, data.BOOKING_STATUS || '-');
}

async function openRoomMenuModal(bookingId, event) {
  // Always use the original modal structure, but get data from different sources
  // Remarks button color is applied asynchronously inside createDynamicRoomModal
  // once the modal is shown, so it isn't fetched twice here.
  if (event && event.extendedProps) {
    // Calendar context - extract data from event
    await createDynamicRoomModalFromEvent(bookingId, event);
  } else {
    const roomCard = document.querySelector(`[data-booking-id="${bookingId}"]`);
    if (roomCard) {
      // Dashboard room-card context
      await createDynamicRoomModal(bookingId, event, { isFromCalendar: false });
    } else {
      // Booking table / pages without a room card — load via API
      await createDynamicRoomModalFromBookingApi(bookingId);
    }
  }
}

// Open Room Reservation Details using /booking/booking_details (Booking list pages)
async function createDynamicRoomModalFromBookingApi(bookingId) {
  try {
    const response = await fetch(`/booking/booking_details/${bookingId}`);
    if (!response.ok) {
      throw new Error(`Failed to load booking ${bookingId}`);
    }
    const data = await response.json();
    if (!data || data.error) {
      throw new Error(data?.error || 'Booking not found');
    }

    const checkInDate = data.CHECK_IN_DATE;
    const checkOutDate = data.CHECK_OUT_DATE;
    const checkIn = new Date(checkInDate);
    const checkOut = new Date(checkOutDate);
    const daysDiff = countStayNights(checkIn, checkOut);

    if (!addedServicesMap[bookingId]) {
      addedServicesMap[bookingId] = [];
    }

    const fakeEvent = {
      extendedProps: {
        bookingChannel: data.BOOKING_CHANNEL || 'walk-in',
        agencyPayer: data.AGENCY_PAYER || 'agency',
        bookingStatus: data.BOOKING_STATUS || '',
        checkOutDate: data.CHECK_OUT_DATE
      }
    };

    await createDynamicRoomModal(bookingId, fakeEvent, {
      roomNumber: data.ROOM_NUMBER || 'N/A',
      roomId: data.ROOM_ID || 'N/A',
      guestName: data.CustomerName || 'Unknown Guest',
      checkInDate,
      checkOutDate,
      daysDiff,
      isFromCalendar: true
    });
  } catch (error) {
    console.error('Error opening room reservation details:', error);
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: 'Could not open room reservation details. Please try again.',
        confirmButtonText: 'OK'
      });
    } else {
      alert('Could not open room reservation details.');
    }
  }
}

window.createDynamicRoomModalFromBookingApi = createDynamicRoomModalFromBookingApi;

// Function to create a dynamic room modal from calendar event data using original modal structure
async function createDynamicRoomModalFromEvent(bookingId, event) {
  
  
  // Extract data from the calendar event
  const roomNumber = event.getResources()[0]?.title || 'N/A';
  const roomId = event.getResources()[0]?.id || 'N/A';
  const savedGuestName = String(event.extendedProps?.maintenanceGuestName || '').trim();
  const eventTitle = String(event.title || '').trim();
  const displayGuestName = (eventTitle === 'Maintenance' || eventTitle === 'AG - Maintenance') && savedGuestName
    ? savedGuestName
    : (event.title || 'Unknown Guest');
  
  // Extract dates from event
  const checkInDate = event.start;
  const checkOutDate = event.end;
  
  // Calculate days from check-in and check-out dates
  const checkIn = new Date(checkInDate);
  const checkOut = new Date(checkOutDate);
  const daysDiff = countStayNights(checkIn, checkOut);
  
  // Initialize services map for this booking
  if (!addedServicesMap[bookingId]) {
    addedServicesMap[bookingId] = [];
  }
  
  // Instead of creating duplicate HTML, call the original modal function
  // but pass the calendar event data as parameters
  await createDynamicRoomModal(bookingId, event, {
    roomNumber,
    roomId,
    guestName: displayGuestName,
    checkInDate,
    checkOutDate,
    daysDiff,
    isFromCalendar: true,
    // Checkout opened from the calendar offers the emergency / designated-date choice.
    emergencyCheckoutChoice: true
  });
}

// Function to check if remarks exist for a booking
async function checkRemarksExist(bookingId) {
    try {
        const response = await fetch(`/booking/remarks/booking/${bookingId}`);
        const result = await response.json();
        return result.success && result.remarks && result.remarks.length > 0;
    } catch (error) {
        console.error('Error checking remarks:', error);
        return false;
    }
}

// The booking's remarks, listed under "Messages & reports" in the booking window (newest first).
function showRemarksInDetails(bookingId, remarks) {
    const box = document.getElementById(`bd-remarks-list-${bookingId}`);
    if (!box) return;
    box.textContent = '';
    const add = (parent, className, text) => {
        const el = document.createElement('span');
        el.className = className;
        el.textContent = text;   // typed text is shown as text, never as HTML
        parent.appendChild(el);
    };
    remarks.forEach((remark) => {
        const line = document.createElement('div');
        line.className = 'bd-remark';
        if (remark.CATEGORY) add(line, 'bd-remark-cat', remark.CATEGORY);
        add(line, 'bd-remark-text', remark.REMARK_TEXT || '');
        const who = remark.EDITDED_BY_NAME || remark.ENCODED_BY_NAME || '';
        const when = new Date(remark.EDITDED_DT || remark.ENCODED_DT);
        const date = isNaN(when) ? '' : when.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        add(line, 'bd-remark-meta', [who, date].filter(Boolean).join(' · '));
        box.appendChild(line);
    });
    box.style.display = remarks.length ? 'block' : 'none';
}

// Function to update remarks button color dynamically
async function updateRemarksButtonColor(bookingId) {
    let remarks = null;
    try {
        const response = await fetch(`/booking/remarks/booking/${bookingId}?_=${Date.now()}`);
        const result = await response.json();
        if (result.success) remarks = result.remarks || [];
    } catch (error) {
        console.error('Error loading remarks:', error);
    }
    if (remarks) showRemarksInDetails(bookingId, remarks);
    const hasRemarks = !!(remarks && remarks.length);
    const newClass = hasRemarks ? 'btn-danger' : 'btn-info';

    refreshBookingTableActionButtons(bookingId, hasRemarks);
    
    // Update button in room menu modal if it exists
    const modalButton = document.querySelector(`#dynamicRoomModal_${bookingId} .btn-sm[onclick*="openRemarksModal"]`);
    if (modalButton) {
        modalButton.className = modalButton.className.replace(/btn-(danger|info)/, newClass);
    }
    
    // Also update the button in the room card if it exists
    const roomCard = document.querySelector(`[data-booking-id="${bookingId}"]`);
    if (roomCard) {
        const remarksButton = roomCard.querySelector('.btn-sm[onclick*="openRemarksModal"]');
        if (remarksButton) {
            remarksButton.className = remarksButton.className.replace(/btn-(danger|info)/, newClass);
        }
    }
}

function refreshBookingTableActionButtons(bookingId, hasRemarks) {
    if (typeof $ === 'undefined' || !$.fn.DataTable) return;

    const tableIds = ['#booking_tbl', '#agency_booking_tbl'];
    tableIds.forEach((selector) => {
        if (!$.fn.DataTable.isDataTable(selector)) return;

        const table = $(selector).DataTable();
        let updated = false;

        table.rows().every(function updateRow() {
            const rowData = this.data();
            if (String(rowData.BookingID) !== String(bookingId)) return;

            if (hasRemarks) {
                rowData.RemarksCount = Math.max(parseInt(rowData.RemarksCount, 10) || 0, 1);
                if (!rowData.BookingRemarks || !String(rowData.BookingRemarks).trim()) {
                    rowData.BookingRemarks = ' ';
                }
            }
            this.data(rowData);
            updated = true;
        });

        if (updated) {
            table.draw(false);
        }
    });
}

// Nights of a stay = the days between the two DATES (at least 1). The clock time never adds a night: a late
// check-out is saved as 11 PM and must not turn 2 nights into 3.
function countStayNights(checkIn, checkOut) {
  const from = new Date(checkIn);
  const to = new Date(checkOut);
  from.setHours(0, 0, 0, 0);
  to.setHours(0, 0, 0, 0);
  return Math.max(1, Math.round((to - from) / (1000 * 60 * 60 * 24)) || 1);
}

async function createDynamicRoomModal(bookingId, event, options) {
  let roomNumber, roomId, guestName, checkInDate, checkOutDate, daysDiff, roomType, customerType, customerLevel, totalCost, lateCheckout, bookingChannel, agencyPayer;
  let shouldDisableCheckout = false;
  let isCheckedOut = false;
  let bookingStatus = '';
  
  // Check if data is coming from calendar event
  if (options && options.isFromCalendar) {
    // Use calendar event data
    roomNumber = options.roomNumber;
    roomId = options.roomId;
    guestName = options.guestName;
    checkInDate = options.checkInDate;
    checkOutDate = options.checkOutDate;
    daysDiff = options.daysDiff;
    roomType = 'Standard Room';
    customerType = 'Day/s';
    customerLevel = '';
    totalCost = '₱0.00';
    lateCheckout = '0';
    bookingChannel = event?.extendedProps?.bookingChannel || 'walk-in';
    agencyPayer = event?.extendedProps?.agencyPayer || 'agency';
    
    // Check if checkout date is today
    // event.end is set to checkout date at 6:00 PM, not the next day
    let actualCheckOutDate;
    
    // Try to get checkout date from event extendedProps first (more reliable)
    if (event && event.extendedProps && event.extendedProps.checkOutDate) {
      actualCheckOutDate = new Date(event.extendedProps.checkOutDate);
    } else {
      // Fallback: use event.end directly (it's already the checkout date at 6:00 PM)
      actualCheckOutDate = new Date(checkOutDate);
    }
    
    // Normalize dates to compare only the date part (ignore time)
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const checkoutDateOnly = new Date(actualCheckOutDate);
    checkoutDateOnly.setHours(0, 0, 0, 0);
    
    // Disable checkout button if checkout date is today (same as dashboard "Today Check Out" tab behavior)
    // Compare using local date strings (YYYY-MM-DD) to avoid timezone issues
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const checkoutStr = `${checkoutDateOnly.getFullYear()}-${String(checkoutDateOnly.getMonth() + 1).padStart(2, '0')}-${String(checkoutDateOnly.getDate()).padStart(2, '0')}`;
    const isCheckoutToday = checkoutStr === todayStr;
    
    // Also disable checkout button if booking status is pending or already checked-out
    bookingStatus = event?.extendedProps?.bookingStatus || '';
    const isPending = bookingStatus === 'pending';
    isCheckedOut = bookingStatus === 'check-Out';
    const isMaintenanceBooking = String(bookingStatus || '').toLowerCase() === 'maintenance';
    
    // Check-out now happens here in the calendar's booking details, so a booking due today can be checked out too
    // (it used to be disabled because the dashboard's Today Check Out tab handled it). isCheckoutToday is kept for reference.
    shouldDisableCheckout = isPending || isCheckedOut || isMaintenanceBooking;
  } else {
    // Find the room card to get booking data using the BookingID (dashboard context)
    const roomCard = document.querySelector(`[data-booking-id="${bookingId}"]`);
    if (!roomCard) {
      console.error("No room card found for booking ID:", bookingId);
      return;
    }

    // Extract data from the room card
    roomNumber = roomCard.getAttribute('data-room-number');
    roomId = roomCard.getAttribute('data-idno'); // This is the actual ROOM_ID
        const extractedBookingId = roomCard.getAttribute('data-booking-id');
    checkInDate = roomCard.getAttribute('data-checkin');
    checkOutDate = roomCard.getAttribute('data-checkout');
    lateCheckout = roomCard.getAttribute('data-late-checkout');
    customerType = roomCard.getAttribute('data-customer-type') || 'Day/s';
    customerLevel = roomCard.getAttribute('data-customer-level') || '';
    bookingChannel = roomCard.getAttribute('data-booking-channel') || 'walk-in';
    agencyPayer = roomCard.getAttribute('data-agency-payer') || 'agency';
    const isInCheckedInTab = !!roomCard.closest('#checked-in-content');
    const isInCheckoutTab = !!roomCard.closest('#checkout-content');
    shouldDisableCheckout = isInCheckedInTab || isInCheckoutTab;
    
    // Check booking status from room card attribute
    bookingStatus = roomCard.getAttribute('data-booking-status') || '';
    isCheckedOut = bookingStatus === 'check-Out';
    if (isCheckedOut) {
      shouldDisableCheckout = true;
    }

    // Get guest info from the card content - improved data extraction
    const cardBody = roomCard.querySelector('.card-body');
    const roomTypeElement = cardBody.querySelector('p');
    const guestNameElement = cardBody.querySelector('.d-flex.align-items-center.justify-content-between p');
    const totalCostElement = cardBody.querySelector('.d-flex.align-items-center.justify-content-between:last-child p');

    roomType = roomTypeElement ? roomTypeElement.textContent : 'Standard Room';
    guestName = guestNameElement ? guestNameElement.textContent : 'N/A';
    totalCost = totalCostElement ? totalCostElement.textContent : '₱0.00';

    // Calculate days from check-in and check-out dates
    const checkIn = new Date(checkInDate);
    const checkOut = new Date(checkOutDate);
    daysDiff = countStayNights(checkIn, checkOut);
  }

  // Initialize services map for this booking
  if (!addedServicesMap[bookingId]) {
    addedServicesMap[bookingId] = [];
  }

  // Remarks state is applied asynchronously after the modal is shown (see updateRemarksButtonColor
  // below) so opening the modal doesn't block on this network round-trip.
  const remarksButtonClass = 'btn-info';

  const checkoutButtonAttributes = shouldDisableCheckout ? 'disabled aria-disabled="true" tabindex="-1"' : '';
  const checkoutButtonStyle = shouldDisableCheckout
    ? 'transition: none; opacity: 0.6 !important; cursor: not-allowed; pointer-events: none;'
    : 'transition: none; opacity: 1 !important;';

  // Emergency / designated-date checkout choice (calendar only). Carried on the
  // Checkout button as data-* attributes and read back by triggerCheckout().
  let emergencyCheckoutAttrs = '';
  if (options && options.emergencyCheckoutChoice) {
    const rawScheduled =
      (event && event.extendedProps && event.extendedProps.checkOutDate) || checkOutDate;
    const scheduled = new Date(rawScheduled);
    let scheduledStr = '';
    let isOverdue = false;
    if (!isNaN(scheduled.getTime())) {
      scheduled.setHours(0, 0, 0, 0);
      const midnightToday = new Date();
      midnightToday.setHours(0, 0, 0, 0);
      scheduledStr = `${scheduled.getFullYear()}-${String(scheduled.getMonth() + 1).padStart(2, '0')}-${String(scheduled.getDate()).padStart(2, '0')}`;
      isOverdue = scheduled < midnightToday;
    }
    emergencyCheckoutAttrs = ` data-ec-choice="1" data-ec-scheduled="${scheduledStr}" data-ec-overdue="${isOverdue ? '1' : '0'}"`;
  }

  const statusLower = String(bookingStatus || '').toLowerCase();
  // Cancelled bookings open this modal purely as a read-only detail view: every
  // action is disabled except "Reopen Reservation" / "Remove" in the header.
  const isCancelledView = statusLower === 'cancelled';
  const canCancelBooking = statusLower === 'pending';
  const showCheckoutButton = statusLower === 'check-in' || statusLower === 'out-pending';   // (a Pending guest is checked out the same way)
  const bdCheckoutLabel = (() => {
    const out = new Date(checkOutDate);
    if (isNaN(out.getTime())) return 'Checkout';
    out.setHours(0, 0, 0, 0);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return out > now ? 'Early checkout' : 'Checkout';
  })();
  const isMaintenance = statusLower === 'maintenance';

  if (isCancelledView) {
    shouldDisableCheckout = true;
  }

  // Disable Transfer, Late Check-Out, and Extend buttons if checked out, under maintenance, or cancelled
  const actionButtonsDisabled = isCheckedOut || isMaintenance || isCancelledView || statusLower === 'out-pending';   // (a Pending guest can only be checked out)
  const actionButtonAttributes = actionButtonsDisabled ? 'disabled aria-disabled="true" tabindex="-1"' : '';
  const actionButtonStyle = actionButtonsDisabled
    ? 'transition: none; opacity: 0.6 !important; cursor: not-allowed; pointer-events: none;'
    : 'transition: none; opacity: 1 !important;';

  // Header badge text (display only)
  const bdStatusMap = { 'pending': ['reserved', 'Reserved'], 'check-in': ['checkedin', 'Checked in'], 'check-out': ['checkedout', 'Checked out'], 'out-pending': ['outpending', 'Pending'], 'cancelled': ['cancelled', 'Cancelled'], 'maintenance': ['maintenance', 'Maintenance'] };
  const bdStatus = bdStatusMap[statusLower] || ['reserved', 'Reserved'];

  // Create modal HTML
  const modalHTML = `
<div class="modal fade${isCancelledView ? ' room-modal-readonly' : ''}" id="dynamicRoomModal_${bookingId}" tabindex="-1" aria-labelledby="dynamicRoomModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="true">
    <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content" style="
    background-color: #ffffff;
    border: 4px solid transparent;
    border-image: linear-gradient(135deg, #ffffff 0%, #ffffff 100%);
    border-image-slice: 1;
">

            <!-- Modal Header -->
            <div class="modal-header room-modal-top-header bd-header" style="background: #ffffff; border-bottom: 1px solid #eeeeee;">
                <h6 class="modal-title mb-0 room-modal-title">
                    <span class="room-modal-title-label">Booking details</span>
                    <span class="bd-dot">&middot;</span>
                    <span class="room-modal-title-number">Room ${roomNumber}</span>
                    <span class="bd-status bd-status--${bdStatus[0]}">${bdStatus[1]}</span>
                    ${isCancelledView ? `<span class="room-modal-cancelled-badge">Cancelled &middot; View Only</span>` : ''}
                </h6>
                <button type="button" class="bd-close" data-bs-dismiss="modal">Close</button>
            </div>

            <!-- Modal Body -->
            <div class="modal-body p-3" style="background-color: #ffffff; color: #495057;">
                <!-- Action bar: group tag on the left, the booking's actions on the right -->
                <div class="bd-actionbar">
                    <span class="bd-grouptag" id="bd-grouptag-${bookingId}" style="display: none;"></span>
                    <div class="room-modal-header-actions bd-actions">
                        ${isCancelledView ? `
                        <button type="button" class="btn btn-sm btn-dark room-toolbar-btn" onclick="reopenCancelledFromRoomMenu('${bookingId}')" title="Reopen Reservation">
                            <i class="fas fa-undo"></i> Reopen Reservation
                        </button>
                        <button type="button" class="btn btn-sm btn-danger room-toolbar-btn" onclick="removeCancelledFromRoomMenu('${bookingId}')" title="Remove Reservation">
                            <i class="fas fa-trash"></i> Remove
                        </button>
                        ` : `
                        ${["pending", "check-in"].includes(String(bookingStatus || "").toLowerCase()) ? `<button type="button" class="btn btn-sm room-toolbar-btn" onclick="window.bdEditBooking('${bookingId}')" title="Edit the booking details">
                            <i class="fas fa-pen"></i> Edit
                        </button>` : ''}
                        <button type="button" class="btn btn-sm room-toolbar-btn" ${actionButtonAttributes} onclick="triggerTransferFromMenu('${roomId}')" style="${actionButtonStyle}" title="Move this booking to another room">
                            <i class="fas fa-exchange-alt"></i> Move room
                        </button>
                        <button type="button" class="btn btn-sm room-toolbar-btn" id="btnExtend" ${actionButtonAttributes} onclick="openExtendModal('${roomId}', '${checkOutDate}', '${bookingId}', '${roomNumber}')" style="${actionButtonStyle}" title="Extend the stay">
                            <i class="fas fa-calendar-plus"></i> Extend stay
                        </button>
                        <button type="button" class="btn btn-sm room-toolbar-btn" id="btnReduce" ${actionButtonAttributes} onclick="openReduceStayDialog('${bookingId}')" style="${actionButtonStyle}" title="Shorten the stay">
                            <i class="fas fa-calendar-minus"></i> Reduce stay
                        </button>
                        ${canCancelBooking ? `
                        <button type="button" class="btn btn-sm room-toolbar-btn room-cancel-btn" id="btnCancelBooking-${bookingId}" onclick="openCancelBookingFromRoomMenu('${bookingId}')" title="Cancel Booking">
                            <i class="fas fa-times-circle"></i> Cancel booking
                        </button>` : ''}
                        ${showCheckoutButton ? `
                        <button type="button" id="btnCheckout-${bookingId}" class="btn btn-danger btn-sm room-toolbar-btn" ${checkoutButtonAttributes}${emergencyCheckoutAttrs} onclick="triggerCheckout('${bookingId}')" style="${checkoutButtonStyle}">
                            <i class="fas fa-sign-out-alt"></i> ${bdCheckoutLabel}
                        </button>` : ''}
                        ${isMaintenance ? `
                        <button type="button" class="btn btn-dark btn-sm room-toolbar-btn" onclick="reopenMaintenanceFromRoomMenu('${bookingId}')" title="Reopen Booking">
                            <i class="fas fa-undo"></i> Reopen
                        </button>` : ''}
                        <button type="button" class="btn btn-sm room-toolbar-btn" onclick="window.showBilling('${bookingId}')" title="Billing / receipt">
                            <i class="fas fa-receipt"></i> Billing
                        </button>
                        <button type="button" class="btn btn-sm room-toolbar-btn bd-icon-btn" onclick="window.toggleBdPrintMenu('${bookingId}', event)" title="Print" aria-haspopup="true">
                            <i class="fas fa-print"></i>
                        </button>
                        `}
                    </div>
                </div>
                <!-- Hidden booking ID -->
                <input type="hidden" id="bookingID-${bookingId}" value="${bookingId}">
                <input type="hidden" id="late-co-args-${bookingId}" data-room-id="${roomId}" data-checkout="${checkOutDate}">
                
                <!-- Transfer History Section (will be populated dynamically) -->
                <div id="transfer-history-${bookingId}" style="display: none;">
                    <div id="timeline">
                        <div class="bd-tl-head">
                            <h6>Transfer History</h6>
                            <div class="bd-tl-nav" id="timeline-nav-${bookingId}" hidden>
                                <button type="button" class="bd-tl-btn" data-tl-step="-1" aria-label="Earlier rooms"><i class="fas fa-chevron-left"></i> Prev</button>
                                <span class="bd-tl-range"></span>
                                <button type="button" class="bd-tl-btn" data-tl-step="1" aria-label="Later rooms">Next <i class="fas fa-chevron-right"></i></button>
                            </div>
                        </div>
                        <!-- the rooms the guest moved through, up to 5 at a time (filled by loadTransferHistory) -->
                        <div class="bd-tl-track"><span class="bd-tl-line"></span><div class="bd-tl-list" id="timeline-list-${bookingId}"></div></div>
                    </div>
                </div>
                
                <!-- Room Reservation Details -->
                <div class="card shadow-sm mb-3" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                    <div class="card-body p-2" style="background-color: #ffffff;">
                        <div class="row align-items-stretch g-2">
                            <!-- Left Column - Guest Information -->
                            <div class="col-md-6 d-flex">
                                <div class="info-section bd-card flex-fill mb-0">
                                    <h6 class="bd-card-title"><span class="bd-icon"><i class="fas fa-user"></i></span>Guest Info</h6>
                                    <div class="bd-grid">
                                    <div class="info-item mb-1 bd-span-3">
                                        <label class="text-muted small mb-0">Guest Name</label>
                                        <div class="info-value info-value-guest-name" id="guest-name-${bookingId}">${guestName}</div>
                                    </div>
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">Source</label>
                                        <div class="info-value" id="booking-source-${bookingId}">${formatBookingChannelLabel(bookingChannel)}</div>
                                    </div>
                                    <div class="info-item mb-1" id="channel-booking-id-row-${bookingId}">
                                        <label class="text-muted small mb-0">Booking ID</label>
                                        <div class="info-value" id="channel-booking-id-${bookingId}">-</div>
                                    </div>
                                    <div class="info-item mb-1" id="agency-name-row-${bookingId}" style="display: ${bookingChannel === 'agency' ? '' : 'none'};">
                                        <label class="text-muted small mb-0">Agency</label>
                                        <div class="info-value" id="agency-name-${bookingId}">-</div>
                                    </div>
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">Contact No</label>
                                        <div class="info-value" id="guest-contact-${bookingId}">-</div>
                                    </div>
                                    <!-- Guest Type / Guest Level are no longer shown (the elements stay hidden because other code fills them) -->
                                    <div class="info-item mb-1" style="display:none;">
                                        <label class="text-muted small mb-0">Guest Type</label>
                                        <div class="info-value" id="guest-type-${bookingId}">${customerType || 'Day/s'}</div>
                                    </div>
                                    <div class="info-item mb-1" style="display:none;">
                                        <label class="text-muted small mb-0">Guest Level</label>
                                        <div class="info-value" id="guest-level-${bookingId}">${customerLevel || 'Standard'}</div>
                                    </div>
                                    <div class="info-item" id="agency-payer-row-${bookingId}" style="display: ${bookingChannel === 'agency' ? '' : 'none'};">
                                        <label class="text-muted small mb-0">Paid By</label>
                                        <div class="info-value" id="agency-payer-value-${bookingId}" style="color: ${agencyPayer === 'guest' ? '#f0ad4e' : '#5bc0de'}; font-weight: 600;">${formatAgencyPayerLabel(agencyPayer)}</div>
                                    </div>
                                    </div>
                                </div>
                            </div>
                            
                            <!-- Right Column - Room Information -->
                            <div class="col-md-6 d-flex">
                                <div class="info-section bd-card flex-fill mb-0">
                                    <h6 class="bd-card-title"><span class="bd-icon"><i class="fas fa-bed"></i></span>Room Info</h6>
                                    <div class="bd-grid">
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">Room No</label>
                                        <div class="info-value" id="room-number-${bookingId}">${roomNumber}</div>
                                    </div>
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">Room Type</label>
                                        <div class="info-value" id="room-type-${bookingId}">${roomType}</div>
                                    </div>
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">Room Rate</label>
                                        <div class="info-value" id="room-rate-${bookingId}">₱3,500.00</div>
                                    </div>
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">No. of Nights</label>
                                        <div class="info-value" id="total-days-${bookingId}">${daysDiff}</div>
                                    </div>
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">Check-In</label>
                                        <div class="info-value" id="checkin-display-${bookingId}">${formatStayDateOnly(checkInDate)}</div>
                                    </div>
                                    <div class="info-item mb-1">
                                        <label class="text-muted small mb-0">Check-Out</label>
                                        <div class="info-value" id="checkout-display-${bookingId}">${formatStayDateOnly(checkOutDate)}</div>
                                    </div>
                                    <!-- Room Cost: hidden, the Guest Bill shows the room (and any extension) with its paid status; the
                                         element stays because the payment badge code still writes to it -->
                                    <div class="info-item" style="display:none">
                                        <label class="text-muted small mb-0">Room Cost</label>
                                        <div class="info-value" id="total-room-cost-${bookingId}">
                                            ${totalCost} 
                                            <span class="badge bg-success ms-1 room-cost-status-badge">Paid</span>
                                        </div>
                                    </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Stay Summary (KGrand order) -->
                        <div class="info-section bd-card mb-0 stay-summary-section">
                            <h6 class="bd-card-title"><span class="bd-icon"><i class="fas fa-clipboard-list"></i></span>Stay Summary</h6>
                            <div class="bd-grid bd-grid-6">
                                <div class="info-item"><label class="text-muted small mb-0">Pick-up</label><div class="info-value" id="pickup-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Late Check-Out</label><div class="info-value" id="late-checkout-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Reserved By</label><div class="info-value" id="encoded-by-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Drop-off</label><div class="info-value" id="dropoff-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Payment Method</label><div class="info-value" id="payment-method-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Reserved Time</label><div class="info-value" id="encoded-date-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Breakfast</label><div class="info-value" id="breakfast-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Reservation Fee</label><div class="info-value" id="reservation-fee-summary-${bookingId}">-</div></div>
                                <div class="info-item"><label class="text-muted small mb-0">Status</label><div class="info-value" id="booking-status-summary-${bookingId}">-</div></div>
                            </div>
                            <div class="bd-messages">
                                <div class="bd-messages-main">
                                    <span class="bd-messages-label">Messages &amp; reports</span>
                                    <div class="bd-remarks-list" id="bd-remarks-list-${bookingId}" style="display:none;"></div>
                                </div>
                                <div class="bd-messages-btns">
                                    <button class="btn btn-sm room-toolbar-btn ${remarksButtonClass}" onclick="openRemarksModal('${bookingId}')" style="transition: none; opacity: 1 !important;">
                                        <i class="fas fa-sticky-note"></i> Remarks
                                    </button>
                                    <button type="button" class="btn btn-warning btn-sm room-toolbar-btn position-relative" id="crButton_${bookingId}" onclick="openComplaintRequestModal('${bookingId}')" style="overflow: visible; z-index: 1; transition: none; opacity: 1 !important;">
                                        <i class="fas fa-exclamation-circle"></i> Complaint/Request
                                        <span id="crCount_${bookingId}" class="badge rounded-pill bg-danger" style="display:none; position:absolute; top:-8px; right:-10px; transform:none; min-width:20px; height:20px; padding:2px 7px; font-size:11px; font-weight:bold; line-height:16px; z-index:3; box-shadow:0 0 0 2px rgba(255,255,255,0.8); pointer-events:none; text-align:center; align-items:center; justify-content:center;">0</span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        <!-- Special Notes Section -->
                        <div class="remarks-section mb-3" id="remarks-section-${bookingId}" style="display: none;">
                            <div class="section-header">
                                <i class="fas fa-sticky-note me-1"></i>Special Notes
                            </div>
                            <div class="section-body">
                                <div id="remarks-display-${bookingId}" class="remarks-box">
                                    <!-- Remarks will be displayed here -->
                                </div>
                            </div>
                        </div>
                        
                        <!-- Extra Services Section -->
                        <div class="extra-services-section bd-card">
                            <h6 class="bd-card-title">
                                <span class="bd-icon"><i class="fas fa-concierge-bell"></i></span>Extra Services
                                <span id="extra-services-total-${bookingId}" class="bd-chip">₱0.00</span>
                                <button type="button" id="group-remove-btn-${bookingId}" class="btn btn-sm btn-outline-danger float-end" style="display: none; font-size: 0.75rem; padding: 1px 8px;" title="Take services off the rooms' bills, a room or a service at a time" onclick="openGroupRemoveDialog('${bookingId}')"><i class="fa fa-trash-alt me-1"></i>Remove services</button>
                            </h6>
                            <div class="d-flex align-items-center mb-2 flex-wrap">
                                <select id="extra-service-select-${bookingId}" class="form-select form-select-sm me-2" style="max-width: 180px;">
                                    <option value="">Select a service</option>
                                </select>
                                <input type="text" id="custom-service-name-${bookingId}" class="form-control form-select-sm me-2" placeholder="Custom Service Name" style="width: 150px; display: none;">
                                <input type="number" id="service-quantity-${bookingId}" class="form-control form-select-sm me-2" min="1" value="1" style="width: 60px;">
                                <select id="extra-service-scope-${bookingId}" class="form-select form-select-sm me-2" style="max-width: 160px; display: none;" title="Where to add this service">
                                    <option value="this">This room</option>
                                    <option value="all">All rooms in group</option>
                                </select>
                                <input type="number" id="service-cost-${bookingId}" class="form-control form-select-sm me-2" min="0" step="1" placeholder="Cost" style="width: 150px; display: none;">
                                <div class="form-check me-2" style="display: none;">
                                    <input class="form-check-input" type="checkbox" id="custom-cost-checkbox-${bookingId}" onchange="window.toggleCustomCost('${bookingId}')">
                                    <label class="form-check-label" for="custom-cost-checkbox-${bookingId}">Manual Cost</label>
                                </div>
                                <div class="form-check me-2">
                                    <input class="form-check-input" type="checkbox" id="custom-service-checkbox-${bookingId}" onchange="window.toggleCustomService('${bookingId}')">
                                    <label class="form-check-label" for="custom-service-checkbox-${bookingId}">Custom Service</label>
                                </div>
                                <button type="button" class="btn btn-sm btn-success" ${actionButtonAttributes} onclick="window.addService('${bookingId}')" style="${actionButtonStyle}" data-checked-out="${isCheckedOut}">
                                    <i class="fas fa-plus me-1"></i>Add
                                </button>
                            </div>
                            <div id="added-services-list-${bookingId}">
                                <!-- Populated dynamically -->
                            </div>
                        </div>
                        
                        <!-- Guest Bill (same idea as KGrand's drawer): the bill and every transaction, so Billing need not be opened -->
                        <div class="guest-bill-section bd-card" id="guest-bill-${bookingId}">
                            <h6 class="bd-card-title">
                                <span class="bd-icon"><i class="fas fa-file-invoice"></i></span>Guest Bill
                                <span class="gb-actions float-end"><button type="button" class="btn btn-sm gb-btn gb-toggle" onclick="window.toggleGuestBill('${bookingId}')" title="Collapse / expand the bill"><i class="fas fa-chevron-up"></i></button>
                                    <button type="button" class="btn btn-sm gb-btn" onclick="(window.printBillingReceiptFor || window.showBilling)('${bookingId}')" title="Print the billing receipt"><i class="fas fa-print me-1"></i>Receipt</button>
                                    <button type="button" class="btn btn-sm gb-btn gb-btn-pay" ${actionButtonAttributes} onclick="window.bdPay('${bookingId}')" style="${actionButtonStyle}" title="Billing receipt, then Proceed to Payment"><i class="fas fa-plus me-1"></i>Payment</button>
                                </span>
                            </h6>
                            <div class="gb-lines" id="guest-bill-lines-${bookingId}"><div class="gb-line text-muted">Loading bill…</div></div>
                        </div>

                        <!-- Discount Section (boxed) -->
                        <div class="discount-section mb-3" id="discount-section-${bookingId}">
                            <div class="section-header">Discount</div>
                            <div class="section-body">
                                <div class="d-flex align-items-center gap-2 flex-wrap">
                                    <button type="button" class="btn btn-sm btn-outline-success discount-mode-btn" id="discountModePerNightBtn-${bookingId}" onclick="toggleDiscountInput('${bookingId}', 'pernight')">Per Night</button>
                                    <button type="button" class="btn btn-sm btn-outline-primary discount-mode-btn" id="discountModeManualBtn-${bookingId}" onclick="toggleDiscountInput('${bookingId}', 'manual')">Manual Price</button>
                                    <input type="number" min="0" step="0.01" id="discountAmountManual-${bookingId}" class="form-control form-control-sm" placeholder="Amount / night" data-mode="pernight" style="max-width: 140px; display: none;">
                                    <input type="text" id="discountRemarks-${bookingId}" class="form-control form-control-sm" placeholder="Remarks (optional)" style="max-width: 260px; display: none;">
                                    <button type="button" class="btn btn-sm btn-success" id="applyDiscountBtn-${bookingId}" style="display: none;" onclick="applyManualDiscount('${bookingId}')">Apply</button>
                                    <button type="button" class="btn btn-sm btn-outline-danger" id="removeDiscountBtn-${bookingId}" style="display: none;" onclick="removeManualDiscount('${bookingId}')">
                                        <i class="fas fa-times"></i> Remove discount
                                    </button>
                                </div>
                                <div id="discount-pernight-hint-${bookingId}" class="text-muted small mt-1" style="display:none;">Per-night discount &mdash; multiplied by the number of nights.</div>
                                <div class="discount-divider"></div>
                                <div id="discount-remarks-label-${bookingId}" class="discount-remarks-label" style="display:none;">Discount Remarks</div>
                                <div id="discount-remarks-display-${bookingId}" class="discount-remarks-box text-muted small mt-1" style="display:none;"></div>
                            </div>
                        </div>
                        
                        <!-- Summary Section -->
                        <div class="summary-section">
                            <div class="row" id="summary-totals-row-${bookingId}">
                                <div class="col-md-4 summary-totals-col-${bookingId}">
                                    <div class="summary-item">
                                        <label class="text-muted small mb-0">Grand Total</label>
                                        <div class="summary-value" id="grand-total-${bookingId}">${totalCost}</div>
                                    </div>
                                </div>
                                <div class="col-md-4 summary-totals-col-${bookingId}">
                                    <div class="summary-item">
                                        <label class="text-muted small mb-0">Paid</label>
                                        <div class="summary-value" id="Paid-${bookingId}">₱0.00</div>
                                    </div>
                                </div>
                                <div class="col-md-4 summary-totals-col-${bookingId}">
                                    <div class="summary-item">
                                        <label class="text-muted small mb-0">Balance</label>
                                        <div class="summary-value" id="Balance-${bookingId}">₱0.00</div>
                                    </div>
                                </div>
                                <div class="col-md-3 summary-totals-col-${bookingId}" id="security-deposit-col-${bookingId}" style="display: none;">
                                    <div class="summary-item">
                                        <label class="text-muted small mb-0">Security Deposit</label>
                                        <div class="summary-value" id="security-deposit-${bookingId}">₱0.00</div>
                                    </div>
                                </div>
                            </div>
                            
                            <!-- Reservation Fee Row (Conditional) -->
                            <div class="row" id="reservation-fee-row-${bookingId}" style="display: none;">
                                <div class="col-md-6">
                                    <div class="summary-item">
                                        <label class="text-muted small mb-0" style="color: #28a745;">Reservation Fee (Paid)</label>
                                        <div class="summary-value" id="reservation-fee-${bookingId}" style="color: #28a745;">₱0.00</div>
                                    </div>
                                </div>
                                <div class="col-md-6">
                                    <!-- Empty column for alignment -->
                                </div>
                            </div>
                            
                            <!-- Discount Row (Conditional) -->
                            <div class="row" id="discount-row-${bookingId}" style="display: none;">
                                <div class="col-12">
                                    <div class="discount-summary-line">
                                        <div class="discount-summary-amount">
                                            <label class="text-muted small mb-0" style="color: #28a745;">Discount</label>
                                            <div class="summary-value" id="discount-amount-${bookingId}" style="color: #dc3545;">₱0.00</div>
                                        </div>
                                        <div class="discount-summary-remarks">
                                            <label class="text-muted small mb-0">Discount Remarks</label>
                                            <div class="summary-value small" id="discount-row-remarks-${bookingId}" style="color: #495057; font-weight: 500; white-space: pre-wrap; word-break: break-word;">—</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            
                        </div>
                    </div>
                </div>
            </div>
            
        </div>
    </div>
</div>
`;
// Remove any existing dynamic modal (dispose first so backdrop is not orphaned)
const existingModal = document.getElementById(`dynamicRoomModal_${bookingId}`);
if (existingModal) {
    if (typeof window.disposeBootstrapModal === 'function') {
        window.disposeBootstrapModal(existingModal);
    } else {
        const existingInstance = bootstrap.Modal.getInstance(existingModal);
        if (existingInstance) existingInstance.dispose();
    }
    existingModal.remove();
}

const existingModalStyle = document.getElementById(`modal-light-theme-${bookingId}`);
if (existingModalStyle) {
    existingModalStyle.remove();
}

if (typeof window.cleanupModalOverlays === 'function') {
    window.cleanupModalOverlays();
}

// Ensure the modal HTML is properly formatted
if (!modalHTML || typeof modalHTML !== 'string') {
    console.error('Invalid modal HTML generated');
    return;
}

// Add modal to body
document.body.insertAdjacentHTML('beforeend', modalHTML);

// Debug: Log the modal creation


// Show the modal
const modal = document.getElementById(`dynamicRoomModal_${bookingId}`);
if (!modal) {
    console.error(`Modal element not found: dynamicRoomModal_${bookingId}`);
    return;
}

// Add specific light theme styles for this modal
const modalStyle = document.createElement('style');
modalStyle.id = `modal-light-theme-${bookingId}`;
modalStyle.textContent = `
    /* Light theme overrides for modal ${bookingId} */
    #dynamicRoomModal_${bookingId} .form-control:hover,
    #dynamicRoomModal_${bookingId} .form-select:hover {
        background-color: #ffffff !important;
        border-color: #80bdff !important;
        color: #495057 !important;
    }
    
    #dynamicRoomModal_${bookingId} .form-control:focus,
    #dynamicRoomModal_${bookingId} .form-select:focus {
        background-color: #ffffff !important;
        border-color: #80bdff !important;
        color: #495057 !important;
        box-shadow: 0 0 0 0.2rem rgba(0, 123, 255, 0.25) !important;
    }
    
    #dynamicRoomModal_${bookingId} .btn:hover:not([style*="opacity: 1"]) {
        opacity: 0.9 !important;
    }
    
    #dynamicRoomModal_${bookingId} .card-header .btn {
        transition: none !important;
        opacity: 1 !important;
        position: relative;
        z-index: 1;
    }
    
    #dynamicRoomModal_${bookingId} .card-header .btn:hover {
        opacity: 1 !important;
        filter: brightness(0.95);
        z-index: 2;
    }
    
    #dynamicRoomModal_${bookingId} .card-header .btn .badge {
        pointer-events: none !important;
        z-index: 3;
    }
    
    #dynamicRoomModal_${bookingId} .card:hover {
        box-shadow: 0 0.125rem 0.25rem rgba(0, 0, 0, 0.075) !important;
    }
    
    #dynamicRoomModal_${bookingId} .modal-dialog {
        max-width: 820px !important;
        width: 820px !important;
        margin: 1.75rem auto;
    }

    #dynamicRoomModal_${bookingId} .modal-content {
        width: 100%;
    }

    #dynamicRoomModal_${bookingId} .modal-body {
        padding: 10px 12px !important;
    }

    #dynamicRoomModal_${bookingId} .room-modal-top-header {
        display: flex !important;
        flex-direction: row !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 8px !important;
        padding: 10px 12px !important;
        min-height: 42px;
        width: 100%;
        box-sizing: border-box;
    }

    #dynamicRoomModal_${bookingId} .room-modal-title {
        display: inline-flex !important;
        align-items: center !important;
        gap: 4px;
        margin: 0 !important;
        padding: 0 !important;
        flex: 0 0 auto;
        white-space: nowrap;
        color: #495057;
        line-height: 1;
        height: 26px;
    }

    #dynamicRoomModal_${bookingId} .room-modal-title-label {
        font-size: 0.95rem;
        font-weight: 600;
    }

    #dynamicRoomModal_${bookingId} .room-modal-title-number {
        font-size: 1.05rem;
        font-weight: 700;
    }

    #dynamicRoomModal_${bookingId} .room-modal-header-actions {
        display: flex !important;
        flex: 1 1 auto !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 4px !important;
        min-width: 0;
        margin-left: auto;
    }

    #dynamicRoomModal_${bookingId} .room-modal-header-actions { gap: 8px !important; }
    #dynamicRoomModal_${bookingId} .room-modal-header-actions .room-toolbar-btn {
        height: 30px !important;
        min-height: 30px !important;
        padding: 0 16px !important;
        font-size: 12px !important;
    }

    #dynamicRoomModal_${bookingId} .room-details-card-header {
        display: flex !important;
        flex-direction: row !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 8px !important;
        padding: 8px 12px !important;
        min-height: 40px;
    }

    #dynamicRoomModal_${bookingId} .room-details-card-title {
        margin: 0 !important;
        padding: 0 !important;
        font-size: 0.95rem !important;
        font-weight: 600 !important;
        line-height: 26px !important;
        height: 26px;
        display: flex;
        align-items: center;
        flex: 0 0 auto;
        white-space: nowrap;
    }

    #dynamicRoomModal_${bookingId} .room-modal-card-actions {
        display: flex !important;
        flex-wrap: nowrap !important;
        align-items: center !important;
        justify-content: flex-end !important;
        gap: 4px !important;
        flex: 1 1 auto;
        min-width: 0;
    }

    #dynamicRoomModal_${bookingId} .room-toolbar-btn {
        display: inline-flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 4px !important;
        height: 26px !important;
        min-height: 26px !important;
        padding: 0 8px !important;
        margin: 0 !important;
        font-size: 11px !important;
        line-height: 1 !important;
        white-space: nowrap;
        border-width: 1px !important;
        border-radius: 4px !important;
        vertical-align: middle;
    }

    #dynamicRoomModal_${bookingId} .room-toolbar-btn i {
        font-size: 10px;
        line-height: 1;
        margin: 0 !important;
    }

    #dynamicRoomModal_${bookingId} .room-cancel-btn {
        min-width: auto !important;
        width: auto !important;
        padding: 0 8px !important;
        background-color: #000000 !important;
        border-color: #000000 !important;
        color: #dc3545 !important;
        font-weight: 700 !important;
        text-transform: uppercase;
    }

    #dynamicRoomModal_${bookingId} .room-cancel-btn:hover,
    #dynamicRoomModal_${bookingId} .room-cancel-btn:focus {
        background-color: #1a1a1a !important;
        border-color: #1a1a1a !important;
        color: #ff4d5e !important;
    }
    
    /* New layout styles */
    #dynamicRoomModal_${bookingId} .info-section {
        background: #ffffff;
        border-radius: 6px;
        padding: 8px 10px;
        border: 1px solid #e9ecef;
        box-shadow: 0 1px 3px rgba(0,0,0,0.05);
        height: 100%;
        display: flex;
        flex-direction: column;
    }
    
    #dynamicRoomModal_${bookingId} .info-section > h6,
    #dynamicRoomModal_${bookingId} .info-section-heading {
        font-weight: 600;
        margin-bottom: 6px !important;
        font-size: 0.85rem;
        min-height: 24px;
        display: flex;
        align-items: center;
        padding-bottom: 4px !important;
    }
    
    #dynamicRoomModal_${bookingId} .info-item {
        padding: 2px 0;
        margin-bottom: 0 !important;
        border-bottom: 1px solid #f1f3f4;
    }
    
    #dynamicRoomModal_${bookingId} .info-item:last-child {
        border-bottom: none;
    }
    
    #dynamicRoomModal_${bookingId} .info-item label {
        font-weight: 500;
        color: #6c757d;
        text-transform: uppercase;
        letter-spacing: 0.3px;
        font-size: 0.7rem;
    }
    
    #dynamicRoomModal_${bookingId} .info-value {
        font-weight: 600;
        color: #495057;
        font-size: 0.88rem;
        margin-top: 0;
        line-height: 1.25;
        word-break: break-word;
    }

    #dynamicRoomModal_${bookingId} .info-value-guest-name {
        font-size: 1.28rem;
        font-weight: 700;
        line-height: 1.3;
        color: #0d6efd;
    }

    #dynamicRoomModal_${bookingId} .stay-summary-section {
        background: #f8f9fa;
    }
    
   
    
    #dynamicRoomModal_${bookingId} .extra-services-section {
        background: #ffffff !important;
        border-radius: 6px;
        padding: 10px;
        border: 1px solid #e9ecef;
        box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    }
    
    #dynamicRoomModal_${bookingId} .extra-services-section h6 {
        font-weight: 600;
        margin-bottom: 10px;
        font-size: 0.9rem;
    }
  
    
    #dynamicRoomModal_${bookingId} .summary-item {
        padding: 4px 0;
        text-align: center;
    }
    
    #dynamicRoomModal_${bookingId} .summary-item label {
        font-weight: 500;
        color: #6c757d;
        text-transform: uppercase;
        letter-spacing: 0.3px;
        font-size: 0.7rem;
    }
    
    #dynamicRoomModal_${bookingId} .summary-value {
        font-weight: 700;
        color: #495057;
        font-size: 1rem;
        margin-top: 1px;
    }
    
    /* Reservation Fee, Discount, and Security Deposit Row Styling */
    #dynamicRoomModal_${bookingId} #reservation-fee-row-${bookingId},
    #dynamicRoomModal_${bookingId} #discount-row-${bookingId} {
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid #e9ecef;
    }
    
    #dynamicRoomModal_${bookingId} #reservation-fee-row-${bookingId} .summary-item label,
    #dynamicRoomModal_${bookingId} #discount-row-${bookingId} label {
        font-weight: 600;
        font-size: 0.8rem;
        display: block;
        margin-bottom: 2px;
    }
    
    #dynamicRoomModal_${bookingId} #reservation-fee-row-${bookingId} .summary-value,
    #dynamicRoomModal_${bookingId} #discount-row-${bookingId} .summary-value {
        font-weight: 700;
        font-size: 0.9rem;
    }

    /* Keep discount amount + remarks centered like Grand Total / Paid / Balance */
    #dynamicRoomModal_${bookingId} #discount-row-${bookingId} .discount-summary-line {
        display: flex;
        align-items: flex-start;
        justify-content: center;
        gap: 48px;
        text-align: center;
        width: 100%;
    }
    #dynamicRoomModal_${bookingId} #discount-row-${bookingId} .discount-summary-amount {
        flex: 0 1 auto;
        min-width: 120px;
        text-align: center;
    }
    #dynamicRoomModal_${bookingId} #discount-row-${bookingId} .discount-summary-remarks {
        flex: 0 1 auto;
        max-width: 55%;
        text-align: center;
    }
    
    #dynamicRoomModal_${bookingId} .form-control,
    #dynamicRoomModal_${bookingId} .form-select {
        border: 1px solid #ced4da;
        border-radius: 6px;
        transition: all 0.2s ease;
    }
    
    /* Custom Cost Input Styling */
    #dynamicRoomModal_${bookingId} #service-cost-${bookingId} {
        transition: all 0.3s ease;
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #service-cost-${bookingId}:focus {
        border-color: #28a745;
        box-shadow: 0 0 0 0.2rem rgba(40, 167, 69, 0.25);
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #service-cost-${bookingId}:hover {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #service-cost-${bookingId}::placeholder {
        color: #6c757d !important;
        opacity: 0.6;
    }
    
    /* Quantity Input Styling */
    #dynamicRoomModal_${bookingId} #service-quantity-${bookingId} {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #service-quantity-${bookingId}:focus {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #service-quantity-${bookingId}:hover {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #service-quantity-${bookingId}:disabled {
        color: #000000 !important;
        background-color: #e9ecef !important;
    }
    
    /* Custom Service Name Input Styling */
    #dynamicRoomModal_${bookingId} #custom-service-name-${bookingId} {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #custom-service-name-${bookingId}:focus {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #custom-service-name-${bookingId}:hover {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #custom-service-name-${bookingId}::placeholder {
        color: #6c757d !important;
        opacity: 0.6;
    }
    
    /* Service Selection Dropdown Styling */
    #dynamicRoomModal_${bookingId} #extra-service-select-${bookingId} {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #extra-service-select-${bookingId}:focus {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #extra-service-select-${bookingId}:hover {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} #extra-service-select-${bookingId} option {
        color: #000000 !important;
        background-color: #ffffff !important;
    }
    
    #dynamicRoomModal_${bookingId} .form-check-input:checked {
        background-color: #28a745;
        border-color: #28a745;
    }
    
    #dynamicRoomModal_${bookingId} .form-check-label {
        font-size: 0.8rem;
        color: #6c757d;
        font-weight: 500;
    }
    
    #dynamicRoomModal_${bookingId} .form-control:focus,
    #dynamicRoomModal_${bookingId} .form-select:focus {
        border-color: #80bdff;
        box-shadow: 0 0 0 0.2rem rgba(0, 123, 255, 0.25);
    }
    
    #dynamicRoomModal_${bookingId} .btn {
        border-radius: 6px;
        font-weight: 500;
        transition: all 0.2s ease;
    }
    
    #dynamicRoomModal_${bookingId} .badge {
        font-size: 0.75rem;
        padding: 4px 8px;
        border-radius: 12px;
    }
    #dynamicRoomModal_${bookingId} .info-value .badge,
    #dynamicRoomModal_${bookingId} .room-cost-status-badge {
        display: inline-flex !important;
        align-items: center;
        justify-content: center;
        height: auto !important;
        min-height: 0 !important;
        line-height: 1 !important;
        padding: 3px 8px !important;
        font-size: 10px !important;
        font-weight: 700;
        letter-spacing: 0.3px;
        vertical-align: middle;
        box-sizing: border-box;
        position: relative;
        top: 0;
    }
    /* Override theme file forcing white badges */
    #dynamicRoomModal_${bookingId} .badge.bg-success{ background-color: var(--bs-success) !important; color:#fff !important; }
    #dynamicRoomModal_${bookingId} .badge.bg-warning{ background-color: var(--bs-warning) !important; color:#212529 !important; }
    #dynamicRoomModal_${bookingId} .badge.bg-danger{ background-color: var(--bs-danger) !important; color:#fff !important; }
    #dynamicRoomModal_${bookingId} .badge.bg-primary{ background-color: var(--bs-primary) !important; color:#fff !important; }
    #dynamicRoomModal_${bookingId} .badge.bg-secondary{ background-color: var(--bs-secondary) !important; color:#fff !important; }
    #dynamicRoomModal_${bookingId} .badge.bg-info{ background-color: var(--bs-info) !important; color:#000 !important; }
    #dynamicRoomModal_${bookingId} .badge.bg-dark{ background-color: var(--bs-dark) !important; color:#fff !important; }
    /* Boxed section styling (like Extra Services) */
    #dynamicRoomModal_${bookingId} .discount-section{
        background:#ffffff; border:1px solid #e9ecef; border-radius:6px; padding:10px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    }
    #dynamicRoomModal_${bookingId} .discount-section .section-header{
        color:#198754; font-weight:600; font-size:0.9rem; border-bottom:2px solid #198754; padding-bottom:4px; margin-bottom:8px;
    }
    #dynamicRoomModal_${bookingId} .discount-section .section-body{ padding-top:2px; }
    /* Divider and remarks box for discount section */
    #dynamicRoomModal_${bookingId} .discount-divider{ height:1px; background:#e9ecef; margin-top:8px; }
    #dynamicRoomModal_${bookingId} .discount-remarks-box{ background:#f8f9fa; border:1px solid #e9ecef; border-radius:6px; padding:8px 10px; }
    #dynamicRoomModal_${bookingId} .discount-remarks-label{ font-size: 0.75rem; color:#6c757d; font-weight:600; margin-top:6px; }
    /* Discount button exact green */
    #dynamicRoomModal_${bookingId} .discount-section .btn-outline-success{
        background-color:#198754 !important; color:#fff !important; border-color:#198754 !important;
    }
    #dynamicRoomModal_${bookingId} .discount-section .btn-outline-success:hover{
        filter: brightness(0.95);
    }
    /* Manual Amount mode button */
    #dynamicRoomModal_${bookingId} .discount-section .btn-outline-primary{
        background-color:#0d6efd !important; color:#fff !important; border-color:#0d6efd !important;
    }
    #dynamicRoomModal_${bookingId} .discount-section .btn-outline-primary:hover{
        filter: brightness(0.95);
    }
    /* Highlight whichever discount mode is currently open */
    #dynamicRoomModal_${bookingId} .discount-section .discount-mode-btn{
        opacity: 0.55;
    }
    #dynamicRoomModal_${bookingId} .discount-section .discount-mode-btn.discount-mode-active{
        opacity: 1;
        box-shadow: 0 0 0 2px rgba(0,0,0,0.15) inset;
    }
    /* Remarks section styling */
    #dynamicRoomModal_${bookingId} .remarks-section{
        background:#ffffff; border:1px solid #e9ecef; border-radius:6px; padding:10px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);
    }
    #dynamicRoomModal_${bookingId} .remarks-section .section-header{
        color:#28a745; font-weight:600; font-size:0.9rem; border-bottom:2px solid #28a745; padding-bottom:4px; margin-bottom:8px;
    }
    #dynamicRoomModal_${bookingId} .remarks-section .section-body{ padding-top:2px; }
    #dynamicRoomModal_${bookingId} .remarks-box{
        background:#f8f9fa; border:1px solid #e9ecef; border-radius:6px; padding:8px 10px; color:#495057; font-size:0.9rem; line-height:1.5; min-height:40px;
    }
    #dynamicRoomModal_${bookingId} .voucher-action-wrap {
        position: relative;
        display: inline-block;
        overflow: visible;
    }
    #dynamicRoomModal_${bookingId} .voucher-action-menu {
        position: absolute;
        bottom: calc(100% + 8px);
        left: 50%;
        transform: translateX(-50%);
        display: none !important;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        background: #ffffff;
        border: 1px solid #dee2e6;
        border-radius: 8px;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
        z-index: 20;
        min-width: 96px;
    }
    #dynamicRoomModal_${bookingId} .voucher-action-menu.show {
        display: flex !important;
    }
    #dynamicRoomModal_${bookingId} .voucher-action-menu::after {
        content: '';
        position: absolute;
        top: 100%;
        left: 50%;
        transform: translateX(-50%);
        border: 6px solid transparent;
        border-top-color: #ffffff;
    }
    #dynamicRoomModal_${bookingId} .voucher-action-btn {
        white-space: nowrap;
        font-size: 12px;
        font-weight: 600;
        width: 100%;
    }

    /* Cancelled reservation = read-only. Everything is inert except the header
       Reopen/Remove buttons and the footer Close button. */
    #dynamicRoomModal_${bookingId}.room-modal-readonly .room-modal-card-actions,
    #dynamicRoomModal_${bookingId}.room-modal-readonly .extra-services-section .d-flex,
    #dynamicRoomModal_${bookingId}.room-modal-readonly #added-services-list-${bookingId},
    #dynamicRoomModal_${bookingId}.room-modal-readonly .discount-section .section-body,
    #dynamicRoomModal_${bookingId}.room-modal-readonly .modal-footer .btn:not([data-bs-dismiss="modal"]),
    #dynamicRoomModal_${bookingId}.room-modal-readonly .modal-footer .voucher-action-wrap {
        opacity: 0.5 !important;
        pointer-events: none !important;
    }
    #dynamicRoomModal_${bookingId} .room-modal-cancelled-badge {
        display: inline-block;
        margin-left: 10px;
        padding: 2px 10px;
        border-radius: 10px;
        background: #dc3545;
        color: #ffffff;
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.5px;
        text-transform: uppercase;
        vertical-align: middle;
    }

    /* ===== Booking details layout (KGrand style): cards with icon headers, grids, one action bar, totals bar ===== */
    #dynamicRoomModal_${bookingId} .bd-header .room-modal-title { gap: 6px; }
    #dynamicRoomModal_${bookingId} .bd-dot { opacity: .45; }
    #dynamicRoomModal_${bookingId} .bd-status { font-size: .68rem; font-weight: 700; padding: 3px 10px; border-radius: 6px; margin-left: 6px; letter-spacing: .02em; background: #e7f1ff; color: #0a58ca; }
    #dynamicRoomModal_${bookingId} .bd-status--checkedin { background: #e6f4ea; color: #1e7e34; }
    #dynamicRoomModal_${bookingId} .bd-status--checkedout { background: #eceff1; color: #546e7a; }
    #dynamicRoomModal_${bookingId} .bd-status--outpending { background: #ece9f7; color: #5b4b9a; }
    #dynamicRoomModal_${bookingId} .bd-status--cancelled { background: #fdecea; color: #c62828; }
    #dynamicRoomModal_${bookingId} .bd-status--maintenance { background: #fff4e0; color: #b26a00; }
    #dynamicRoomModal_${bookingId} .bd-close { margin-left: auto; border: 1px solid #ced4da; background: #fff; color: #495057; border-radius: 6px; padding: 3px 14px; font-size: 12px; cursor: pointer; }
    #dynamicRoomModal_${bookingId} .bd-close:hover { background: #f1f3f5; }

    #dynamicRoomModal_${bookingId} .bd-actionbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
    #dynamicRoomModal_${bookingId} .bd-grouptag { background: #eaf5ef; border: 1px solid #cfe5d8; color: #2f6b4f; border-radius: 8px; padding: 4px 11px; font-size: .78rem; font-weight: 600; }
    #dynamicRoomModal_${bookingId} .bd-actions { flex-wrap: wrap !important; justify-content: flex-end !important; }
    #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn { height: 30px !important; min-height: 30px !important; padding: 0 12px !important; font-size: 12px !important; background: #fff; border: 1px solid #ced4da !important; color: #343a40; }
    #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn:hover:not(:disabled) { background: #f1f3f5; }
    #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn:disabled { opacity: .55; }
    #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn i { font-size: 11px; }
    #dynamicRoomModal_${bookingId} .bd-actions .btn-danger.room-toolbar-btn { background: #dc3545; border-color: #dc3545 !important; color: #fff; }
    #dynamicRoomModal_${bookingId} .bd-actions .btn-danger.room-toolbar-btn:hover:not(:disabled) { background: #bb2d3b; }
    #dynamicRoomModal_${bookingId} .bd-actions .room-cancel-btn { background: #fff !important; border: 1px solid #dc3545 !important; color: #dc3545 !important; text-transform: none; font-weight: 600 !important; }
    #dynamicRoomModal_${bookingId} .bd-actions .room-cancel-btn:hover { background: #fdecea !important; }
    #dynamicRoomModal_${bookingId} .bd-icon-btn { padding: 0 10px !important; }

    /* the old outer card around the details is only a wrapper now */
    #dynamicRoomModal_${bookingId} .modal-body > .card.shadow-sm { border: none !important; box-shadow: none !important; background: transparent !important; margin-bottom: 0 !important; }
    #dynamicRoomModal_${bookingId} .modal-body > .card.shadow-sm > .card-body { background: transparent !important; padding: 0 !important; }

    /* Check in footer (under the Total / Paid / Balance bar) */
    #dynamicRoomModal_${bookingId} .bd-footer { display: flex; justify-content: flex-end; padding: 10px 16px; border-top: 1px solid #dee2e6; background: #ffffff; }
    #dynamicRoomModal_${bookingId} .bd-checkin-btn { height: 34px; padding: 0 18px !important; font-size: 13px !important; font-weight: 700; background: #2f7d32 !important; border: 1px solid #2f7d32 !important; color: #fff !important; border-radius: 6px; transform: none !important; transition: none !important; }
    #dynamicRoomModal_${bookingId} .bd-footer { align-items: center; gap: 8px; flex-wrap: wrap; }
    #dynamicRoomModal_${bookingId} .bd-footer-note { margin-right: auto; font-size: 12px; color: #495057; }
    #dynamicRoomModal_${bookingId} .bd-checkin-alt { background: #fff !important; color: #2f7d32 !important; }
    #dynamicRoomModal_${bookingId} .bd-checkin-alt:hover:not(:disabled) { background: #eaf5ea !important; }
    #dynamicRoomModal_${bookingId} .bd-checkin-btn:hover:not(:disabled) { background: #276a2a !important; }
    #dynamicRoomModal_${bookingId} .bd-checkin-btn:disabled { opacity: .6 !important; }
    #dynamicRoomModal_${bookingId} .bd-checkin-btn::before, #dynamicRoomModal_${bookingId} .bd-checkin-btn::after { display: none !important; }
    /* Guest Bill lines */
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-actions { margin-left: auto; display: inline-flex; gap: 6px; text-transform: none; letter-spacing: 0; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-btn { height: 26px; padding: 0 10px !important; font-size: 12px !important; background: #fff; border: 1px solid #ced4da !important; color: #343a40; display: inline-flex; align-items: center; transform: none !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-btn.gb-btn-pay { background: #5b8435; border-color: #5b8435 !important; color: #fff; font-weight: 600; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-btn::before { display: none !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line { display: flex; justify-content: space-between; gap: 12px; padding: 6px 2px; border-top: 1px solid #eef0f2; font-size: 13px; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line:first-child { border-top: none; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-label { color: #6c757d; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-label small { color: #adb5bd; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-amt { color: #212529; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-label { color: #343a40; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-note { font-size: 11px; color: #868e96; margin-top: 1px; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-st { font-weight: 700; border-radius: 8px; padding: 0 6px; font-size: 10px; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-st-paid { background: #d3f9d8; color: #2b8a3e !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-st-unpaid { background: #ffe8cc; color: #d9480f !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-toggle { display: none !important; padding: 0 8px !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section[data-gb-group] .gb-toggle { display: inline-flex !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section.gb-collapsed .gb-line:not(.gb-total):not(.gb-state) { display: none !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section.gb-collapsed .gb-note { display: none !important; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead .gb-chev { font-size: 10px; color: #868e96; margin-right: 4px; transition: transform .15s; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-closed .gb-chev { transform: rotate(-90deg); }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead { background: #f8f9fa; border-top: 1px solid #dee2e6; padding-left: 6px; padding-right: 6px; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead .gb-amt { font-weight: 700; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-main { background: #e3f0fb; border-left: 4px solid #0d6efd; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-main .gb-amt { color: #0b5ed7; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-mate { background: #e8f6ec; border-left: 4px solid #2f9e5b; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-mate .gb-amt { color: #237a45; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand { background: #0c2a42; color: #fff; border-radius: 6px; padding: 10px 10px; margin-top: 8px; font-size: 15px; font-weight: 800; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand .gb-label, #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand .gb-amt { color: #fff; font-weight: 800; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand .gb-label small { color: #bcd0e0; font-weight: 400; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-void .gb-label, #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-void .gb-amt { color: #9aa1a8; font-weight: 400; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-st.gb-st-void { background: #eceff1; color: #6c757d; border-radius: 8px; padding: 1px 7px; font-size: 10px; text-decoration: none; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-penalty .gb-label, #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-penalty .gb-amt { color: #b45309; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-child { padding-left: 26px; border-top: 1px dashed #eef0f2; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-total { font-weight: 700; color: #b7791f; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-neg { color: #a12b2b; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-pay .gb-label { color: #2f7d32; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-pay .gb-amt { color: #2f7d32; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-credit-move .gb-label,
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-credit-move .gb-amt { color: #6a4fb3; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-state { font-weight: 700; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-state.owed { color: #a12b2b; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-state.paid { color: #2f7d32; }
    #dynamicRoomModal_${bookingId} .guest-bill-section .gb-state.refund { color: #b7791f; }
    #dynamicRoomModal_${bookingId} .bd-card,
    #dynamicRoomModal_${bookingId} .info-section.bd-card,
    #dynamicRoomModal_${bookingId} .guest-bill-section.bd-card,
    #dynamicRoomModal_${bookingId} .extra-services-section.bd-card,
    #dynamicRoomModal_${bookingId} .stay-summary-section.bd-card { background: #ffffff !important; border: 1px solid #dee2e6; border-radius: 10px; padding: 10px 14px; margin-bottom: 10px; box-shadow: none; }
    #dynamicRoomModal_${bookingId} .bd-card-title { display: flex; align-items: center; gap: 8px; font-size: .78rem; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #495057; border-bottom: 1px solid #eef0f2; padding-bottom: 8px; margin: 0 0 10px; }
    #dynamicRoomModal_${bookingId} .bd-icon { width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; background: #f8f1dc; color: #a9791c; font-size: 12px; flex: none; }
    #dynamicRoomModal_${bookingId} .bd-chip { background: #f1f3f5; color: #495057; border-radius: 6px; padding: 1px 9px; font-size: .78rem; font-weight: 700; letter-spacing: 0; text-transform: none; }
    #dynamicRoomModal_${bookingId} .bd-card-title #group-remove-btn-${bookingId} { margin-left: auto; text-transform: none; letter-spacing: 0; }

    #dynamicRoomModal_${bookingId} .bd-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 18px; }
    #dynamicRoomModal_${bookingId} .bd-grid-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px 14px; }
    #dynamicRoomModal_${bookingId} .bd-grid .info-item { border-bottom: none !important; padding: 0 !important; margin: 0 !important; }
    #dynamicRoomModal_${bookingId} .bd-span-3 { grid-column: 1 / -1; }
    #dynamicRoomModal_${bookingId} .bd-grid .info-value { font-size: .85rem; }
    #dynamicRoomModal_${bookingId} .bd-grid .info-value-guest-name { font-size: 1.15rem; }
    @media (max-width: 760px) { #dynamicRoomModal_${bookingId} .bd-grid-6 { grid-template-columns: repeat(3, minmax(0, 1fr)); } }

    #dynamicRoomModal_${bookingId} .bd-messages { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 12px; padding-top: 10px; border-top: 1px solid #eef0f2; }
    #dynamicRoomModal_${bookingId} .bd-messages-label { font-size: .7rem; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #6c757d; }
    #dynamicRoomModal_${bookingId} .bd-messages-btns { display: flex; gap: 6px; flex-wrap: wrap; }
    #dynamicRoomModal_${bookingId} .bd-messages-main { flex: 1 1 240px; min-width: 0; }
    #dynamicRoomModal_${bookingId} .bd-remarks-list { max-height: 132px; overflow-y: auto; margin-top: 4px; }
    #dynamicRoomModal_${bookingId} .bd-remark { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; padding: 3px 0; font-size: .8rem; color: #212529; }
    #dynamicRoomModal_${bookingId} .bd-remark-cat { font-size: .65rem; font-weight: 600; text-transform: uppercase; padding: 1px 6px; border-radius: 4px; background: #eef0f2; color: #495057; }
    #dynamicRoomModal_${bookingId} .bd-remark-text { font-weight: 600; white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
    #dynamicRoomModal_${bookingId} .bd-remark-meta { font-size: .68rem; color: #8b93a7; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-remark { color: #eef1f8 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-remark-cat { background: #222838 !important; color: #dfe5f2 !important; }
    /* The global ".btn::before" shine effect (from the billing/payment modal styles) is parked at left:-100%,
       i.e. over the NEIGHBOUR button, and Complaint/Request has overflow:visible - so it caught the mouse
       meant for Remarks and the hover kept jumping between the two. Remove it here. */
    #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn::before,
    #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn::after {
        display: none !important;
        content: none !important;
        pointer-events: none !important;
    }
    /* No hover movement/animation on these buttons: a button that shifts away from the cursor on hover
       makes the hover flip on and off, which looked like rapid clicking. */
    #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn,
    #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn:hover,
    #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn:focus,
    #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn:active {
        transform: none !important;
        animation: none !important;
        transition: none !important;
        opacity: 1 !important;  /* beats the generic ".btn:hover { opacity: .9 }" rule above */
        filter: none !important;
    }

    /* totals: one bar at the bottom of the window, Total / Paid / Balance in a row */
    #dynamicRoomModal_${bookingId} .summary-section { position: sticky; bottom: -10px; z-index: 6; background: #ffffff; border-top: 1px solid #dee2e6; margin: 8px -12px -10px; padding: 8px 18px; box-shadow: 0 -6px 12px rgba(0,0,0,.05); }
    #dynamicRoomModal_${bookingId} .summary-section .summary-item { display: flex; align-items: baseline; justify-content: center; gap: 8px; padding: 2px 0; }
    #dynamicRoomModal_${bookingId} .summary-section .summary-item label { margin: 0; font-size: .74rem; }
    #dynamicRoomModal_${bookingId} .summary-section .summary-value { font-size: 1.05rem; }
    /* The booking details window keeps its header and footer on screen: only the middle (the body) scrolls, so the Grand Total / Paid /
       Balance line and the Check in button are always visible, like the KGrand booking window. */
    #dynamicRoomModal_${bookingId} .modal-dialog { margin-top: 1rem !important; margin-bottom: 1rem !important; max-height: calc(100vh - 2rem); }
    #dynamicRoomModal_${bookingId} .modal-content { display: flex; flex-direction: column; max-height: calc(100vh - 2rem); overflow: hidden; }
    #dynamicRoomModal_${bookingId} .modal-header, #dynamicRoomModal_${bookingId} .bd-footer { flex: 0 0 auto; }
    #dynamicRoomModal_${bookingId} .summary-section.bd-sum-fixed { position: static !important; flex: 0 0 auto; margin: 0 !important; padding: 8px 18px; max-height: 34vh; overflow-y: auto; border-top: 1px solid #dee2e6; box-shadow: 0 -6px 14px rgba(0,0,0,.07); }
    #dynamicRoomModal_${bookingId} .modal-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }

    /* Size and spacing of the KGrand booking window: 1024px wide (narrower screens: the screen less 12px each side), up to 92% of the
       screen high, 20px edges, 12px between the cards and 12px inside them. */
    #dynamicRoomModal_${bookingId} .modal-dialog { width: min(1024px, calc(100vw - 24px)) !important; max-width: min(1024px, calc(100vw - 24px)) !important; margin: 4vh auto !important; min-height: calc(100% - 8vh) !important; max-height: 92vh; }
    #dynamicRoomModal_${bookingId} .modal-content { max-height: 92vh; border-radius: 8px; }
    #dynamicRoomModal_${bookingId} .room-modal-top-header { padding: 16px 20px 12px !important; }
    #dynamicRoomModal_${bookingId} .modal-body { padding: 16px 20px !important; }
    #dynamicRoomModal_${bookingId} .bd-actionbar { margin-bottom: 12px; }
    #dynamicRoomModal_${bookingId} .modal-body > .card.shadow-sm { margin-bottom: 12px !important; padding: 0 !important; }
    #dynamicRoomModal_${bookingId} .modal-body > .card.shadow-sm > .card-body > .row.g-2 { --bs-gutter-x: 12px; --bs-gutter-y: 12px; margin-bottom: 12px; }
    #dynamicRoomModal_${bookingId} .bd-card,
    #dynamicRoomModal_${bookingId} .info-section.bd-card,
    #dynamicRoomModal_${bookingId} .guest-bill-section.bd-card,
    #dynamicRoomModal_${bookingId} .extra-services-section.bd-card,
    #dynamicRoomModal_${bookingId} .stay-summary-section.bd-card { padding: 12px !important; border-radius: 12px !important; margin-bottom: 12px !important; }
    #dynamicRoomModal_${bookingId} .modal-body > .card.shadow-sm .row.g-2 .bd-card { margin-bottom: 0 !important; }
    #dynamicRoomModal_${bookingId} .bd-card-title { margin-bottom: 10px; padding-bottom: 8px; }
    #dynamicRoomModal_${bookingId} .bd-grid { gap: 12px 16px; }
    #dynamicRoomModal_${bookingId} .summary-section.bd-sum-fixed { padding: 12px 20px; }
    #dynamicRoomModal_${bookingId} .bd-footer { padding: 12px 20px; }
    /* Transfer History: a card like the others (12px under it). The rooms sit on a line in 5 equal places (Prev / Next past 5 rooms);
       the texts under the circles wrap instead of running into the next room. The line draws itself first (it is its own element,
       so the circles are never squeezed while it grows), then the rooms pop in one by one. */
    #dynamicRoomModal_${bookingId} #timeline { margin: 0 0 12px !important; padding: 12px 20px 14px !important; border-radius: 12px !important; }
    #dynamicRoomModal_${bookingId} .bd-tl-head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; min-height: 30px; }
    #dynamicRoomModal_${bookingId} #timeline .bd-tl-head h6 { grid-column: 2; margin: 0 !important; font-weight: 700; text-align: center; }
    #dynamicRoomModal_${bookingId} .bd-tl-nav { grid-column: 3; justify-self: end; display: inline-flex; align-items: center; gap: 8px; }
    #dynamicRoomModal_${bookingId} .bd-tl-nav[hidden] { display: none; }
    #dynamicRoomModal_${bookingId} .bd-tl-range { font-size: 12px; color: #6c757d; white-space: nowrap; font-variant-numeric: tabular-nums; }
    #dynamicRoomModal_${bookingId} .bd-tl-btn { height: 28px; padding: 0 10px; border-radius: 6px; border: 1px solid #ced4da; background: #fff; color: #343a40; font-size: 12px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
    #dynamicRoomModal_${bookingId} .bd-tl-btn i { font-size: 10px; }
    #dynamicRoomModal_${bookingId} .bd-tl-btn:hover:not(:disabled) { background: #f1f3f5; }
    #dynamicRoomModal_${bookingId} .bd-tl-btn:disabled { opacity: .4; cursor: default; }
    #dynamicRoomModal_${bookingId} .bd-tl-track { position: relative; margin-top: 10px; padding: 4px 34px 2px 30px; overflow: hidden; }
    #dynamicRoomModal_${bookingId} .bd-tl-line { position: absolute; left: 4px; right: 6px; top: 22px; height: 4px; border-radius: 2px; background: #d3d3d3; transform-origin: left center; }
    #dynamicRoomModal_${bookingId} .bd-tl-track::before { content: ""; position: absolute; left: 0; top: 16px; width: 16px; height: 16px; border-radius: 50%; background: #d3d3d3; }
    #dynamicRoomModal_${bookingId} .bd-tl-track::after { content: ""; position: absolute; right: 0; top: 14px; border: 10px solid transparent; border-right: 0; border-left: 18px solid #d3d3d3; }
    /* more rooms on that side: no start dot / no arrow head, the line fades out past the edge */
    #dynamicRoomModal_${bookingId} .bd-tl-track.bd-tl-more-before::before { display: none; }
    #dynamicRoomModal_${bookingId} .bd-tl-track.bd-tl-more-before .bd-tl-line { left: 0; -webkit-mask-image: linear-gradient(90deg, transparent, #000 34px); mask-image: linear-gradient(90deg, transparent, #000 34px); }
    #dynamicRoomModal_${bookingId} .bd-tl-track.bd-tl-more-after::after { display: none; }
    #dynamicRoomModal_${bookingId} .bd-tl-track.bd-tl-more-after .bd-tl-line { right: 0; -webkit-mask-image: linear-gradient(270deg, transparent, #000 34px); mask-image: linear-gradient(270deg, transparent, #000 34px); }
    #dynamicRoomModal_${bookingId} .bd-tl-track.bd-tl-more-before.bd-tl-more-after .bd-tl-line { -webkit-mask-image: linear-gradient(90deg, transparent, #000 34px, #000 calc(100% - 34px), transparent); mask-image: linear-gradient(90deg, transparent, #000 34px, #000 calc(100% - 34px), transparent); }
    #dynamicRoomModal_${bookingId} .bd-tl-list { position: relative; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0 8px; }
    #dynamicRoomModal_${bookingId} .bd-tl-stop { display: flex; flex-direction: column; align-items: center; text-align: center; min-width: 0; }
    #dynamicRoomModal_${bookingId} .bd-tl-point { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; color: #fff; background: #ffa500; box-shadow: 0 0 0 4px rgba(255,165,0,.16); }
    #dynamicRoomModal_${bookingId} .bd-tl-stop.current .bd-tl-point { background: #e24a68; box-shadow: 0 0 0 4px rgba(226,74,104,.2); }
    #dynamicRoomModal_${bookingId} .bd-tl-text { margin: 8px 0 0; font-size: 12px; line-height: 1.3; color: #6c757d; overflow-wrap: break-word; }
    #dynamicRoomModal_${bookingId} .bd-tl-by { display: block; font-weight: 600; }
    /* the animation: line first, then each room (and its text) in turn */
    @keyframes bdTlLine { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    @keyframes bdTlPop { from { opacity: 0; transform: scale(.6); } 70% { opacity: 1; transform: scale(1.08); } to { opacity: 1; transform: scale(1); } }
    @keyframes bdTlRise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes bdTlFromRight { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: translateX(0); } }
    @keyframes bdTlFromLeft { from { opacity: 0; transform: translateX(-28px); } to { opacity: 1; transform: translateX(0); } }
    #dynamicRoomModal_${bookingId} .bd-tl-play .bd-tl-line { animation: bdTlLine .7s cubic-bezier(.22,.61,.36,1) both; }
    #dynamicRoomModal_${bookingId} .bd-tl-play .bd-tl-list:not(.bd-tl-from-left):not(.bd-tl-from-right) .bd-tl-point { animation: bdTlPop .45s ease-out both; animation-delay: calc(.25s + var(--i) * .12s); }
    #dynamicRoomModal_${bookingId} .bd-tl-play .bd-tl-list:not(.bd-tl-from-left):not(.bd-tl-from-right) .bd-tl-text { animation: bdTlRise .4s ease-out both; animation-delay: calc(.35s + var(--i) * .12s); }
    #dynamicRoomModal_${bookingId} .bd-tl-list.bd-tl-from-right .bd-tl-stop { animation: bdTlFromRight .35s ease-out both; animation-delay: calc(var(--i) * .05s); }
    #dynamicRoomModal_${bookingId} .bd-tl-list.bd-tl-from-left .bd-tl-stop { animation: bdTlFromLeft .35s ease-out both; animation-delay: calc((4 - var(--i)) * .04s); }
    @media (prefers-reduced-motion: reduce) { #dynamicRoomModal_${bookingId} .bd-tl-track *, #dynamicRoomModal_${bookingId} .bd-tl-line { animation: none !important; } }
    @media (max-width: 600px) { #dynamicRoomModal_${bookingId} .bd-tl-head { grid-template-columns: 1fr; } #dynamicRoomModal_${bookingId} #timeline .bd-tl-head h6, #dynamicRoomModal_${bookingId} .bd-tl-nav { grid-column: 1; justify-self: center; } #dynamicRoomModal_${bookingId} .bd-tl-track { padding: 0 22px 0 20px; } #dynamicRoomModal_${bookingId} .bd-tl-list { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 4px; } #dynamicRoomModal_${bookingId} .bd-tl-text { font-size: 11px; } }

    /* ===== KGrand colours (the KGrand booking window): light = white cards, a light blue title band with a blue bar on its left;
       dark = near-black cards with a faint white edge, a gold title band with a gold bar. (The Transfer History rooms keep their own
       colours: orange rooms before, the pink-red room the guest is in now.) ===== */
    #dynamicRoomModal_${bookingId} .modal-content { border: 2px solid rgba(27,35,54,.4) !important; border-image: none !important; }
    /* no property-colour line across the top of this window (every modal gets one from theme-color.css); the KGrand window has none */
    #dynamicRoomModal_${bookingId} .modal-content::before { display: none !important; }
    /* the status beside the title in the KGrand badge colours (blue reserved, green checked in, grey checked out, amber pending /
       maintenance, red cancelled) */
    #dynamicRoomModal_${bookingId} .bd-status { border-radius: 6px; font-weight: 600; background: #e3ebf6; color: #2f4f7a; font-size: 13px; line-height: 1.2; padding: 4px 12px; margin-left: 8px; letter-spacing: .01em; }
    #dynamicRoomModal_${bookingId} .bd-status--checkedin { background: #e4efd9; color: #3f5f2a; }
    #dynamicRoomModal_${bookingId} .bd-status--checkedout { background: #e9eff8; color: #5b6272; }
    #dynamicRoomModal_${bookingId} .bd-status--outpending, #dynamicRoomModal_${bookingId} .bd-status--maintenance { background: #fbf0d9; color: #8a5a12; }
    #dynamicRoomModal_${bookingId} .bd-status--cancelled { background: #fbe4e4; color: #a12b2b; }
    #dynamicRoomModal_${bookingId} .bd-card, #dynamicRoomModal_${bookingId} .info-section.bd-card, #dynamicRoomModal_${bookingId} .guest-bill-section.bd-card, #dynamicRoomModal_${bookingId} .extra-services-section.bd-card, #dynamicRoomModal_${bookingId} .stay-summary-section.bd-card, #dynamicRoomModal_${bookingId} .discount-section, #dynamicRoomModal_${bookingId} #timeline { background: rgba(255,255,255,.7) !important; border: 1px solid rgba(0,0,0,.2) !important; box-shadow: 0 4px 18px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.6) !important; }
    #dynamicRoomModal_${bookingId} .bd-card-title, #dynamicRoomModal_${bookingId} .info-section > h6.bd-card-title, #dynamicRoomModal_${bookingId} .extra-services-section h6.bd-card-title, #dynamicRoomModal_${bookingId} .discount-section .section-header { background: #dde6f3; border-left: 3px solid #5b7fb5; border-bottom: 1px solid rgba(91,127,181,.2) !important; border-radius: 6px; padding: 6px 10px !important; color: #1b2336 !important; }
    #dynamicRoomModal_${bookingId} .bd-icon { background: rgba(255,255,255,.6); color: #2f4f7a; box-shadow: inset 0 0 0 1px rgba(91,127,181,.3); }
    #dynamicRoomModal_${bookingId} .bd-card-title .bd-icon i { color: #2f4f7a !important; }
    #dynamicRoomModal_${bookingId} .info-item label, #dynamicRoomModal_${bookingId} .bd-messages-label { color: #9096a2 !important; }
    #dynamicRoomModal_${bookingId} .info-value, #dynamicRoomModal_${bookingId} .bd-grid .info-value { color: #1b2336 !important; }
    #dynamicRoomModal_${bookingId} .info-value-guest-name, #dynamicRoomModal_${bookingId} .bd-grid .info-value-guest-name { color: #7a5a12 !important; }

    /* ===== DARK THEME: the booking details window follows the dark mode, in the KGrand colours (neutral near-blacks, gold #d4af5a) ===== */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .modal-content { background: #151515 !important; border: 1px solid color-mix(in srgb, #d4af5a 30%, #2a2a2a) !important; border-image: none !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .modal-header, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .room-modal-top-header { background: transparent !important; border-bottom: 1px solid #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .modal-body { background: #151515 !important; color: #f5f5f5 !important; scrollbar-color: #3a3a3a transparent; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .room-modal-title, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .room-modal-title-label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .room-modal-title-number { color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-dot { color: #6b6b6b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-close { background: transparent !important; color: #c9c9c9 !important; border: 1px solid #3a3a3a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-close:hover { background: #232323 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .stay-summary-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-section, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .remarks-section {
        background: linear-gradient(135deg, color-mix(in srgb, #d4af5a 10%, #1b1b1b) 0%, #151515 62%) !important;
        border: 1px solid color-mix(in srgb, #d4af5a 26%, #2e2e2e) !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-card-title, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-section-heading, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section h6, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-section > h6, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-section .section-header {
        /* the card titles in near-white (the property colour on a dark card was hard to read); the colour stays on the icon and the underline */
        color: #f3f5fa !important; border-bottom-color: color-mix(in srgb, #d4af5a 34%, transparent) !important; }
    /* Transfer History (the timeline of the rooms the guest moved through): dark like the other cards, readable text */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #timeline { background: linear-gradient(135deg, color-mix(in srgb, #d4af5a 10%, #1b1b1b) 0%, #151515 62%) !important; border: 1px solid color-mix(in srgb, #d4af5a 26%, #2e2e2e) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #timeline h6 { color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-line { background: #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-track::before { background: #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-track::after { border-left-color: #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-text, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-range { color: #b3b4b5; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-by { color: #e5e5e5; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-btn { background: transparent; color: #e5e5e5; border-color: #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-btn:hover:not(:disabled) { background: #232323; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-icon { background: color-mix(in srgb, #d4af5a 20%, transparent) !important; color: color-mix(in srgb, #d4af5a 75%, #ffffff) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-item label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-messages-label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .text-muted, html[data-theme="dark"] #dynamicRoomModal_${bookingId} small.text-muted { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-grid .info-value { color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value-guest-name, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-grid .info-value-guest-name { color: color-mix(in srgb, #d4af5a 78%, #ffffff) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-chip { background: #232323 !important; color: #e5e5e5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-messages { border-top-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn.btn-outline-secondary { background: #151515 !important; border-color: #3a3a3a !important; color: #e5e5e5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn:hover:not(:disabled) { background: #262626 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-actions .room-cancel-btn { background: transparent !important; border-color: #ef4444 !important; color: #ff7b7b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-actions .room-cancel-btn:hover { background: rgba(239,68,68,.14) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-control, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-select, html[data-theme="dark"] #dynamicRoomModal_${bookingId} select, html[data-theme="dark"] #dynamicRoomModal_${bookingId} textarea { background-color: #1b1b1b !important; color: #f5f5f5 !important; border-color: #3a3a3a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-control::placeholder { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-control:focus, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-select:focus { border-color: #d4af5a !important; box-shadow: 0 0 0 .15rem color-mix(in srgb, #d4af5a 25%, transparent) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-check-label { color: #c9c9c9 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section .badge, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section h6 .badge { background: #232323 !important; color: #e5e5e5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-remarks-box { background: #1b1b1b !important; color: #c9c9c9 !important; border-color: #3a3a3a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line { border-top-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-label { color: #b3b4b5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-label small { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-amt { color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-note { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-child { border-top-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead { background: #1b1b1b !important; border-top-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-main { background: rgba(59,130,246,.14) !important; border-left-color: #3b82f6 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-main .gb-amt { color: #7fb2ff !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-mate { background: rgba(34,197,94,.12) !important; border-left-color: #22c55e !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead.gb-room-mate .gb-amt { color: #6ee7a0 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand { background: color-mix(in srgb, #d4af5a 30%, #151515) !important; border: 1px solid color-mix(in srgb, #d4af5a 55%, transparent); }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand .gb-label small { color: #f3d9c9 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-total { color: color-mix(in srgb, #d4af5a 78%, #ffffff) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-btn { background: #151515 !important; border-color: #3a3a3a !important; color: #e5e5e5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-btn.gb-btn-pay { background: #3c8a3e !important; border-color: #3c8a3e !important; color: #fff !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-st-paid { background: rgba(34,197,94,.18) !important; color: #6ee7a0 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-st-unpaid { background: rgba(251,146,60,.18) !important; color: #ffb072 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-st.gb-st-void { background: #232323 !important; color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-state.owed, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-neg { color: #ff7b7b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-state.paid, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-pay .gb-label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-pay .gb-amt { color: #6ee7a0 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-state.refund { color: #f4c363 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-penalty .gb-label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-penalty .gb-amt { color: #fbbf6a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-void .gb-label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-void .gb-amt { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .summary-section.bd-sum-fixed { background: #151515 !important; border-top: 1px solid color-mix(in srgb, #d4af5a 35%, #2a2a2a) !important; box-shadow: 0 -8px 18px rgba(0,0,0,.35) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .summary-section .summary-item label { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #grand-total-${bookingId} { color: color-mix(in srgb, #d4af5a 78%, #ffffff) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #Paid-${bookingId} { color: #6ee7a0 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #Balance-${bookingId} { color: #ff7b7b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-footer { background: #151515 !important; border-top: 1px solid #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-footer-note { color: #b3b4b5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-checkin-alt { background: transparent !important; color: #6ee7a0 !important; border-color: #2f7d32 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-checkin-alt:hover:not(:disabled) { background: rgba(34,197,94,.14) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .remarks-section .section-header { color: #f3f5fa !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .remarks-section .section-body, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .remarks-box { background: #1b1b1b !important; color: #f5f5f5 !important; border-color: #3a3a3a !important; }

    /* ===== KGrand colours, dark (see the light ones above): #151515 window, near-black cards, gold #d4af5a title bands ===== */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .modal-content { background: #151515 !important; border: 2px solid rgba(255,255,255,.55) !important; box-shadow: 0 20px 60px rgba(0,0,0,.45), 0 0 22px rgba(255,255,255,.07) !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .modal-header, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .room-modal-top-header { border-bottom-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .modal-body { background: #151515 !important; color: #f5f5f5 !important; scrollbar-color: #3a3a3a transparent; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-close { color: #b3b4b5 !important; border-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-close:hover { background: #232323 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .stay-summary-section.bd-card, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-section, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #timeline { background: rgba(0,0,0,.25) !important; border: 1px solid rgba(255,255,255,.3) !important; box-shadow: 0 4px 18px rgba(0,0,0,.3), inset 0 1px 0 rgba(255,255,255,.12), 0 0 0 1px rgba(255,255,255,.04) !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-card-title, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-section > h6.bd-card-title, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section h6.bd-card-title, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-section .section-header { background: linear-gradient(90deg, rgba(212,175,90,.2), rgba(212,175,90,.08), transparent) !important; border-left: 3px solid #d4af5a !important; border-bottom: 1px solid rgba(212,175,90,.25) !important; color: #e8cf8f !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-icon { background: rgba(212,175,90,.2) !important; color: #dcbc6e !important; box-shadow: inset 0 0 0 1px rgba(212,175,90,.3); }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-card-title .bd-icon i { color: #dcbc6e !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-item label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-messages-label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .text-muted, html[data-theme="dark"] #dynamicRoomModal_${bookingId} small.text-muted { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-grid .info-value { color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value-guest-name, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-grid .info-value-guest-name { color: #e8cf8f !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-chip, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section .badge, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section h6 .badge { background: #232323 !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-messages { border-top-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-messages-btns .room-toolbar-btn.btn-outline-secondary { background: #151515 !important; border-color: #3a3a3a !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-actions .room-toolbar-btn:hover:not(:disabled) { background: #232323 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-control, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-select, html[data-theme="dark"] #dynamicRoomModal_${bookingId} select, html[data-theme="dark"] #dynamicRoomModal_${bookingId} textarea { background-color: #1b1b1b !important; border-color: #2a2a2a !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-control:focus, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-select:focus { border-color: #d4af5a !important; box-shadow: 0 0 0 .15rem rgba(212,175,90,.25) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-child { border-top-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-label { color: #b3b4b5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line .gb-amt { color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-roomhead { background: #1b1b1b !important; border-top-color: #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand { background: rgba(212,175,90,.16) !important; border: 1px solid rgba(212,175,90,.45) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand .gb-label, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand .gb-amt { color: #f3e3b8 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-line.gb-grand .gb-label small { color: #b3b4b5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-total { color: #e8cf8f !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .guest-bill-section .gb-btn { background: #151515 !important; border-color: #3a3a3a !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .summary-section.bd-sum-fixed, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-footer { background: #151515 !important; border-top: 1px solid #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .summary-section .summary-item { background: #1b1b1b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .summary-section .summary-item label { color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #grand-total-${bookingId}, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #grand-total-${bookingId} .text-primary { color: #e8cf8f !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-line, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-track::before { background: #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-track::after { border-left-color: #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-text, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-range { color: #b3b4b5; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-by { color: #f5f5f5; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #timeline .bd-tl-head h6 { color: #e8cf8f !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-btn { background: #151515; color: #f5f5f5; border-color: #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-tl-btn:hover:not(:disabled) { background: #232323; }
    /* the service picker and its open list (the browser's own dropdown list is dark too), the service rows under it */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} select, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-select, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #extra-service-select-${bookingId}, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #service-quantity-${bookingId}, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #service-cost-${bookingId}, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #custom-service-name-${bookingId} { background-color: #1b1b1b !important; color: #f5f5f5 !important; border-color: #3a3a3a !important; color-scheme: dark; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} select option, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-select option, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #extra-service-select-${bookingId} option { background: #1b1b1b !important; color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #extra-service-select-${bookingId}:focus, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #service-quantity-${bookingId}:focus { border-color: #d4af5a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item { background: linear-gradient(135deg, color-mix(in srgb, #d4af5a 7%, #1b1b1b) 0%, #1b1b1b 70%) !important; color: #f5f5f5 !important; border: 1px solid #2e2e2e !important; box-shadow: none !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item span[style*="#495057"], html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item span[style*="#333333"], html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item span[style*="#333"] { color: #f5f5f5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item span[style*="#28a745"] { color: #6ee7a0 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item .badge { border: 1px solid #3a3a3a; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item .badge.bg-success { background: rgba(34,197,94,.18) !important; color: #6ee7a0 !important; border-color: rgba(34,197,94,.4); }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item .badge.bg-warning { background: rgba(251,146,60,.18) !important; color: #ffb072 !important; border-color: rgba(251,146,60,.4); }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item .badge.bg-secondary, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item .badge.bg-dark { background: #232323 !important; color: #b3b4b5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #added-services-list-${bookingId}, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #added-services-list-${bookingId} .text-muted, html[data-theme="dark"] #dynamicRoomModal_${bookingId} #added-services-list-${bookingId} .no-services { color: #85868a !important; }
    /* Extra Services in the KGrand colours: plain dark rows, the Add button in gold, a red outline for "remove" */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item { background: #1b1b1b !important; border: 1px solid #2a2a2a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item button[onclick^="removeService"], html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item button[onclick^="openExtraBfRemove"] { background: transparent !important; border: 1px solid rgba(239,68,68,.55) !important; color: #ff8a8a !important; box-shadow: none !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item button[onclick^="removeService"]:hover { background: rgba(239,68,68,.14) !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .service-item button[disabled] { background: #232323 !important; border: 1px solid #3a3a3a !important; color: #85868a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section .btn-success { background: #d4af5a !important; border-color: #d4af5a !important; color: #1a1408 !important; font-weight: 600; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .extra-services-section .btn-success:hover:not(:disabled) { background: #dcbc6e !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-check-input { background-color: #1b1b1b !important; border-color: #3a3a3a !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .form-check-input:checked { background-color: #d4af5a !important; border-color: #d4af5a !important; }
    /* the group notes (light boxes in the light theme): the one under the totals and the group tag above the cards, in the KGrand dark */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #group-note-${bookingId} { background: rgba(212,175,90,.08) !important; color: #e5e5e5 !important; border: 1px solid rgba(212,175,90,.28); }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #group-note-${bookingId} b { color: #f5f5f5; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} #group-note-${bookingId} a { color: #e8cf8f !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-grouptag { background: rgba(95,209,168,.1) !important; border-color: rgba(95,209,168,.25) !important; color: #f5f5f5 !important; }
    /* the status beside the title and the badges in the cards (PAID, LATE CHECK-IN / OUT) in the KGrand dark badge colours */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-status { background: #1a2433 !important; color: #9dbbe6 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-status--checkedin { background: #1e2e17 !important; color: #b5dc8d !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-status--checkedout { background: #232323 !important; color: #b3b4b5 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-status--outpending, html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-status--maintenance { background: #2e2412 !important; color: #f0c36b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .bd-status--cancelled { background: #361717 !important; color: #f59b9b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value .badge.bg-success { background: #1e2e17 !important; color: #b5dc8d !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value .badge.bg-warning { background: #2e2412 !important; color: #f0c36b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value .badge.bg-danger { background: #361717 !important; color: #f59b9b !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .info-value .badge.bg-info { background: #1a2433 !important; color: #9dbbe6 !important; }
    /* the discount modes: dark outline buttons (KGrand), the open one gold. (Remarks / Complaint-Request keep their solid colours:
       blue Remarks, red when the booking has remarks; orange Complaint/Request) */
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-section .discount-mode-btn { background: #151515 !important; border: 1px solid #3a3a3a !important; color: #e5e5e5 !important; opacity: 1; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-section .discount-mode-btn:hover { background: #232323 !important; }
    html[data-theme="dark"] #dynamicRoomModal_${bookingId} .discount-section .discount-mode-btn.discount-mode-active { background: rgba(212,175,90,.16) !important; border-color: #d4af5a !important; color: #e8cf8f !important; box-shadow: none; }
`;

document.head.appendChild(modalStyle);

// Check if Bootstrap is available
if (typeof bootstrap === 'undefined' || !bootstrap.Modal) {
    console.error('Bootstrap Modal is not available');
    return;
}

if (typeof window.showBootstrapModal === 'function') {
    window.showBootstrapModal(modal, { backdrop: 'static', keyboard: true });
} else {
    const bootstrapModal = new bootstrap.Modal(modal, { backdrop: 'static', keyboard: true });
    bootstrapModal.show();
}

modal.addEventListener('hidden.bs.modal', () => {
    if (typeof window.cleanupModalOverlays === 'function') {
        window.cleanupModalOverlays();
    }
}, { once: true });

// Cancelled reservations: lock every form control in the modal. The CSS above
// already neutralises the surrounding button groups; this also blocks keyboard
// access to inputs and re-runs after the async service/detail loads finish.
if (isCancelledView) {
    const lockRoomModalControls = () => {
        modal.querySelectorAll('input, select, textarea').forEach((el) => {
            el.disabled = true;
        });
        modal.querySelectorAll('.room-modal-card-actions .btn, .extra-services-section .btn, .discount-section .btn, .modal-footer .btn:not([data-bs-dismiss="modal"])')
            .forEach((btn) => { btn.disabled = true; });
    };
    lockRoomModalControls();
    setTimeout(lockRoomModalControls, 700);
    setTimeout(lockRoomModalControls, 1500);
}

if (options?.isFromCalendar) {
  const openedFromCheckout = !!document.getElementById(`checkoutBacktrackModal_${bookingId}`);
  if (!openedFromCheckout && typeof window.attachCalendarGlowOnBootstrapModal === 'function') {
    window.attachCalendarGlowOnBootstrapModal(modal, bookingId);
  }
}

// Check in (KGrand style): a footer under the totals, only for a pending (Reserved) booking whose check-in day has come.
// The rules stay the same as before - occupied / under-cleaning rooms are refused, then the security deposit + early
// check-in fee window (SecurityDepositCheckIn) records the check-in on the server.
try {
    const stNow = String(bookingStatus || "").toLowerCase();
    const hp = event && event.extendedProps ? event.extendedProps.holdPending : null;
    const onHold = hp === 1 || hp === "1" || hp === true; // a hold-pending booking is not checked in (same as the calendar popup)
    const canArrive = !onHold && canCheckInNow(checkInDate); // never before the booked date (see canCheckInNow)
    const content = modal && modal.querySelector(".modal-content");
    // Grand Total / Paid / Balance: moved out of the scrolling body into the window's fixed bottom (above the Check in bar),
    // so they are always on screen. The elements keep their ids, so everything that fills them keeps working.
    const sumSec = modal && modal.querySelector(".summary-section");
    if (content && sumSec) { sumSec.classList.add("bd-sum-fixed"); content.appendChild(sumSec); }
    // Check-in is done from the calendar only; the booking / dashboard pages show the same details window for viewing.
    const onCalendar = !!document.getElementById("calendar");
    if (content && onCalendar && stNow === "pending" && canArrive && !isCancelledView) {
        const bar = document.createElement("div");
        bar.className = "bd-footer";
        bar.innerHTML = `<button type="button" class="btn bd-checkin-btn" id="bd-checkin-${bookingId}"><i class="fas fa-sign-in-alt me-1"></i>Check in</button>`;
        content.appendChild(bar);
        bar.querySelector("button").addEventListener("click", () => window.bdCheckIn(bookingId, roomNumber, event));
        // A group with one shared bill: offer "this room only" or "the whole group" (the deposit goes on the main booking).
        fetch(`/booking/group-summary/${bookingId}?_=${Date.now()}`).then((r) => r.json()).then((g) => {
            if (!g || !g.success || !g.isMaster || !Array.isArray(g.rooms)) return;
            const pend = g.rooms.filter((x) => String(x.status || "").toLowerCase() === "pending");
            if (pend.length < 2) return;
            bar.innerHTML = `<span class="bd-footer-note">Group <b>${g.groupName || ""}</b> · ${pend.length} rooms waiting to check in</span>`
                + `<button type="button" class="btn bd-checkin-btn bd-checkin-alt" id="bd-checkin-${bookingId}"><i class="fas fa-sign-in-alt me-1"></i>Check in this room only</button>`
                + `<button type="button" class="btn bd-checkin-btn" id="bd-checkin-all-${bookingId}"><i class="fas fa-users me-1"></i>Check in whole group</button>`;
            bar.querySelector(`#bd-checkin-${bookingId}`).addEventListener("click", () => window.bdCheckIn(bookingId, roomNumber, event, g));
            bar.querySelector(`#bd-checkin-all-${bookingId}`).addEventListener("click", () => window.bdCheckInGroup(bookingId, g));
        }).catch(() => { /* a single booking: keep the one button */ });
    }
} catch (e) { console.warn("Check in footer failed:", e); }

// A booking that is hit by the restriction (it is in a BLOCKED room, or it is itself a booking that has to be settled): the window opens so it can be
// read, but Edit / Move room / Extend stay / Reduce stay are switched off. Only settling it works (check out, check in, cancel).
try {
    if (modal && !["cancelled", "check-out", "maintenance"].includes(String(bookingStatus || "").toLowerCase())) {
        fetch("/booking/room-block/" + encodeURIComponent(bookingId) + "?_=" + Date.now()).then((r) => r.json()).then((d) => {
            const b = d && d.blocked;
            const lk = d && d.lock;
            const body = modal.querySelector(".modal-body");
            if ((!b && !lk) || !body || body.querySelector(".bd-blocked-banner")) return;
            const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
            const pending = String(bookingStatus || "").toLowerCase() === "pending";
            // (1) the buttons that would move or change the booking
            const off = lk ? lk.message : (b.leave || b.message);
            const extendOk = !b && lk && lk.kind === 'checkout';   // an overdue guest who is really staying can still be extended
            modal.querySelectorAll('button[onclick*="bdEditBooking"], button[onclick*="triggerTransferFromMenu"], button[onclick*="openExtendModal"], button[onclick*="openReduceStayDialog"], #btnExtend, #btnReduce').forEach((btn) => {
                if (extendOk && (btn.id === "btnExtend" || /openExtendModal/.test(btn.getAttribute("onclick") || ""))) return;
                btn.disabled = true;
                btn.style.opacity = ".4";
                btn.style.cursor = "not-allowed";
                btn.title = off;
            });
            // (1b) a booking in a room that ANOTHER booking blocks also gets its check-out and payment buttons switched off (they wait for that booking to be settled)
            if (b) {
                modal.querySelectorAll('[id^="btnCheckout-"], button[onclick*="triggerCheckout"], .gb-btn-pay, button[onclick*="bdPay"], button[onclick*="bdCheckoutOpen"]').forEach((btn) => {
                    btn.disabled = true;
                    btn.style.opacity = ".4";
                    btn.style.cursor = "not-allowed";
                    btn.style.pointerEvents = "none";
                    btn.title = "Waits until the booking that blocks this room is settled";
                });
            }
            // (2) the notice
            const note = document.createElement("div");
            note.className = "bd-blocked-banner";
            note.style.cssText = "display:flex;align-items:center;gap:12px;margin:0 0 12px;padding:10px 14px;border-radius:8px;border:1px solid #e53935;background:rgba(229,57,53,.14);font-size:13px;";
            let text;
            if (lk) text = '<b style="color:#e53935;">This booking has to be settled first.</b> ' + esc(lk.message);
            else if (pending) {
                text = '<b style="color:#e53935;">Room ' + esc(b.roomNumber) + ' is blocked.</b> '
                    + (b.kind === 'late_arrival' ? 'The reservation of ' + esc(b.guest) + ' (due ' + esc(b.due) + ') was not checked in. Check them in or cancel it first; this reservation cannot be checked in until then.'
                      : b.kind === 'noshow' ? 'The reservation of ' + esc(b.guest) + ' (arrival ' + esc(b.due) + ') was never checked in. Cancel it as a no-show first; this reservation cannot be checked in until then.'
                      : esc(b.guest) + ' is still checked in (check-out day was ' + esc(b.due) + '). This reservation cannot be checked in until they are checked out.');
            } else text = '<b style="color:#e53935;">Room ' + esc(b.roomNumber) + ' is blocked.</b> ' + esc(b.leave || b.message) + ' Edit, Move room, Extend, Reduce, Check-out and Payment are switched off until then.';
            note.innerHTML = '<i class="fas fa-ban" style="color:#e53935;font-size:18px;"></i><div style="flex:1">' + text + '</div>'
                + (b ? '<button type="button" class="btn btn-sm" style="background:#e53935;border:1px solid #e53935;color:#fff;font-weight:700;white-space:nowrap;">Open ' + esc(b.guest) + '</button>' : '');
            const open = note.querySelector("button");
            if (open) {
                // the blocking booking REPLACES this window (it used to open on top of it: two booking windows stacked)
                open.addEventListener("click", () => {
                    try {
                        if (window.bootstrap?.Modal) { const inst = bootstrap.Modal.getInstance(modal); if (inst) inst.hide(); }
                        setTimeout(() => { try { window.openRoomMenuModal(b.bookingId); } catch (e) { /* ignore */ } }, 350);
                    } catch (e) { /* ignore */ }
                });
            }
            body.insertBefore(note, body.firstChild);
        }).catch(() => { /* no notice */ });
    }
} catch (e) { console.warn("Room block notice failed:", e); }

// Load services and booking details after modal is shown
setTimeout(() => {
    loadServices(bookingId);
    loadExistingServicesForModal(bookingId);
    loadBookingDetails(bookingId);
    loadGuestDetails(bookingId);
    loadTransferHistory(bookingId, bookingId);
    updateRemarksButtonColor(bookingId);
    // Update initial complaint/request badge count
    try { loadComplaintRequests(bookingId); } catch(_){}
    
    // Initialize custom cost input state
    const customCostInput = document.getElementById(`service-cost-${bookingId}`);
    const customCostCheckbox = document.getElementById(`custom-cost-checkbox-${bookingId}`);
    if (customCostInput && customCostCheckbox) {
        customCostInput.style.display = 'none';
        customCostInput.disabled = true;
        customCostCheckbox.checked = false;
    }
        
        // Ensure grand total is calculated after all data is loaded
    setTimeout(() => {
        calculateTotalCost(bookingId);
        calculateBalance(bookingId, bookingId);
    }, 500);
}, 100);

// Clean up modal when hidden
if (modal) {
    modal.addEventListener('hidden.bs.modal', function () {
        // Remove the modal-specific styles
        const modalStyle = document.getElementById(`modal-light-theme-${bookingId}`);
        if (modalStyle) {
            modalStyle.remove();
        }
        modal.remove();
    });
}

} // End of createDynamicRoomModal function

// Function to show event info from calendar - REMOVED (duplicate with calendar_booking_data.js)
// Use window.showEventInfoModal from calendar module instead

// Function to trigger room transfer from Room Menu Modal
function triggerTransferFromMenu(roomId) {
    
    
    // Check if transfer modal exists
    const transferModal = document.getElementById("transferAvailableModal");
    if (!transferModal) {
        console.error("Transfer modal not found in DOM. Make sure the modal is included in the HTML.");
        return;
    }
    
    let currentRoom, checkInDate, checkOutDate, bookingId;
    
    // Try to find the room card first (dashboard context)
    const roomCard = document.querySelector(`[data-idno="${roomId}"]`);
    
    
    if (roomCard) {
        // Get room data from the card attributes (dashboard context)
        currentRoom = roomCard.getAttribute("data-idno");
        checkInDate = roomCard.getAttribute("data-checkin");
        checkOutDate = roomCard.getAttribute("data-checkout");
        bookingId = roomCard.getAttribute("data-booking-id");
        

    } else {
        // Try to get data from the currently open dynamic room modal (calendar context)
        const openModal = document.querySelector('.modal.show');
        if (openModal && openModal.id && openModal.id.startsWith('dynamicRoomModal_')) {
            const modalBookingId = openModal.id.replace('dynamicRoomModal_', '');
            const bookingIdInput = document.getElementById(`bookingID-${modalBookingId}`);
            
            if (bookingIdInput) {
                currentRoom = roomId;
                bookingId = modalBookingId;
                
                // Get dates from the hidden fields in the modal
                const checkinDateField = document.getElementById(`checkin-date-${modalBookingId}`);
                const checkoutDateField = document.getElementById(`checkout-date-${modalBookingId}`);
                
                if (checkinDateField && checkoutDateField) {
                    checkInDate = checkinDateField.value;
                    checkOutDate = checkoutDateField.value;
                } else {
                    // Fallback to current date if hidden fields not found
                    const today = new Date();
                    checkInDate = today.toISOString().split('T')[0];
                    checkOutDate = new Date(today.getTime() + (24 * 60 * 60 * 1000)).toISOString().split('T')[0];
                }
                
        
            } else {
                console.error("Could not find booking ID in modal");
                return;
            }
        } else {
            console.error("No room card found and no open modal found. Cannot proceed with transfer.");
            return;
        }
    }
    
    // Create a mock button object with the required data
    const mockButton = {
        closest: () => ({ 
            getAttribute: (attr) => {
                if (attr === 'data-idno') return currentRoom;
                if (attr === 'data-checkin') return checkInDate;
                if (attr === 'data-checkout') return checkOutDate;
                if (attr === 'data-booking-id') return bookingId;
                return null;
            }
        })
    };
    
    // Call the openTransferModal function directly
    if (typeof window.openTransferModal === 'function') {
        window.openTransferModal(mockButton);
    } else {
        console.error("openTransferModal function not found. Make sure the transfer modal is initialized.");
    }
}

// Load services from database
function loadServices(bookingId) {
const serviceSelect = document.getElementById(`extra-service-select-${bookingId}`);
if (!serviceSelect) return;

fetch('/booking/get-services')
    .then(response => response.json())
    .then(services => {
        serviceSelect.innerHTML = '<option value="" style="background-color: #2a3135; color: #e0e0e0;">Select a service</option>';
        // Early check-in (70) and Late check-in (87) are not picked here: the early check-in fee is charged
        // automatically when the guest really checks in before 3 PM. Late Check-out is what belongs in this list.
        const listed = services.filter((s) => ![70, 87].includes(parseInt(s.IDNo, 10)));
        if (!listed.some((s) => parseInt(s.IDNo, 10) === 72)) {
            listed.push({ IDNo: 72, SERVICE_NAME: 'Late Check-out', SERVICE_COST: 2000 });
        }
        listed.forEach(service => {
            const option = document.createElement('option');
            // Check if service requires manual cost (SERVICE_COST = 0 or specific service IDs)
            const requiresManualCost = parseFloat(service.SERVICE_COST) === 0 || 
                                      service.IDNo === 71 || // Upgrade service
                                      service.SERVICE_NAME?.toLowerCase() === 'upgrade';
            
            option.value = JSON.stringify({
                SERVICE_ID: service.IDNo,
                SERVICE_NAME: service.SERVICE_NAME,
                SERVICE_COST: service.SERVICE_COST,
                REQUIRES_MANUAL_COST: requiresManualCost
            });
            option.textContent = service.SERVICE_NAME;
            serviceSelect.appendChild(option);
        });
        
        // Add event listener for service selection change
        serviceSelect.addEventListener('change', function() {
            handleServiceSelectionChange(bookingId);
        });
    })
    .catch(error => {
        console.error('Error fetching services:', error);
        toastError('Error', 'Failed to load services. Please try again.');
    });
}

// Handle service selection change - auto-enable manual cost for services that require it
function handleServiceSelectionChange(bookingId) {
    const serviceSelect = document.getElementById(`extra-service-select-${bookingId}`);
    const customCostCheckbox = document.getElementById(`custom-cost-checkbox-${bookingId}`);
    const customCostInput = document.getElementById(`service-cost-${bookingId}`);
    const quantityInput = document.getElementById(`service-quantity-${bookingId}`);
    
    if (!serviceSelect || !serviceSelect.value) {
        // Reset if no service selected
        if (customCostCheckbox) customCostCheckbox.checked = false;
        if (customCostInput) {
            customCostInput.style.display = 'none';
            customCostInput.disabled = true;
            customCostInput.value = '';
        }
        if (quantityInput) {
            quantityInput.disabled = false;
            quantityInput.value = '1';
        }
        refreshServiceScope(bookingId);
        return;
    }
    
    try {
        const service = JSON.parse(serviceSelect.value);
        if (parseInt(service.SERVICE_ID, 10) === 72) {
            // Late Check-out has its own window (fee / free by policy), so no price or quantity here
            if (customCostInput) { customCostInput.style.display = 'none'; customCostInput.disabled = true; customCostInput.value = ''; }
            if (customCostCheckbox) customCostCheckbox.checked = false;
            if (quantityInput) { quantityInput.value = '1'; quantityInput.disabled = true; }
            const scopeSel = document.getElementById(`extra-service-scope-${bookingId}`);
            if (scopeSel) { scopeSel.value = 'this'; scopeSel.style.display = 'none'; }
            return;
        }
        if (quantityInput) quantityInput.disabled = false;
        const requiresManualCost = service.REQUIRES_MANUAL_COST || 
                                  parseFloat(service.SERVICE_COST) === 0 ||
                                  service.SERVICE_ID === 71 ||
                                  service.SERVICE_NAME?.toLowerCase() === 'upgrade';
        
        // Check if it's Upgrade service (disable quantity, set to 1)
        const isUpgrade = service.SERVICE_ID === 71 || 
                         service.SERVICE_NAME?.toLowerCase() === 'upgrade';
        
        if (isUpgrade && quantityInput) {
            // Disable quantity and set to 1 for Upgrade service
            quantityInput.disabled = true;
            quantityInput.value = '1';
            quantityInput.style.backgroundColor = '#e9ecef';
            quantityInput.style.cursor = 'not-allowed';
        } else if (quantityInput) {
            // Re-enable quantity for other services
            quantityInput.disabled = false;
            quantityInput.style.backgroundColor = '';
            quantityInput.style.cursor = '';
        }
        
        // Always show cost input field when a service is selected
        if (customCostInput) {
            customCostInput.style.display = 'block';
            
            // Pre-populate with service cost if available
            const serviceCost = parseFloat(service.SERVICE_COST) || 0;
            if (serviceCost > 0 && !requiresManualCost) {
                // Pre-fill with default service cost and make it read-only
                customCostInput.value = serviceCost;
                customCostInput.placeholder = `Default: ₱${serviceCost.toLocaleString()}`;
                customCostInput.style.borderColor = '';
                customCostInput.required = false;
                customCostInput.disabled = false; // default price is pre-filled but can be edited directly
                customCostInput.style.backgroundColor = '#ffffff';
                customCostInput.style.cursor = 'text';
            } else {
                // Clear for services that require manual cost
                customCostInput.value = '';
                customCostInput.placeholder = 'Enter cost';
                customCostInput.required = true;
                customCostInput.style.borderColor = '#ffc107';
                customCostInput.disabled = false; // Enable for manual entry
                customCostInput.style.backgroundColor = '#ffffff';
                customCostInput.style.cursor = 'text';
            }
        }
        
        // Handle manual cost checkbox
        if (requiresManualCost && customCostCheckbox) {
            // Auto-enable manual cost for services that require it
            customCostCheckbox.checked = true;
            if (customCostInput) {
                customCostInput.disabled = false;
                customCostInput.style.backgroundColor = '#ffffff';
                customCostInput.style.cursor = 'text';
                customCostInput.focus();
            }
        } else if (customCostCheckbox) {
            // The price box is always editable now (hidden Manual Cost stays on so the typed price is used)
            customCostCheckbox.checked = true;
        }
        refreshServiceScope(bookingId);
    } catch (error) {
        console.error('Error parsing service data:', error);
    }
}

// "This room / All rooms in group" - only shown for group bookings with more than one room.
const __groupRoomCountCache = {};
function refreshServiceScope(bookingId) {
    const sel = document.getElementById(`extra-service-scope-${bookingId}`);
    if (!sel) return;
    const serviceSelect = document.getElementById(`extra-service-select-${bookingId}`);
    const customChk = document.getElementById(`custom-service-checkbox-${bookingId}`);
    const active = !!((serviceSelect && serviceSelect.value) || (customChk && customChk.checked));
    const show = (rooms) => {
        const visible = active && rooms > 1;
        sel.style.display = visible ? 'inline-block' : 'none';
        if (!visible) sel.value = 'this';
    };
    if (!active) { show(0); return; }
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    if (realId in __groupRoomCountCache) { show(__groupRoomCountCache[realId]); return; }
    fetch(`/payments/group-breakdown/${realId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
            const n = d && d.isGroup && Array.isArray(d.bookings) ? d.bookings.length : 0;
            __groupRoomCountCache[realId] = n;
            show(n);
        })
        .catch(() => { __groupRoomCountCache[realId] = 0; show(0); });
}

// If "All rooms in group" was picked, add the same service (qty + price) to the group's other rooms too.
function applyServiceScope(bookingId, service) {
    const sel = document.getElementById(`extra-service-scope-${bookingId}`);
    if (!sel) return;
    setTimeout(() => refreshServiceScope(bookingId), 0); // the form resets right after this call
    if (sel.value !== 'all') return;
    sel.value = 'this';
    sel.style.display = 'none';
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    fetch('/booking/add-service-to-group-rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: realId, service })
    })
        .then((r) => r.json())
        .then((d) => {
            if (!d.success) throw new Error(d.error || 'Could not add to the other rooms.');
            toastSuccess('Success', `Also added to ${d.count} other room${d.count === 1 ? '' : 's'}.`);
        })
        .catch((e) => toastError('Error', e.message || 'Could not add to the other rooms.'));
}

// Load booking details
function loadBookingDetails(bookingId) {
const bookingIdInput = document.getElementById(`bookingID-${bookingId}`);
if (!bookingIdInput) {
    console.error('Booking ID input not found.');
    return;
}
const bookingIdValue = bookingIdInput.value;
if (!bookingIdValue) {
    console.error('Booking ID is missing.');
    return;
}



fetch(`/booking/booking_details/${bookingIdValue}`)
    .then(response => response.json())
    .then(async data => {

        
        if (!data) {
            console.error('No booking data received.');
            return;
        }

        if (data.BOOKING_CHANNEL) {
            updateBookingChannelLabel(bookingId, data.BOOKING_CHANNEL);
        }

        updateAgencyPayerDisplay(bookingId, data.BOOKING_CHANNEL, data.AGENCY_PAYER);
        updateStaySummaryFromBooking(bookingId, data);

        // Update Room Type
        if (data.ROOM_TYPE) {
            const roomTypeElement = document.getElementById(`room-type-${bookingId}`);
            if (roomTypeElement) roomTypeElement.textContent = data.ROOM_TYPE;
        }

        // Update Guest Type and Level - we'll fetch this separately
        // For now, show default values and fetch guest details
        const guestTypeElement = document.getElementById(`guest-type-${bookingId}`);
        const guestLevelElement = document.getElementById(`guest-level-${bookingId}`);
        
        if (guestTypeElement) guestTypeElement.textContent = 'Loading...';
        if (guestLevelElement) guestLevelElement.textContent = 'Loading...';
        
        // Fetch guest details if we have a customer ID
        if (data.CUSTOMER_ID) {
            loadGuestTypeAndLevel(data.CUSTOMER_ID, bookingId);
        } else {

            if (guestTypeElement) guestTypeElement.textContent = 'N/A';
            if (guestLevelElement) guestLevelElement.textContent = 'N/A';
        }

        // Debug: Log all available data fields


        // Display Remarks (if exists)
        console.log('📝 Booking Remarks Data:', data.REMARKS);
        console.log('📝 Full Booking Data:', data);
        console.log('📝 All Booking Data Keys:', Object.keys(data));
        
        const remarksSection = document.getElementById(`remarks-section-${bookingId}`);
        const remarksDisplay = document.getElementById(`remarks-display-${bookingId}`);
        if (remarksSection && remarksDisplay) {
            if (data.REMARKS && data.REMARKS.trim() !== '') {
                console.log('✅ Found remarks:', data.REMARKS);
                remarksDisplay.textContent = data.REMARKS;
                remarksSection.style.display = 'block';
            } else {
                console.log('❌ No remarks found or empty');
                remarksSection.style.display = 'none';
            }
        }

        // Update Room Rate
        let roomRate = parseFloat(data.ROOM_RATE) || 0;
        // a room of a one-bill group shows its own rate and cost (its saved row says ₱0, or the whole group)
        const group = await fetchGroupWindow(bookingId).catch(() => null);
        const ownRoom = group && group.own && !group.own.cancelled ? group.own : null;
        const roomRateElement = document.getElementById(`room-rate-${bookingId}`);
        if (roomRateElement) roomRateElement.textContent = `₱${roomRate.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
        if (ownRoom && roomRateElement && Number(group.details && group.details.ROOM_NIGHT_RATE) > 0) {
            roomRateElement.textContent = `₱${Number(group.details.ROOM_NIGHT_RATE).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
        }
        // One rate only: THIS room's own rate per night (billing ROOM_PRICE). The room charge on the bill is the same for a
        // single booking, but for a group's main room it covers every room - so the room's own rate is the one shown.
        const nightRate = parseFloat(data.ROOM_NIGHT_RATE);
        if (roomRateElement && Number.isFinite(nightRate) && nightRate > 0) {
            roomRateElement.textContent = `₱${nightRate.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
        }
        appendStayTimeBadge(`room-rate-${bookingId}`, contractedRateBadge(data.IS_CONTRACTED_RATE));

        // Total Days: original + extended
        let totalDays = parseInt(data.TOTAL_DAYS, 10) || 0;
        let extendedDays = parseInt(data.EXTENDED_DAYS, 10) || 0;

        let extendedText = extendedDays > 0
            ? ` <span class="text-muted">(Extended ${extendedDays} day${extendedDays > 1 ? 's' : ''})</span>`
            : '';

        const totalDaysElement = document.getElementById(`total-days-${bookingId}`);
        if (totalDaysElement) totalDaysElement.innerHTML = `${totalDays}${extendedText}`;

        // Total Room Cost
        let totalRoomCost = parseFloat(data.TOTAL_ROOM_COST) || 0;
        let formattedTotalRoomCost = totalRoomCost.toLocaleString('en-US', { minimumFractionDigits: 2 });
        let roomCost = parseFloat(data.ROOM_COST) || 0;
        let formattedRoomCost = roomCost.toLocaleString('en-US', { minimumFractionDigits: 2 });
        


        // Total Paid
        let totalPaid = parseFloat(data.TOTAL_PAID) || 0;
        let formattedPaidAmount = totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 });

        // Payment Status Badge (+ payment remark when fully paid)
        if (ownRoom) showOwnRoomInfo(bookingId, ownRoom, group.details);
        else updateRoomCostPaymentDisplay(bookingId, data.PAYMENT_STATUS, formattedRoomCost);
        
        // Add hidden field for room cost calculation
        const hiddenRoomCostField = document.getElementById(`hidden-room-cost-${bookingId}`);
        if (hiddenRoomCostField) {
            hiddenRoomCostField.value = roomCost.toString();
        } else {
            // Create hidden field if it doesn't exist
            const hiddenField = document.createElement('input');
            hiddenField.type = 'hidden';
            hiddenField.id = `hidden-room-cost-${bookingId}`;
            hiddenField.value = roomCost.toString();
            document.body.appendChild(hiddenField);
        }
        
        // Update hidden total room cost field for total calculation
        const hiddenTotalRoomCostField = document.getElementById(`hidden-total-room-cost-${bookingId}`);
        if (hiddenTotalRoomCostField) {
            hiddenTotalRoomCostField.value = totalRoomCost.toString();
    
        }

        // Grand Total, Paid and Balance are written by calculateBalance (below) from the whole bill: a room-only
        // stand-in here showed for a moment and then changed.

        // Delay to ensure UI elements are ready, then calculate totals
        setTimeout(() => {
            calculateTotalCost(bookingId);
            calculateBalance(bookingId, bookingIdValue);
        }, 300);
    })
    .catch(error => {
        console.error('Error fetching booking details:', error);
        toastError('Error', 'Failed to load booking details. Please try again.');
    });
}

// Load guest type and level from customer table
function loadGuestTypeAndLevel(customerId, bookingId) {
    // Fetch customer details from the guest/customer table
    fetch(`/guest/api/guests/${customerId}`)
        .then(response => response.json())
        .then(response => {
            // Check if response has data property (like other guest API responses)
            const customerData = response.data || response;
            
            // Check if we have valid customer data
            if (!customerData || !customerData.IDNo) {
                const guestTypeElement = document.getElementById(`guest-type-${bookingId}`);
                const guestLevelElement = document.getElementById(`guest-level-${bookingId}`);
                
                if (guestTypeElement) guestTypeElement.textContent = 'N/A';
                if (guestLevelElement) guestLevelElement.textContent = 'N/A';
                return;
            }
            
            // Use the actual names from the API response
            let guestType = customerData.TYPE_NAME || 'N/A';
            let guestLevel = customerData.LEVEL_NAME || 'N/A';
            
            // Update the display elements
            const guestTypeElement = document.getElementById(`guest-type-${bookingId}`);
            const guestLevelElement = document.getElementById(`guest-level-${bookingId}`);
            
            if (guestTypeElement) {
                guestTypeElement.textContent = guestType;
            }
            
            if (guestLevelElement) {
                guestLevelElement.textContent = guestLevel;
            }
        })
        .catch(error => {
            // Set fallback values on error
            const guestTypeElement = document.getElementById(`guest-type-${bookingId}`);
            const guestLevelElement = document.getElementById(`guest-level-${bookingId}`);
            
            if (guestTypeElement) guestTypeElement.textContent = 'N/A';
            if (guestLevelElement) guestLevelElement.textContent = 'N/A';
        });
}

// Load guest details
function loadGuestDetails(bookingId) {
const bookingIdInput = document.getElementById(`bookingID-${bookingId}`);
if (!bookingIdInput) {
    console.error('Booking ID input not found.');
    return;
}
const bookingIdValue = bookingIdInput.value;
if (!bookingIdValue) {
    console.error('Booking ID is missing.');
    return;
}



fetch(`/booking/get-booking-services/${bookingIdValue}`)
    .then(response => response.json())
    .then(response => {
        // Handle new response format: { success: true, data: [...] }
        const services = response.data || response;
        // NOTE:
        //  - Huwag nang galawin dito ang addedServicesMap.
        //  - loadExistingServicesForModal na ang naglo-load ng services papunta sa map at sa UI.
        //  - Dito, gagamitin lang natin ang services para sa ibang UI tasks (late checkout button, totals, etc.).

        // Check if late checkout service exists and update button
        updateLateCheckoutButton(bookingId, services);
        
        // Recalculate totals after loading services
        calculateTotalCost(bookingId);
    })
    .catch(error => {
        console.error('Error fetching guest details:', error);
        toastError('Error', 'Failed to load guest details. Please try again.');
    });
}

// Function to update late checkout button state
function updateLateCheckoutButton(bookingId, services) {
    const lateCheckoutBtn = document.getElementById(`lateCheckoutBtn-${bookingId}`);
    if (!lateCheckoutBtn) return;
    
    // First check if button was initially disabled due to checked out status (from data attribute)
    const isCheckedOutFromData = lateCheckoutBtn.getAttribute('data-checked-out') === 'true';
    
    // Also check if booking is checked out from room card
    const roomCard = document.querySelector(`[data-booking-id="${bookingId}"]`);
    const bookingStatus = roomCard ? roomCard.getAttribute('data-booking-status') : null;
    const isCheckedOutFromCard = bookingStatus === 'check-Out';
    
    // If checked out (from either source), keep button disabled
    const isCheckedOut = isCheckedOutFromData || isCheckedOutFromCard;
    if (isCheckedOut) {
        lateCheckoutBtn.disabled = true;
        lateCheckoutBtn.style.opacity = '0.6';
        lateCheckoutBtn.style.cursor = 'not-allowed';
        lateCheckoutBtn.style.pointerEvents = 'none';
        lateCheckoutBtn.setAttribute('aria-disabled', 'true');
        lateCheckoutBtn.setAttribute('tabindex', '-1');
        return;
    }
    
    // Check if service ID 72 (Late Checkout) exists in services
    const hasLateCheckout = services.some(service => service.SERVICE_ID === 72);
    
    if (hasLateCheckout) {
        // Disable button and change text
        lateCheckoutBtn.disabled = true;
        lateCheckoutBtn.textContent = 'Late C/O Applied';
        lateCheckoutBtn.setAttribute('title', 'Late Check-Out has already been applied');
    } else {
        // Keep button enabled
        lateCheckoutBtn.disabled = false;
        lateCheckoutBtn.textContent = 'Late C/O';
        lateCheckoutBtn.removeAttribute('title');
        lateCheckoutBtn.style.opacity = '1';
        lateCheckoutBtn.style.cursor = 'pointer';
        lateCheckoutBtn.style.pointerEvents = 'auto';
    }
}

// Load transfer history
// This function loads transfer logs from the dashboard endpoint
// Since both dashboard and calendar transfers use the same room_transfer_logs table,
// this should show all transfers regardless of how they were initiated
function loadTransferHistory(bookingId, currentBookingId) {
    if (!bookingId) {
        console.error('Booking ID is missing for transfer history.');
        return;
    }

    fetch(`/dashboard/transfer-logs/${bookingId}`)
        .then(response => response.json())
        .then(data => {
         
            
            const transferHistoryContainer = document.getElementById(`transfer-history-${bookingId}`);
            const timelineList = document.getElementById(`timeline-list-${bookingId}`);
            
            if (data.length > 0) {
                // Show transfer history section
                transferHistoryContainer.style.display = 'block';
                
                // Build a proper room progression timeline
                const roomProgression = [];
                
                // Add the original room (before any transfers)
                if (data.length > 0) {
                    // Get the first transfer's old room as the starting point
                    const firstTransfer = data[0];
                    roomProgression.push({
                        roomNumber: firstTransfer.OldRoomNumber,
                        date: firstTransfer.TRANSFER_DATE,
                        isCurrent: false,
                        description: 'Started in'
                    });
                }
                
                // Add each transfer destination
                data.forEach((log, index) => {
                    const isLast = index === data.length - 1;
                    roomProgression.push({
                        roomNumber: log.NewRoomNumber,
                        date: log.TRANSFER_DATE,
                        isCurrent: isLast,
                        description: isLast ? 'Currently occupied since' : 'Transferred to',
                        movedBy: log.MovedBy
                    });
                });
                
                
                // Render the timeline with proper room progression: the latest rooms first, Prev / Next past 5 rooms
                renderTransferTimeline(bookingId, roomProgression, timelineList);
            } else {
        
                // Hide transfer history section if no transfers
                transferHistoryContainer.style.display = 'none';
            }
        })
        .catch(error => {
            console.error('Error fetching transfer history:', error);
            // Hide transfer history section on error
            const transferHistoryContainer = document.getElementById(`transfer-history-${bookingId}`);
            if (transferHistoryContainer) {
                transferHistoryContainer.style.display = 'none';
            }
    });
}

// The Transfer History line: at most TL_PAGE rooms at a time (3 on a phone, where 5 would not fit). With more, Prev / Next move along the stay; it opens on the latest
// rooms (the room the guest is in now). The line draws itself, then the rooms appear one by one; a page change slides the rooms in
// from the side it came from.
const TL_PAGE = 5;
function renderTransferTimeline(bookingId, stops, list) {
    if (!list) return;
    const nav = document.getElementById(`timeline-nav-${bookingId}`);
    const track = list.parentElement;
    const fmt = (d) => new Date(d).toLocaleString('en-US', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true });
    const size = (window.matchMedia && window.matchMedia('(max-width: 600px)').matches) ? 3 : TL_PAGE;
    const last = Math.max(0, stops.length - size);
    let from = last;   // first room shown

    const draw = (dir) => {
        list.innerHTML = '';
        list.classList.remove('bd-tl-from-left', 'bd-tl-from-right');
        if (dir) list.classList.add(dir < 0 ? 'bd-tl-from-left' : 'bd-tl-from-right');
        stops.slice(from, from + size).forEach((room, i) => {
            const stop = document.createElement('div');
            stop.className = 'bd-tl-stop ' + (room.isCurrent ? 'current' : 'past');
            stop.style.setProperty('--i', i);
            const point = document.createElement('span');
            point.className = 'bd-tl-point';
            point.textContent = room.roomNumber;
            const text = document.createElement('p');
            text.className = 'bd-tl-text';
            text.append(room.description, document.createElement('br'), fmt(room.date));
            // which account made this move (transfers saved before this was recorded have no name)
            if (room.movedBy) {
                const by = document.createElement('span');
                by.className = 'bd-tl-by';
                by.textContent = `Moved by: ${room.movedBy}`;
                text.appendChild(by);
            }
            stop.append(point, text);
            list.appendChild(stop);
        });
        // more rooms before / after the ones shown: the line runs on past the edge
        track.classList.toggle('bd-tl-more-before', from > 0);
        track.classList.toggle('bd-tl-more-after', from < last);
        if (nav) {
            nav.hidden = stops.length <= size;
            nav.querySelector('.bd-tl-range').textContent = `${from + 1}–${Math.min(from + size, stops.length)} of ${stops.length} rooms`;
            nav.querySelector('[data-tl-step="-1"]').disabled = from === 0;
            nav.querySelector('[data-tl-step="1"]').disabled = from === last;
        }
    };

    if (nav) {
        nav.onclick = (e) => {
            const btn = e.target.closest('[data-tl-step]');
            if (!btn || btn.disabled) return;
            const step = Number(btn.getAttribute('data-tl-step'));
            const next = Math.min(last, Math.max(0, from + step * size));
            if (next === from) return;
            from = next;
            draw(step);
        };
    }
    // replay the opening animation (line, then the rooms) each time the history is shown
    track.classList.remove('bd-tl-play');
    void track.offsetWidth;
    track.classList.add('bd-tl-play');
    draw(0);
}

// Update the added services list
function calculateExtraServicesTotal(bookingId) {
    const roomServices = addedServicesMap[bookingId] || [];
    return roomServices.reduce((sum, service) => {
        if (service.HIDDEN_FOR_UI) return sum;
        // Legacy helper row only — billed "Extended Stay" rows should count
        if (service.SERVICE_NAME === 'Extended Day') return sum;

        const serviceCost = parseFloat(service.SERVICE_COST) || 0;
        const quantity = parseInt(service.QUANTITY, 10) || 0;

        if (!isNaN(serviceCost) && !isNaN(quantity)) {
            return sum + (serviceCost * quantity);
        }
        return sum;
    }, 0);
}

function updateExtraServicesTotalDisplay(bookingId) {
    const totalEl = document.getElementById(`extra-services-total-${bookingId}`);
    if (!totalEl) return;

    const total = calculateExtraServicesTotal(bookingId);
    totalEl.textContent = `₱${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function updateAddedServicesList(bookingId) {
const serviceList = document.getElementById(`added-services-list-${bookingId}`);
if (!serviceList) {
    return;
}

serviceList.innerHTML = '';

let roomServices = addedServicesMap[bookingId] || [];

if (roomServices.length === 0) {
    serviceList.style.display = 'none';
} else {
    serviceList.style.display = 'block';
    const freeBfShown = freeBreakfastShown(roomServices);

    roomServices.forEach((service, index) => {
        // Skip helper/pending entries that are not meant to be shown in the UI
        if (service.HIDDEN_FOR_UI) {
            return;
        }
        // Group extra-breakfast lines are summarised in ONE row (edited in a pop-up)
        if (isExtraBfService(service)) {
            return;
        }
        // Validate and ensure proper numeric values
        const serviceCost = parseFloat(service.SERVICE_COST) || 0;
        const quantity = parseInt(service.QUANTITY) || 0;
        
        // Check if service is Upgrade - display "-" instead of quantity
        const isUpgrade = service.SERVICE_ID === 71 || 
                         service.SERVICE_NAME?.toLowerCase() === 'upgrade';
        // A free breakfast line shows only the guests inside the room rate: the others are in the Extra Breakfast row below
        const shownQty = freeBfShown.has(service) ? freeBfShown.get(service) : quantity;
        if (freeBfShown.has(service) && shownQty <= 0) return;
        const quantityDisplay = isUpgrade ? '-' : shownQty;

        // Calculate total cost with validation
        const totalCost = serviceCost * quantity;
        
        // Check if calculation is valid
        // (the breakfast inside the room rate is not free and has no price of its own: nothing is shown for it)
        // an extra bed saved without a price shows no price
        const unpricedBed = !totalCost && /extra\s*bed/i.test(service.SERVICE_NAME || '');
        const costDisplay = (freeBfShown.has(service) || unpricedBed) ? ''
            : (isNaN(totalCost) || totalCost === 0)
            ? '<span class="badge bg-success">FREE</span>'
            : `₱${totalCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

        let statusDisplay;
        if (!isNaN(totalCost) && totalCost === 0) {
            statusDisplay = '';
        } else if (service.STATUS === 'unpaid') {
            statusDisplay = `<span class="badge bg-warning">UNPAID</span>`;
        } else if (service.STATUS === 'paid') {
            statusDisplay = `<span class="badge bg-success">PAID</span>`;
        } else {
            statusDisplay = `<span class="badge bg-secondary">${service.STATUS}</span>`;
        }

        // Allow deletion if unpaid OR if it's Late Checkout (SERVICE_ID = 72) even if paid
        const isLateCheckout = service.SERVICE_ID === 72;
        // every line can be removed; a paid one: its money becomes the guest's credit (a line paid from credit gives it back)
        const isDeletable = true;
        const deleteButtonTitle = isLateCheckout && service.STATUS === 'paid' 
            ? 'Remove Late Checkout (refund will be processed)' 
            : service.STATUS === 'paid' || service.STATUS === 'partial'
                ? 'Remove (what was paid becomes the guest\'s credit)'
                : 'Remove Order';
        // A room transfer line is part of the room price: it changes only by moving the room (the server refuses removing it)
        const transfer = service.TRANSFER || null;
        const deleteButton = transfer ? '' : isDeletable
            ? `<button class="btn btn-sm" onclick="removeService(${index}, '${bookingId}')" title="${deleteButtonTitle}" style="background-color: #f96332; border: none; border-radius: 50%; width: 28px; height: 28px; padding: 0; color: #fff; box-shadow: 0px 2px 8px rgba(249, 99, 50, 0.3); display: flex; align-items: center; justify-content: center; transition: all 0.2s ease;">
                <i class="fa fa-trash-alt" style="font-size: 10px;"></i>
               </button>`
            : `<button class="btn btn-sm" disabled title="Paid item cannot be removed" style="background-color: #6c757d; border: none; border-radius: 50%; width: 28px; height: 28px; padding: 0; color: #fff; opacity: 0.6; cursor: not-allowed; display: flex; align-items: center; justify-content: center;">
                <i class="fa fa-trash-alt" style="font-size: 10px;"></i>
               </button>`;

        // Group "Extra Breakfast" lines (one per room) can also be reduced by one at a time.
        const isExtraBfLine = service.SERVICE_ID === -1 && service.BS_ID && /^Extra Breakfast/i.test(service.SERVICE_NAME || '');
        const reduceButton = (isExtraBfLine && service.STATUS !== 'paid')
            ? `<button class="btn btn-sm" onclick="reduceExtraService(${index}, '${bookingId}')" title="Take 1 off" style="background-color: #ffc107; border: none; border-radius: 50%; width: 28px; height: 28px; padding: 0; color: #212529; font-weight: 700; line-height: 1; display: flex; align-items: center; justify-content: center;">&minus;</button>`
            : '';

        // A Pay button on each service that still has something to pay: ONLY that service is paid (the Payment button of the Guest Bill pays everything)
        const modalRoEl = document.getElementById(`dynamicRoomModal_${bookingId}`);
        const readOnlyModal = !!(modalRoEl && modalRoEl.classList.contains('room-modal-readonly'));
        const canPay = !readOnlyModal && service.BS_ID && !(totalCost === 0) && ['unpaid', 'partial'].includes(String(service.STATUS || 'unpaid').toLowerCase());
        const payButton = canPay
            ? `<button class="btn btn-sm" onclick="payService(${index}, '${bookingId}')" title="Pay this service only" style="background-color: #28a745; border: none; border-radius: 50%; width: 28px; height: 28px; padding: 0; color: #fff;">
                <i class="fas fa-coins" style="font-size: 11px;"></i>
               </button>`
            : '';

        // Under the name of a service that was paid (or partly paid): who took the payment, when, how, and the remarks if there are any
        let paidInfo = '';
        if (service.PAID_DT && ['paid', 'partial'].includes(String(service.STATUS || '').toLowerCase())) {
            const escT = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            const dt = new Date(service.PAID_DT);
            const when = isNaN(dt) ? '' : dt.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
            const how = service.PAID_METHOD ? (typeof formatPaymentMethodLabel === 'function' ? formatPaymentMethodLabel(service.PAID_METHOD) : String(service.PAID_METHOD).replace(/_/g, ' ')) : '';
            const part = String(service.STATUS).toLowerCase() === 'partial' ? `Paid ₱${(parseFloat(service.PAID_AMOUNT) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} so far` : 'Paid';
            paidInfo = `<div class="svc-paid-info" style="font-size: 0.72rem; line-height: 1.3; color: #6c757d; margin-top: 2px;">${part}${service.PAID_BY ? ' by <b>' + escT(service.PAID_BY) + '</b>' : ''}${when ? ' &middot; ' + escT(when) : ''}${how ? ' &middot; ' + escT(how) : ''}${service.PAID_REMARKS ? '<br><i>&ldquo;' + escT(service.PAID_REMARKS) + '&rdquo;</i>' : ''}</div>`;
        }

        // Under a room transfer line: the rooms, the price a night before and after, and when / who moved the guest
        let transferInfo = '';
        if (transfer) {
            const escT = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            const pm = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const sign = transfer.difference >= 0 ? '+' : '-';
            const dt = transfer.movedAt ? new Date(transfer.movedAt) : null;
            const when = dt && !isNaN(dt) ? dt.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
            const rates = transfer.oldRate != null && transfer.newRate != null
                ? `${pm(transfer.oldRate)}/night (room ${escT(transfer.fromRoom)}) &rarr; ${pm(transfer.newRate)}/night (room ${escT(transfer.toRoom)})<br>`
                : '';
            transferInfo = `<div class="svc-transfer-info" style="font-size: 0.72rem; line-height: 1.35; color: #6c757d; margin-top: 2px;">`
                + rates
                + `Difference: <b>${sign}${pm(Math.abs(transfer.perNight))}/night &times; ${transfer.nights} night${transfer.nights === 1 ? '' : 's'} = ${sign}${pm(Math.abs(transfer.difference))}</b>`
                + (when || transfer.movedBy ? `<br>Moved${transfer.movedBy ? ' by <b>' + escT(transfer.movedBy) + '</b>' : ''}${when ? ' &middot; ' + escT(when) : ''}` : '')
                + `<br><i>Part of the room price: changes only by moving the room</i></div>`;
        }

        const serviceRow = document.createElement('div');
        serviceRow.className = 'service-item mb-1';
        serviceRow.style.cssText = 'background: #ffffff; color: #333333; border: 1px solid #e9ecef; border-radius: 6px; padding: 8px; transition: all 0.2s ease; box-shadow: 0 1px 3px rgba(0,0,0,0.05);';
        
        // Add hover effect
        serviceRow.addEventListener('mouseenter', function() {
            this.style.transform = 'translateY(-2px)';
            this.style.boxShadow = '0 4px 8px rgba(0,0,0,0.1)';
        });
        serviceRow.addEventListener('mouseleave', function() {
            this.style.transform = 'translateY(0)';
            this.style.boxShadow = '0 2px 4px rgba(0,0,0,0.05)';
        });
        
        serviceRow.innerHTML = `
            <div class="row align-items-center">
                <div class="col-4">
                    <div class="d-flex flex-column">
                        <span style="font-weight: 600; color: #495057; font-size: 0.9rem;">${service.SERVICE_NAME || 'Unknown Service'}</span>
                        ${transferInfo}
                        ${paidInfo}
                    </div>
                </div>
                <div class="col-2 text-center">
                    <span style="font-weight: 600; color: #333333; font-size: 0.9rem;">${quantityDisplay}</span>
                </div>
                <div class="col-2 text-center">
                    <span style="font-weight: 600; color: #28a745; font-size: 0.9rem;">${costDisplay}</span>
                </div>
                <div class="col-2 text-center">
                    ${statusDisplay}
                </div>
                <div class="col-2 text-center">
                    <div class="d-flex gap-1 justify-content-center">${payButton}${reduceButton}${deleteButton}</div>
                </div>
            </div>
        `;
        serviceList.appendChild(serviceRow);
    });

    appendExtraBfSummaryRow(serviceList, bookingId, roomServices);
}

updateExtraServicesTotalDisplay(bookingId);

// Calculate total cost and balance
calculateTotalCost(bookingId);
const bookingIdInput = document.getElementById(`bookingID-${bookingId}`);
if (bookingIdInput) {
    const bookingIdValue = bookingIdInput.value;
    if (bookingIdValue) {
        calculateBalance(bookingId, bookingIdValue);
    } else {
        calculateBalance(bookingId, bookingId);
    }
} else {
    calculateBalance(bookingId, bookingId);
}
}

// Function to toggle custom service mode
function toggleCustomService(bookingId) {
    const customServiceCheckbox = document.getElementById(`custom-service-checkbox-${bookingId}`);
    const customServiceNameInput = document.getElementById(`custom-service-name-${bookingId}`);
    const serviceSelect = document.getElementById(`extra-service-select-${bookingId}`);
    const customCostCheckbox = document.getElementById(`custom-cost-checkbox-${bookingId}`);
    const serviceCostInput = document.getElementById(`service-cost-${bookingId}`);
    
    if (!customServiceCheckbox || !customServiceNameInput) {
        console.error(`❌ Custom service elements not found for booking ${bookingId}`);
        return;
    }
    
    if (customServiceCheckbox.checked) {
        // Enable custom service mode
        customServiceNameInput.style.display = 'block';
        customServiceNameInput.disabled = false;
        customServiceNameInput.required = true;
        customServiceNameInput.placeholder = 'Enter service name (required)';
        customServiceNameInput.style.borderColor = '#ffc107';
        
        // Disable service dropdown
        if (serviceSelect) {
            serviceSelect.disabled = true;
            serviceSelect.value = '';
        }
        
        // Auto-enable manual cost for custom services
        if (customCostCheckbox) {
            customCostCheckbox.checked = true;
            customCostCheckbox.disabled = true; // Prevent unchecking
        }
        if (serviceCostInput) {
            serviceCostInput.style.display = 'block';
            serviceCostInput.disabled = false;
            serviceCostInput.required = true;
            serviceCostInput.placeholder = 'Enter cost';
            serviceCostInput.style.borderColor = '#ffc107';
        }
        
        customServiceNameInput.focus();
    } else {
        // Disable custom service mode
        customServiceNameInput.style.display = 'none';
        customServiceNameInput.disabled = true;
        customServiceNameInput.required = false;
        customServiceNameInput.value = '';
        customServiceNameInput.style.borderColor = '';
        
        // Re-enable service dropdown
        if (serviceSelect) {
            serviceSelect.disabled = false;
        }
        
        // Re-enable manual cost checkbox
        if (customCostCheckbox) {
            customCostCheckbox.disabled = false;
        }
    }
    refreshServiceScope(bookingId);
}

// Function to toggle custom cost input for services
function toggleCustomCost(bookingId) {
    const customCostCheckbox = document.getElementById(`custom-cost-checkbox-${bookingId}`);
    const serviceCostInput = document.getElementById(`service-cost-${bookingId}`);
    const serviceSelect = document.getElementById(`extra-service-select-${bookingId}`);
    const customServiceCheckbox = document.getElementById(`custom-service-checkbox-${bookingId}`);
    
    if (!customCostCheckbox || !serviceCostInput) {
        console.error(`❌ Custom cost elements not found for booking ${bookingId}`);
        return;
    }
    
    // Don't allow unchecking if custom service mode is enabled
    if (customServiceCheckbox && customServiceCheckbox.checked) {
        if (!customCostCheckbox.checked) {
            toastWarning('Validation', 'Custom services require manual cost entry.');
            customCostCheckbox.checked = true;
        }
        return;
    }
    
    // Check if current service requires manual cost
    let requiresManualCost = false;
    if (serviceSelect && serviceSelect.value) {
        try {
            const service = JSON.parse(serviceSelect.value);
            requiresManualCost = service.REQUIRES_MANUAL_COST || 
                               parseFloat(service.SERVICE_COST) === 0 ||
                               service.SERVICE_ID === 71 ||
                               service.SERVICE_NAME?.toLowerCase() === 'upgrade';
        } catch (error) {
            console.error('Error parsing service data:', error);
        }
    }
    
    if (customCostCheckbox.checked) {
        // Manual cost mode - allow user to override default cost
        serviceCostInput.style.display = 'block';
        serviceCostInput.disabled = false;
        serviceCostInput.required = true;
        serviceCostInput.placeholder = 'Enter cost';
        serviceCostInput.style.borderColor = '#ffc107';
        serviceCostInput.style.backgroundColor = '#ffffff';
        serviceCostInput.style.cursor = 'text';
        serviceCostInput.focus();
    } else {
        // Prevent unchecking if service requires manual cost
        if (requiresManualCost) {
            toastWarning('Validation', 'This service requires manual cost entry. Please enter the cost amount.');
            customCostCheckbox.checked = true;
            return;
        }
        
        // Restore default service cost when unchecking manual cost and make it read-only
        if (serviceSelect && serviceSelect.value) {
            try {
                const service = JSON.parse(serviceSelect.value);
                const serviceCost = parseFloat(service.SERVICE_COST) || 0;
                if (serviceCost > 0) {
                    serviceCostInput.value = serviceCost;
                    serviceCostInput.placeholder = `Default: ₱${serviceCost.toLocaleString()}`;
                    serviceCostInput.style.borderColor = '';
                    serviceCostInput.required = false;
                    serviceCostInput.disabled = true; // Make read-only
                    serviceCostInput.style.backgroundColor = '#e9ecef'; // Gray background
                    serviceCostInput.style.cursor = 'not-allowed';
                } else {
                    serviceCostInput.value = '';
                    serviceCostInput.placeholder = 'Cost';
                    serviceCostInput.style.borderColor = '';
                    serviceCostInput.required = false;
                    serviceCostInput.disabled = true; // Make read-only
                    serviceCostInput.style.backgroundColor = '#e9ecef';
                    serviceCostInput.style.cursor = 'not-allowed';
                }
            } catch (e) {
                serviceCostInput.value = '';
                serviceCostInput.placeholder = 'Cost';
                serviceCostInput.style.borderColor = '';
                serviceCostInput.required = false;
                serviceCostInput.disabled = true; // Make read-only
                serviceCostInput.style.backgroundColor = '#e9ecef';
                serviceCostInput.style.cursor = 'not-allowed';
            }
        } else {
            serviceCostInput.value = '';
            serviceCostInput.placeholder = 'Cost';
            serviceCostInput.style.borderColor = '';
            serviceCostInput.required = false;
            serviceCostInput.disabled = true; // Make read-only
            serviceCostInput.style.backgroundColor = '#e9ecef';
            serviceCostInput.style.cursor = 'not-allowed';
        }
        
        // Keep input visible but disabled
        serviceCostInput.style.display = 'block';
    }
}

// Function to add extra services (local version)
function addServiceLocal(bookingId) {
    if (!bookingId) {
        console.error('❌ No bookingId provided to addServiceLocal');
        return;
    }
    
    // Check if booking is checked out - prevent adding services
    // First check button data attribute
    const addButton = document.querySelector(`button[onclick*="window.addService('${bookingId}')"]`);
    const isCheckedOutFromButton = addButton ? addButton.getAttribute('data-checked-out') === 'true' : false;
    
    // Also check room card
    const roomCard = document.querySelector(`[data-booking-id="${bookingId}"]`);
    const bookingStatus = roomCard ? roomCard.getAttribute('data-booking-status') : null;
    const isCheckedOutFromCard = bookingStatus === 'check-Out';
    
    const isCheckedOut = isCheckedOutFromButton || isCheckedOutFromCard;
    if (isCheckedOut) {
        toastError('Error', 'Cannot add services to a checked-out booking.');
        return;
    }
const serviceSelect = document.getElementById(`extra-service-select-${bookingId}`);
const selectedService = serviceSelect.value;
const quantityInput = document.getElementById(`service-quantity-${bookingId}`);
const customCostInput = document.getElementById(`service-cost-${bookingId}`);
const customCostCheckbox = document.getElementById(`custom-cost-checkbox-${bookingId}`);
const customServiceCheckbox = document.getElementById(`custom-service-checkbox-${bookingId}`);
const customServiceNameInput = document.getElementById(`custom-service-name-${bookingId}`);
const bookingIdInput = document.getElementById(`bookingID-${bookingId}`);

// Check if custom service mode is enabled
const isCustomService = customServiceCheckbox && customServiceCheckbox.checked;

// Late Check-out is applied through its own window (it sets the late check-out on the booking, not just a charge)
if (!isCustomService && selectedService) {
    try {
        const picked = JSON.parse(selectedService);
        if (parseInt(picked.SERVICE_ID, 10) === 72) {
            const already = (addedServicesMap[bookingId] || []).some((s) => parseInt(s.SERVICE_ID, 10) === 72);
            serviceSelect.value = '';
            if (quantityInput) { quantityInput.disabled = false; quantityInput.value = '1'; }
            handleServiceSelectionChange(bookingId);
            if (already) { toastWarning('Late Check-out', 'Late Check-out has already been applied to this booking.'); return; }
            const args = document.getElementById(`late-co-args-${bookingId}`);
            if (args && typeof window.openLateCheckoutModal === 'function') {
                window.openLateCheckoutModal(args.getAttribute('data-room-id'), args.getAttribute('data-checkout'), bookingId);
            } else {
                toastError('Error', 'Late Check-out is not available right now.');
            }
            return;
        }
    } catch (e) { /* not JSON: fall through to the normal flow */ }
}

if (isCustomService) {
    // Handle custom service
    const customServiceName = customServiceNameInput ? customServiceNameInput.value.trim() : '';
    const quantity = parseInt(quantityInput.value, 10);
    const customCost = parseFloat(customCostInput.value);
    
    // Validate custom service
    if (!customServiceName || customServiceName === '') {
        toastWarning('Validation', 'Please enter a custom service name!');
        if (customServiceNameInput) {
            customServiceNameInput.focus();
            customServiceNameInput.style.borderColor = '#dc3545';
            setTimeout(() => {
                if (customServiceNameInput) customServiceNameInput.style.borderColor = '#ffc107';
            }, 3000);
        }
        return;
    }
    
    // Validate quantity
    if (isNaN(quantity) || quantity <= 0) {
        toastWarning('Validation', 'Please enter a valid quantity (must be greater than 0)!');
        return;
    }
    
    // Validate cost
    if (isNaN(customCost) || customCost < 0) {
        toastWarning('Validation', 'Please enter a valid cost amount!');
        if (customCostInput) {
            customCostInput.focus();
            customCostInput.style.borderColor = '#dc3545';
            setTimeout(() => {
                if (customCostInput) customCostInput.style.borderColor = '#ffc107';
            }, 3000);
        }
        return;
    }
    
    if (!addedServicesMap[bookingId]) {
        addedServicesMap[bookingId] = [];
    }
    
    let roomServices = addedServicesMap[bookingId];
    
    // REQUIREMENT: Bawat ADD ng custom service ay hiwalay na row,
    // kahit same name at same cost pa.
    // Kaya hindi na tayo nagme-merge/combining dito.
    roomServices.push({
        SERVICE_ID: -1, // Use -1 for custom services
        SERVICE_NAME: customServiceName,
        SERVICE_COST: customCost,
        QUANTITY: quantity,
        STATUS: "unpaid",
        IS_CUSTOM: true, // Flag to identify custom services
        ALREADY_SAVED: false // Mark as new, not yet saved
    });
    
    // Refresh the list and recalc totals immediately for UI responsiveness
    updateAddedServicesList(bookingId);
    calculateTotalCost(bookingId);
    
    // Save the updated services to the backend and then update balance
    saveServices(bookingId, bookingId).then((result) => {
        // Update balance after successful save
        calculateBalance(bookingId, bookingId);
    }).catch((error) => {
        console.error('❌ Error saving services:', error);
        // Still update balance even if save fails, to show current state
        calculateBalance(bookingId, bookingId);
    });
    
    applyServiceScope(bookingId, { SERVICE_ID: -1, SERVICE_NAME: customServiceName, QUANTITY: quantity, CUSTOM_COST: customCost, IS_CUSTOM: true });

    // Reset the form
    customServiceNameInput.value = '';
    quantityInput.value = '1';
    customCostInput.value = '';
    customServiceCheckbox.checked = false;
    customServiceNameInput.style.display = 'none';
    customServiceNameInput.disabled = true;
    customServiceNameInput.required = false;
    customServiceNameInput.style.borderColor = '';
    if (serviceSelect) serviceSelect.disabled = false;
    if (customCostCheckbox) {
        customCostCheckbox.checked = false;
        customCostCheckbox.disabled = false;
    }
    customCostInput.style.display = 'none';
    customCostInput.disabled = true;
    customCostInput.required = false;
    customCostInput.style.borderColor = '';
    customCostInput.placeholder = 'Cost';
    
    // Show success message
    toastSuccess('Success', 'Custom service added successfully!');
    
} else if (selectedService) {
    const service = JSON.parse(selectedService);
    const quantity = parseInt(quantityInput.value, 10);
    
    // Validate quantity
    if (isNaN(quantity) || quantity <= 0) {
        toastWarning('Validation', 'Please enter a valid quantity (must be greater than 0)!');
        return;
    }

    if (!addedServicesMap[bookingId]) {
        addedServicesMap[bookingId] = [];
    }

    let roomServices = addedServicesMap[bookingId];
    
    // Check if service requires manual cost
    const requiresManualCost = service.REQUIRES_MANUAL_COST || 
                              parseFloat(service.SERVICE_COST) === 0 ||
                              service.SERVICE_ID === 71 ||
                              service.SERVICE_NAME?.toLowerCase() === 'upgrade';
    
    // Determine the service cost based on checkboxes
    let serviceCost;
    if (customCostCheckbox && customCostCheckbox.checked && customCostInput) {
        const customCost = parseFloat(customCostInput.value);
        if (isNaN(customCost) || customCost < 0) {
            toastWarning('Validation', 'Please enter a valid custom cost!');
            return;
        }
        serviceCost = customCost;
    } else {
        // Use default service cost from database
        serviceCost = parseFloat(service.SERVICE_COST);
        
        // Validate service cost
        if (isNaN(serviceCost) || serviceCost < 0) {
            toastError('Error', 'Invalid service cost from database. Please contact administrator.');
            return;
        }
        
        // If service requires manual cost but no custom cost entered
        if (requiresManualCost) {
            toastWarning('Validation', 'This service requires manual cost entry. Please enter the cost amount.');
            if (customCostInput) {
                customCostInput.focus();
                customCostInput.style.borderColor = '#dc3545';
                setTimeout(() => {
                    if (customCostInput) customCostInput.style.borderColor = '';
                }, 3000);
            }
            return;
        }
    }
    
    // Check for existing unpaid service with the SAME SERVICE_ID AND SAME COST
    // For custom services, also check by SERVICE_NAME
    const existingUnpaid = roomServices.find(s => {
        const sameId = s.SERVICE_ID === service.SERVICE_ID;
        const sameStatus = s.STATUS !== 'paid';
        const sameCost = Math.abs(parseFloat(s.SERVICE_COST) - serviceCost) < 0.01;
        // a saved per-night line (extra bed / breakfast) is handled by the server: newly added ones are sent on their own
        if (s.ALREADY_SAVED && /extra\s*(bed|breakfast)/i.test(s.SERVICE_NAME || '')) return false;

        // For custom services (SERVICE_ID = -1), also check by name
        if (service.SERVICE_ID === -1) {
            const sameName = s.SERVICE_NAME === service.SERVICE_NAME;
            return sameId && sameStatus && sameCost && sameName;
        }
        
        return sameId && sameStatus && sameCost;
    });
    
    
    if (existingUnpaid) {
        // Only combine if the costs are the same
        existingUnpaid.QUANTITY += quantity;
    } else {
        // Create a new service record if cost is different or service doesn't exist
        roomServices.push({
            SERVICE_ID: service.SERVICE_ID,
            SERVICE_NAME: service.SERVICE_NAME,
            SERVICE_COST: serviceCost,
            QUANTITY: quantity,
            STATUS: "unpaid",
            ALREADY_SAVED: false // Mark as new, not yet saved
        });
    }

    // Refresh the list and recalc totals immediately for UI responsiveness
    updateAddedServicesList(bookingId);
    calculateTotalCost(bookingId);

    // Save the updated services to the backend and then update balance
    saveServices(bookingId, bookingId).then((result) => {
        // Update balance after successful save
        calculateBalance(bookingId, bookingId);
    }).catch((error) => {
        console.error('❌ Error saving services:', error);
        // Still update balance even if save fails, to show current state
        calculateBalance(bookingId, bookingId);
    });

    applyServiceScope(bookingId, { SERVICE_ID: service.SERVICE_ID, SERVICE_NAME: service.SERVICE_NAME, QUANTITY: quantity, CUSTOM_COST: serviceCost });

    // Reset the dropdown and quantity
    serviceSelect.value = '';
    quantityInput.value = '1';
    customCostInput.value = '';
    customCostCheckbox.checked = false;
    customCostInput.style.display = 'none';
    customCostInput.disabled = true;
    customCostInput.required = false;
    customCostInput.style.borderColor = '';
    customCostInput.placeholder = 'Cost';

    // Show success message
    toastSuccess('Success', 'Service added successfully!');
} else {
    toastWarning('Validation', 'Please select a service before adding!');
}
}

// Save services to backend
function saveServices(bookingId, currentBookingId) {
return new Promise((resolve, reject) => {
let roomServices = addedServicesMap[bookingId];

if (!roomServices || roomServices.length === 0) {
    toastWarning('Info', 'No services added to save!');
        resolve();
    return;
}

// Group services by SERVICE_ID and STATUS to avoid duplication
const serviceMap = new Map();
const ignoredServiceIds = [-999, -101, -102];

roomServices.forEach(service => {
    if (service.STATUS === 'paid') return;
    if (ignoredServiceIds.includes(parseInt(service.SERVICE_ID))) return;
    // the server adds every extra bed / breakfast it receives (price x nights), so a saved one is not sent again
    if (service.ALREADY_SAVED && /extra\s*(bed|breakfast)/i.test(service.SERVICE_NAME || '')) return;

    // Skip custom services - they will be processed separately
    if (service.SERVICE_ID === -1 || service.IS_CUSTOM) return;
    
    // NOTE: Huwag i-skip ang regular services na ALREADY_SAVED dito.
    // Backend (saveBookingServices) na ang bahala mag-merge/update ng existing rows
    // base sa SERVICE_ID at cost. Kung i-skip natin dito, hindi mase-save ang bagong
    // quantity/cost changes para sa regular services.
    
    // Validate service cost and quantity
    const serviceCost = parseFloat(service.SERVICE_COST) || 0;
    const quantity = parseInt(service.QUANTITY) || 0;
    
    // Skip invalid services
    if (isNaN(serviceCost) || isNaN(quantity) || serviceCost < 0 || quantity < 0) {
        console.warn('Invalid service data:', service);
        return;
    }

    // Create a unique key that includes SERVICE_ID, STATUS, and COST to keep different cost services separate
    const key = `${service.SERVICE_ID}-${service.STATUS}-${serviceCost}`;
    const totalCost = serviceCost * quantity;


    if (!serviceMap.has(key)) {
        serviceMap.set(key, {
            SERVICE_ID: service.SERVICE_ID,
            QUANTITY: quantity,
            TOTAL_COST: totalCost,
            CUSTOM_COST: serviceCost // Send the actual service cost (custom or default)
        });
    } else {
        const existing = serviceMap.get(key);
        existing.QUANTITY += quantity;
        // Recalculate TOTAL_COST based on the combined quantity and service cost
        existing.TOTAL_COST = existing.QUANTITY * serviceCost;
        serviceMap.set(key, existing);
    }
});

// Handle custom services separately - only include NEW custom services that haven't been saved yet
// We'll check the database to see which custom services already exist
const customServices = roomServices.filter(service => 
    (service.SERVICE_ID === -1 || service.IS_CUSTOM) && 
    service.STATUS !== 'paid'
);

// Process custom services - create entries with SERVICE_ID = -1 and custom name
// Only add custom services that are truly new (not already in database)
customServices.forEach(service => {
    const serviceCost = parseFloat(service.SERVICE_COST) || 0;
    const quantity = parseInt(service.QUANTITY) || 0;
    
    if (isNaN(serviceCost) || isNaN(quantity) || serviceCost < 0 || quantity < 0) {
        console.warn('Invalid custom service data:', service);
        return;
    }
    
    // For custom services, use SERVICE_ID = -1 and include custom name
    // Only add if it's marked as new (not already saved)
    // We'll check if it has a flag indicating it's already been saved
    if (service.ALREADY_SAVED) {
        // Skip custom services that have already been saved to database
        return;
    }
    
    const key = `custom-${service.SERVICE_NAME}-${serviceCost}`;
    const totalCost = serviceCost * quantity;
    
    if (!serviceMap.has(key)) {
        serviceMap.set(key, {
            SERVICE_ID: -1, // Special ID for custom services
            SERVICE_NAME: service.SERVICE_NAME, // Store custom name
            QUANTITY: quantity,
            TOTAL_COST: totalCost,
            CUSTOM_COST: serviceCost,
            IS_CUSTOM: true
        });
    } else {
        const existing = serviceMap.get(key);
        existing.QUANTITY += quantity;
        existing.TOTAL_COST = existing.QUANTITY * serviceCost;
        serviceMap.set(key, existing);
    }
});

const servicesData = Array.from(serviceMap.values());


if (servicesData.length === 0) {
    toastInfo('Info', 'No new unpaid services to save.');
        resolve();
    return;
}
fetch('/booking/save-booking-services', {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json'
    },
    body: JSON.stringify({
        bookingId: bookingId,
        services: servicesData
    })
})
.then(response => response.json())
.then(data => {
    // Services saved successfully
    // Reload services from database to update addedServicesMap with fresh data
    // This prevents duplicate saves when adding new services
    if (data.success) {
        reloadRoomServicesFromDb(bookingId);
    }
    resolve(data);
})
.catch(error => {
        console.error('❌ Error saving services:', error);
    toastError('Error', 'Failed to save services. Please try again.');
        reject(error);
    });
});
}

// Remove service
// The Extra Services list of a booking, read again from the database (after a save or a removal: the statuses may have changed,
// e.g. a new service paid from the guest's credit, or a removed paid service giving that credit back).
function reloadRoomServicesFromDb(bookingId) {
        return fetch(`/booking/get-booking-services/${bookingId}`)
            .then(response => response.json())
            .then(response => {
                const services = response.data || response;
                // Clear and reload services to prevent duplicates
                if (!addedServicesMap[bookingId]) {
                    addedServicesMap[bookingId] = [];
                }
                // Clear existing services and reload from database
                addedServicesMap[bookingId] = [];
                
                services.forEach(service => {
                    const totalCost = parseFloat(service.TOTAL_COST) || 0;
                    const quantity = parseInt(service.QTY) || 0;
                    
                    let serviceCost = 0;
                    if (service.SERVICE_ID === -1 && service.SERVICE_COST) {
                        serviceCost = parseFloat(service.SERVICE_COST) || 0;
                    } else {
                        serviceCost = quantity > 0 ? totalCost / quantity : 0;
                    }
                    
                    if (quantity > 0 && !isNaN(serviceCost) && !isNaN(quantity) && serviceCost >= 0) {
                        addedServicesMap[bookingId].push({
                            SERVICE_ID: service.SERVICE_ID,
                            SERVICE_NAME: service.SERVICE_NAME,
                            SERVICE_COST: serviceCost,
                            QUANTITY: quantity,
                            STATUS: service.STATUS || "unpaid",
                            IS_CUSTOM: service.SERVICE_ID === -1,
                            BS_ID: service.BS_ID,
                            PAID_BY: service.PAID_BY, PAID_DT: service.PAID_DT, PAID_METHOD: service.PAID_METHOD, PAID_REMARKS: service.PAID_REMARKS, PAID_AMOUNT: service.PAID_AMOUNT, TRANSFER: service.TRANSFER || null,
                            ALREADY_SAVED: true // Mark as already saved to prevent duplicate saves
                        });
                    }
                });
                
                // Update the display
                updateAddedServicesList(bookingId);
            })
            .catch(err => {
                console.error('Error reloading services:', err);
            });
}

function removeService(index, bookingId, opts) {
const reopenExtraBf = !!(opts && opts.reopen);
let roomServices = addedServicesMap[bookingId];
const serviceToRemove = roomServices[index];
if (!serviceToRemove || !serviceToRemove.SERVICE_ID) {
    Swal.fire({
        icon: 'warning',
        title: 'Service not found.',
        confirmButtonText: 'OK'
    });
    return;
}

const removeFocusState = suspendBsFocusTrap();
Swal.fire({
    title: 'Remove Service',
    text: "Please provide a reason for removing this service:",
    input: 'text',
    inputPlaceholder: 'Enter reason for removal...',
    inputValidator: (value) => {
        if (!value || value.trim() === '') {
            return 'You need to provide a reason!';
        }
    },
    showCancelButton: true,
    confirmButtonText: 'Yes, remove it!',
    cancelButtonText: 'Cancel',
    icon: 'warning',
    allowOutsideClick: false,
    allowEscapeKey: false,
    focusConfirm: false,
    preConfirm: () => {
        const input = Swal.getInput();
        if (!input || !input.value || input.value.trim() === '') {
            Swal.showValidationMessage('You need to provide a reason!');
            return false;
        }
        return input.value;
    },
    didOpen: () => {
        setTimeout(() => {
            const input = Swal.getInput();
            if (input) {
                input.focus();
                input.select();
                // Prevent focus from going to other elements
                input.addEventListener('blur', (e) => {
                    e.preventDefault();
                    input.focus();
                });
            }
        }, 200);
    }
}).then((result) => {
    restoreCheckoutModalFocus(removeFocusState);
    if (!result.isConfirmed && reopenExtraBf) {
        openExtraBfPopup(bookingId);
    }
    if (result.isConfirmed) {
        const removalReason = result.value;
        const bookingIdInput = document.getElementById(`bookingID-${bookingId}`);
        const bookingIdValue = bookingIdInput ? bookingIdInput.value : null;
        const isExtension = serviceToRemove.SERVICE_NAME === 'Extended Day' || serviceToRemove.SERVICE_ID === -999;
        const isTransport = serviceToRemove.SERVICE_ID === -101 || serviceToRemove.SERVICE_ID === -102;

        fetch('/booking/remove-service', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                bookingId: bookingIdValue,
                serviceId: serviceToRemove.SERVICE_ID,
                bookingServiceId: serviceToRemove.BS_ID || null,
                isExtension: isExtension,
                isTransport: isTransport,
                removalReason: removalReason
            })
        })
        .then(response => response.json())
        .then(data => {
            if (!data || !data.success) {
                toastError('Error', (data && (data.error || data.message)) || 'Failed to remove the service.');
                if (reopenExtraBf) openExtraBfPopup(bookingId);
                return;
            }
            roomServices.splice(index, 1);
            updateAddedServicesList(bookingId);
            calculateTotalCost(bookingId);
            calculateBalance(bookingId, bookingIdValue);
            // statuses may have changed (credit given back / used for another line): read the list again
            reloadRoomServicesFromDb(bookingId);
            toastSuccess('Removed', (data.message && data.message !== 'Service removed successfully!') ? data.message : 'Service removed successfully!');
            if (reopenExtraBf) openExtraBfPopup(bookingId);
        })
        .catch(error => {
            console.error('Error removing service:', error);
            toastError('Error', 'Failed to remove the service. Please try again.');
            if (reopenExtraBf) openExtraBfPopup(bookingId);
        });
    }
});
}

// ---- The Payment button of the Guest Bill. A normal booking opens the usual billing / payment windows. A room of a group that shares one bill
// pays only ITSELF; the MAIN room chooses "this room only" or "the whole group" (the whole group = the usual payment window, as before).
window.bdPay = async function (bookingId) {
    if (window.__bdPayBusy) return;   // one click at a time (a double click would open the window twice)
    window.__bdPayBusy = true;
    try { await bdPayRun(bookingId); } finally { window.__bdPayBusy = false; }
};
async function bdPayRun(bookingId) {
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    let bill = null;
    try {
        const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 6000);   // a slow answer: the usual billing window opens
        bill = await (await fetch(`/booking/room-bill/${realId}?_=${Date.now()}`, { signal: ctl.signal })).json();
        clearTimeout(timer);
    } catch (e) { bill = null; }
    if (!bill || !bill.success || !bill.isMaster || !Array.isArray(bill.rooms) || bill.rooms.length < 2) return window.showBilling(bookingId);
    if (!bill.isMain) return window.bdPayRoom(bookingId, bill);
    const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const focusState = suspendBsFocusTrap();
    const res = await Swal.fire({
        title: 'What does the guest pay?',
        html: `<div style="text-align:left;font-size:.92rem;">
            <label style="display:flex;gap:10px;align-items:flex-start;padding:10px;border:1px solid #dee2e6;border-radius:8px;margin-bottom:8px;cursor:pointer;">
                <input type="radio" name="bdPayScope" value="room" checked style="margin-top:4px;">
                <span><b>This room only</b> (Room ${esc(bill.roomNo)})<br><small style="color:#6c757d;">Its room, extension and services</small></span>
                <b style="margin-left:auto;white-space:nowrap;">${money(bill.own.balance)}</b>
            </label>
            <label style="display:flex;gap:10px;align-items:flex-start;padding:10px;border:1px solid #dee2e6;border-radius:8px;cursor:pointer;">
                <input type="radio" name="bdPayScope" value="group" style="margin-top:4px;">
                <span><b>The whole group</b> (${bill.rooms.filter((x) => !x.cancelled).length} rooms)<br><small style="color:#6c757d;">Every room of ${esc(bill.groupName)}</small></span>
                <b style="margin-left:auto;white-space:nowrap;">${money(bill.group.balance)}</b>
            </label>
        </div>`,
        showCancelButton: true,
        confirmButtonText: 'Continue',
        confirmButtonColor: '#28a745',
        heightAuto: false,
        preConfirm: () => (document.querySelector('input[name="bdPayScope"]:checked') || {}).value || 'room'
    });
    restoreCheckoutModalFocus(focusState);
    if (!res.isConfirmed) return;
    if (res.value === 'group') return window.showBilling(bookingId);
    return window.bdPayRoom(bookingId, bill);
}

// Pay ONE room of the group: how much and how, nothing of the other rooms is touched.
window.bdPayRoom = async function (bookingId, bill) {
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    try {
        if (!bill) bill = await (await fetch(`/booking/room-bill/${realId}?_=${Date.now()}`)).json();
    } catch (e) { bill = null; }
    if (!bill || !bill.success || !bill.isMaster) return window.showBilling(bookingId);
    const o = bill.own;
    if (o.balance <= 0.004) { toastInfo('Info', `Room ${bill.roomNo} is fully paid.`); return; }
    const row = (label, x) => (x.total > 0 ? `<div style="display:flex;justify-content:space-between;"><span>${label}</span><span>${x.remaining > 0 ? money(x.remaining) : '<span style="color:#28a745;">Paid</span>'}</span></div>` : '');
    const focusState = suspendBsFocusTrap();
    const res = await Swal.fire({
        title: `Pay Room ${bill.roomNo}`,
        html: `<div style="text-align:left;font-size:.9rem;">
            <div style="padding:8px 10px;background:#f1f3f5;border-radius:6px;margin-bottom:8px;color:#343a40;">
                ${row('Room', o.room)}${row('Extension', o.extension)}${row('Services', o.services)}${row('Penalty', o.penalty)}
                <div style="display:flex;justify-content:space-between;border-top:1px solid #ced4da;margin-top:4px;padding-top:4px;"><b>To pay now</b><b>${money(o.balance)}</b></div>
            </div>
            <div style="font-size:.78rem;color:#6c757d;margin-bottom:6px;">Only this room is paid (the room first, then its extension and services).</div>
            <label style="font-size:.8rem;margin:0;">Amount</label>
            <input id="prAmount" type="number" class="swal2-input" style="margin:2px 0 8px;width:100%;" min="0.01" max="${o.balance}" step="0.01" value="${o.balance}">
            <label style="font-size:.8rem;margin:0;">Paid by</label>
            <select id="prMethod" class="swal2-select" style="margin:2px 0 8px;width:100%;">
                <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="credit_card">Credit card</option>
                <option value="korean_bank">Korean bank</option><option value="agoda">Agoda</option><option value="expedia">Expedia</option>
            </select>
            <label style="font-size:.8rem;margin:0;">Notes (optional)</label>
            <input id="prNotes" type="text" class="swal2-input" style="margin:2px 0 0;width:100%;" maxlength="200">
        </div>`,
        showCancelButton: true,
        confirmButtonText: 'Pay',
        confirmButtonColor: '#28a745',
        heightAuto: false,
        focusConfirm: false,
        preConfirm: () => {
            const amount = parseFloat(document.getElementById('prAmount').value);
            if (!(amount > 0)) { Swal.showValidationMessage('Enter the amount to pay.'); return false; }
            if (amount > o.balance + 0.005) { Swal.showValidationMessage('That is more than what is left (' + money(o.balance) + ').'); return false; }
            return { amount, method: document.getElementById('prMethod').value, notes: document.getElementById('prNotes').value.trim() };
        }
    });
    restoreCheckoutModalFocus(focusState);
    if (!res.isConfirmed) return;
    try {
        const r = await fetch('/booking/pay-room', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bookingId: realId, paymentAmount: res.value.amount, paymentMethod: res.value.method, paymentNotes: res.value.notes })
        });
        const j = await r.json();
        if (!r.ok || !j || !j.success) throw new Error((j && j.message) || 'Could not save the payment');
        await window.reloadServiceStatuses(bookingId);
        calculateBalance(bookingId, realId);
        try { if (typeof scheduleCalendarRefresh === 'function') scheduleCalendarRefresh(); } catch (e) { /* no-op */ }
        toastSuccess('Paid', `Room ${bill.roomNo}: ${money(j.paid)} received.` + (j.balance > 0 ? ` ${money(j.balance)} left.` : ''));
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Not paid', text: e.message, heightAuto: false });
    }
};

// The services of the window after a payment: status (paid / partial) and who took it, from the database.
window.reloadServiceStatuses = async function (bookingId) {
    try {
        const idInput = document.getElementById(`bookingID-${bookingId}`);
        const realId = idInput && idInput.value ? idInput.value : bookingId;
        const r = await fetch(`/booking/get-booking-services/${realId}?_=${Date.now()}`);
        const j = await r.json();
        const list = j.data || j;
        const byBs = {};
        (Array.isArray(list) ? list : []).forEach((x) => { if (x.BS_ID) byBs[x.BS_ID] = x; });
        (addedServicesMap[bookingId] || []).forEach((svc) => {
            const x = svc.BS_ID && byBs[svc.BS_ID];
            if (!x) return;
            svc.STATUS = x.STATUS || svc.STATUS;
            svc.PAID_BY = x.PAID_BY; svc.PAID_DT = x.PAID_DT; svc.PAID_METHOD = x.PAID_METHOD; svc.PAID_REMARKS = x.PAID_REMARKS; svc.PAID_AMOUNT = x.PAID_AMOUNT; svc.TRANSFER = x.TRANSFER || null;
        });
        updateAddedServicesList(bookingId);
    } catch (e) { /* the list keeps what it had */ }
};

// ---- Pay ONE extra service (the green coin on a service row): how it is paid and how much, nothing else on the bill is touched ----
window.payService = async function (index, bookingId) {
    const svc = (addedServicesMap[bookingId] || [])[index];
    if (!svc || !svc.BS_ID) { toastError('Error', 'This service has to be saved first.'); return; }
    const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let bal;
    try {
        const r = await fetch(`/booking/service-balance/${svc.BS_ID}?_=${Date.now()}`);
        bal = await r.json();
        if (!r.ok || !bal || !bal.success) throw new Error((bal && bal.message) || 'Could not read the balance');
    } catch (e) { toastError('Error', e.message); return; }
    if (bal.remaining <= 0) { toastInfo('Info', 'This service is already paid.'); svc.STATUS = 'paid'; updateAddedServicesList(bookingId); return; }
    const focusState = suspendBsFocusTrap();   // the room modal's focus trap would take the cursor away from the Notes / Amount boxes
    const res = await Swal.fire({
        title: 'Pay ' + esc(svc.SERVICE_NAME || 'service'),
        html: `<div style="text-align:left;font-size:.9rem;">
            <div style="margin-bottom:8px;">To pay now: <b>${money(bal.remaining)}</b>${bal.paid > 0 ? ` <span style="color:#6c757d;">(${money(bal.paid)} already paid of ${money(bal.total)})</span>` : ''}</div>
            <label style="font-size:.8rem;margin:0;">Amount</label>
            <input id="psAmount" type="number" class="swal2-input" style="margin:2px 0 8px;width:100%;" min="0.01" max="${bal.remaining}" step="0.01" value="${bal.remaining}">
            <label style="font-size:.8rem;margin:0;">Paid by</label>
            <select id="psMethod" class="swal2-select" style="margin:2px 0 8px;width:100%;">
                <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="credit_card">Credit card</option>
                <option value="korean_bank">Korean bank</option><option value="agoda">Agoda</option><option value="expedia">Expedia</option>
            </select>
            <label style="font-size:.8rem;margin:0;">Notes (optional)</label>
            <input id="psNotes" type="text" class="swal2-input" style="margin:2px 0 0;width:100%;" maxlength="200">
        </div>`,
        showCancelButton: true,
        confirmButtonText: 'Pay',
        confirmButtonColor: '#28a745',
        cancelButtonText: 'Cancel',
        heightAuto: false,
        focusConfirm: false,
        preConfirm: () => {
            const amount = parseFloat(document.getElementById('psAmount').value);
            if (!(amount > 0)) { Swal.showValidationMessage('Enter the amount to pay.'); return false; }
            if (amount > bal.remaining + 0.005) { Swal.showValidationMessage('That is more than what is left (' + money(bal.remaining) + ').'); return false; }
            return { amount, method: document.getElementById('psMethod').value, notes: document.getElementById('psNotes').value.trim() };
        }
    });
    restoreCheckoutModalFocus(focusState);
    if (!res.isConfirmed) return;
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    try {
        const r = await fetch('/booking/pay-service', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bookingId: realId, bookingServiceId: svc.BS_ID, paymentAmount: res.value.amount, paymentMethod: res.value.method, paymentNotes: res.value.notes })
        });
        const j = await r.json();
        if (!r.ok || !j || !j.success) throw new Error((j && j.message) || 'Could not save the payment');
        svc.STATUS = j.status;
        svc.PAID_BY = j.paidBy; svc.PAID_DT = j.paidAt; svc.PAID_METHOD = j.method; svc.PAID_REMARKS = j.notes; svc.PAID_AMOUNT = j.paidTotal;
        updateAddedServicesList(bookingId);
        calculateBalance(bookingId, realId);
        if (res.value.notes) updateRemarksButtonColor(bookingId);
        try { if (typeof scheduleCalendarRefresh === 'function') scheduleCalendarRefresh(); } catch (e) { /* no-op */ }
        toastSuccess('Paid', `${esc(svc.SERVICE_NAME || 'Service')}: ${money(j.paid)} received.` + (j.remaining > 0 ? ` ${money(j.remaining)} left.` : ''));
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Not paid', text: e.message, heightAuto: false });
    }
};

// ---- Group "Remove services" window (rooms + services, tick what to remove) ----
function groupServiceChipKey(name) {
    // "Extra Breakfast (Adult) · Room 312" -> one chip per service, across the rooms
    return String(name || '').replace(/\s*·\s*Room.*$/i, '').trim();
}

// Shows the "Remove services" button only for a group booking with more than one open room.
// "Main booking of group X · N rooms" / "Part of group X · N rooms" beside the action buttons (display only)
function fillGroupTag(bookingId) {
    const tag = document.getElementById(`bd-grouptag-${bookingId}`);
    if (!tag) return;
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    fetch(`/payments/group-breakdown/${realId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
            if (!d || !d.isGroup || !Array.isArray(d.bookings) || d.bookings.length < 2) { tag.style.display = 'none'; return; }
            const mainId = Math.min.apply(null, d.bookings.map((b) => parseInt(b.BOOKING_ID, 10)));
            const isMain = mainId === parseInt(realId, 10);
            const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            tag.innerHTML = (isMain ? 'Main booking of group' : 'Part of group') + ' <b>' + esc(d.groupName || '') + '</b> <span style="opacity:.7;">&middot; ' + d.bookings.length + ' rooms</span>';
            tag.style.display = 'inline-block';
        })
        .catch(() => { tag.style.display = 'none'; });
}

function refreshGroupRemoveButton(bookingId) {
    const btn = document.getElementById(`group-remove-btn-${bookingId}`);
    if (!btn) return;
    const modalEl = document.getElementById(`dynamicRoomModal_${bookingId}`);
    if (modalEl && modalEl.classList.contains('room-modal-readonly')) { btn.style.display = 'none'; return; }
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    const show = (n) => { btn.style.display = n > 1 ? 'inline-block' : 'none'; };
    if (realId in __groupRoomCountCache) { show(__groupRoomCountCache[realId]); return; }
    fetch(`/payments/group-breakdown/${realId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
            const n = d && d.isGroup && Array.isArray(d.bookings) ? d.bookings.length : 0;
            __groupRoomCountCache[realId] = n;
            show(n);
        })
        .catch(() => { __groupRoomCountCache[realId] = 0; show(0); });
}

async function openGroupRemoveDialog(bookingId, preselectPrefix) {
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    let data;
    try {
        const r = await fetch(`/booking/group-services/${realId}`);
        data = await r.json();
    } catch (e) { data = null; }
    if (!data || !data.success) { toastError('Error', 'Could not load the services.'); return; }
    if (!data.rooms.length) { toastInfo('Info', 'No room of this group has a service that can be removed.'); return; }

    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const money = (n) => '₱' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const all = data.rooms.flatMap((r) => r.lines.map((l) => ({ ...l, bookingId: r.bookingId })));
    const picked = new Set();
    if (preselectPrefix) all.filter((l) => String(l.name).indexOf(preselectPrefix) === 0).forEach((l) => picked.add(l.id));
    let filter = '';
    const isOn = (ids) => ids.length > 0 && ids.every((id) => picked.has(id));
    const chipOn = 'border:1px solid #e5484d;background:rgba(229,72,77,.12);color:#c0332f;';
    const chipOff = 'border:1px solid #ced4da;background:#fff;color:#495057;';
    // the rooms that match the search box (every chip / "Select all" works on these)
    const visibleRooms = () => {
        const f = filter.trim().toLowerCase();
        if (!f) return data.rooms;
        return data.rooms.filter((r) => String(r.roomNo).toLowerCase().indexOf(f) !== -1 || String(r.groupName || '').toLowerCase().indexOf(f) !== -1);
    };
    const visibleLines = () => visibleRooms().flatMap((r) => r.lines.map((l) => ({ ...l, bookingId: r.bookingId })));
    const keysOf = () => {
        const vl = visibleLines();
        return [...new Set(vl.map((l) => groupServiceChipKey(l.name)))].map((k) => {
            const mine = vl.filter((l) => groupServiceChipKey(l.name) === k);
            return { key: k, ids: mine.map((l) => l.id), rooms: new Set(mine.map((l) => l.bookingId)).size };
        });
    };

    const render = () => {
        const keys = keysOf();
        const vr = visibleRooms();
        const chips = keys.map((k, i) => `<button type="button" data-chip="${i}" aria-pressed="${isOn(k.ids)}" style="${isOn(k.ids) ? chipOn : chipOff}border-radius:6px;padding:3px 10px;font-size:12px;font-weight:500;margin:0 6px 6px 0;cursor:pointer;">${esc(k.key)} <span style="opacity:.7;font-weight:400;">· ${k.rooms} room${k.rooms === 1 ? '' : 's'}</span></button>`).join('');
        const rooms = vr.map((r, ri) => {
            const ids = r.lines.map((l) => l.id);
            const sum = r.lines.reduce((t, l) => t + l.total, 0);
            const lines = r.lines.map((l) => `<label style="display:flex;justify-content:space-between;gap:8px;margin:2px 0;color:#6c757d;cursor:pointer;"><span><input type="checkbox" data-line="${l.id}" ${picked.has(l.id) ? 'checked' : ''} style="margin-right:8px;">${esc(groupServiceChipKey(l.name))}${l.qty > 1 ? ` <small>×${l.qty}</small>` : ''}</span><span>${money(l.total)}</span></label>`).join('');
            return `<div style="padding:8px 12px;border-top:${ri ? '1px solid #e9ecef' : '0'};text-align:left;">
                <label style="font-weight:600;cursor:pointer;"><input type="checkbox" data-room="${r.bookingId}" ${isOn(ids) ? 'checked' : ''} style="margin-right:8px;">#${esc(r.roomNo)} <span style="font-weight:400;color:#868e96;">· ${r.lines.length} service${r.lines.length === 1 ? '' : 's'} · ${money(sum)}</span></label>
                <div style="padding-left:24px;">${lines}</div></div>`;
        }).join('');
        return `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <span style="font-size:11px;font-weight:600;letter-spacing:.06em;color:#868e96;text-transform:uppercase;">By service, in every room</span>
                <span style="font-size:12px;"><a href="#" data-act="all" style="margin-right:12px;">Select all</a><a href="#" data-act="clear">Clear</a></span>
            </div>
            <div style="text-align:left;margin-bottom:8px;">${chips || '<span style="color:#868e96;font-size:12px;">No room matches.</span>'}</div>
            <div style="max-height:40vh;overflow-y:auto;border:1px solid #e9ecef;border-radius:8px;font-size:13px;">${rooms}</div>`;
    };
    const summaryText = () => {
        if (!picked.size) return 'Tick what to remove';
        const sel = all.filter((l) => picked.has(l.id));
        const sum = sel.reduce((t, l) => t + l.total, 0);
        const roomsN = new Set(sel.map((l) => l.bookingId)).size;
        return `${picked.size} selected · ${roomsN} room${roomsN === 1 ? '' : 's'} · ${money(sum)}`;
    };

    const focusState = suspendBsFocusTrap();
    const result = await Swal.fire({
        title: 'Remove services',
        html: `<div style="font-size:12px;color:#868e96;margin:-6px 0 8px;">${esc(data.groupName || '')}</div>
               <input id="grpRemoveSearch" type="text" placeholder="Search room number..." style="width:100%;box-sizing:border-box;border:1px solid #ced4da;border-radius:6px;padding:5px 10px;font-size:13px;margin-bottom:8px;">
               <div id="grpRemoveRoot"></div>`,
        width: 680,
        input: 'text',
        inputPlaceholder: 'Reason for removing (required)',
        inputValidator: (v) => {
            if (!picked.size) return 'Tick at least one service to remove.';
            if (!v || !v.trim()) return 'You need to provide a reason!';
            return undefined;
        },
        footer: `<span id="grpRemoveSummary">${summaryText()}</span>`,
        showCancelButton: true,
        confirmButtonText: 'Remove',
        confirmButtonColor: '#e5484d',
        allowOutsideClick: false,
        showLoaderOnConfirm: true,
        didOpen: () => {
            const root = document.getElementById('grpRemoveRoot');
            const refresh = () => {
                root.innerHTML = render();
                const s = document.getElementById('grpRemoveSummary');
                if (s) s.textContent = summaryText();
            };
            const toggle = (ids, on) => ids.forEach((id) => (on ? picked.add(id) : picked.delete(id)));
            document.getElementById('grpRemoveSearch').addEventListener('input', (e) => { filter = e.target.value; refresh(); });
            root.addEventListener('click', (e) => {
                const chip = e.target.closest('[data-chip]');
                if (chip) { const k = keysOf()[parseInt(chip.getAttribute('data-chip'), 10)]; if (k) { toggle(k.ids, !isOn(k.ids)); refresh(); } return; }
                const act = e.target.closest('[data-act]');
                if (act) { e.preventDefault(); if (act.getAttribute('data-act') === 'all') toggle(visibleLines().map((l) => l.id), true); else picked.clear(); refresh(); }
            });
            root.addEventListener('change', (e) => {
                const line = e.target.closest('[data-line]');
                if (line) { toggle([parseInt(line.getAttribute('data-line'), 10)], line.checked); refresh(); return; }
                const room = e.target.closest('[data-room]');
                if (room) {
                    const r = data.rooms.find((x) => String(x.bookingId) === room.getAttribute('data-room'));
                    if (r) { toggle(r.lines.map((l) => l.id), room.checked); refresh(); }
                }
            });
            refresh();
        },
        preConfirm: async (reason) => {
            try {
                const r = await fetch('/booking/remove-group-services', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ bookingId: realId, ids: [...picked], reason })
                });
                const d = await r.json();
                if (!d.success) throw new Error(d.error || 'Could not remove the services.');
                return d;
            } catch (err) {
                Swal.showValidationMessage(err.message || 'Could not remove the services.');
                return false;
            }
        }
    });
    restoreCheckoutModalFocus(focusState);
    if (result.isConfirmed && result.value) {
        toastSuccess('Removed', `${result.value.removed} service${result.value.removed === 1 ? '' : 's'} removed (${money(result.value.amount)}).`);
        loadExistingServicesForModal(bookingId);
    }
}
window.openGroupRemoveDialog = openGroupRemoveDialog;

// ---- Group "Extra Breakfast" lines: one summary row in Extra Services + a pop-up table to edit ----
function isExtraBfService(service) {
    return !!(service && service.SERVICE_ID === -1 && service.BS_ID && /^Extra Breakfast/i.test(service.SERVICE_NAME || ''));
}

// Breakfasts inside the room rate: 2 in a room, 5 in a Pool Villa (the villa's 5 guests).
function includedBreakfastPerRoom() {
    return document.documentElement.getAttribute('data-property-pricing') === 'guest' ? 5 : 2;
}

// The saved free breakfast line counts EVERY guest on breakfast (the Breakfast List reads it), extras included. For the screen it
// is split: free = those guests less the Extra Breakfast lines, never more than what the rate includes. Returns line -> qty to show.
function freeBreakfastShown(roomServices) {
    const qtyOf = (s) => parseInt(s.QUANTITY, 10) || 0;
    const visible = roomServices.filter((s) => !s.HIDDEN_FOR_UI);
    const free = visible.filter((s) => /^Breakfast \((Adult|Kids?)\)$/i.test(s.SERVICE_NAME || '') && !(parseFloat(s.SERVICE_COST) || 0));
    const sum = (list, re) => list.filter((s) => re.test(s.SERVICE_NAME || '')).reduce((n, s) => n + qtyOf(s), 0);
    const extras = visible.filter(isExtraBfService);
    const adults = sum(free, /Adult/i), kids = sum(free, /Kid/i);
    const exAdults = sum(extras, /\(Adult\)/i), exKids = sum(extras, /\(Kid\)/i);
    const included = includedBreakfastPerRoom();
    // (a single booking keeps all its guests on the adult line, so extra kids come out of that line)
    let leftA = Math.min(included, Math.max(0, adults - exAdults - Math.max(0, exKids - kids)));
    let leftK = Math.min(included - leftA, Math.max(0, kids - exKids - Math.max(0, exAdults - adults)));
    const shown = new Map();
    free.forEach((s) => {
        const isAdult = /Adult/i.test(s.SERVICE_NAME);
        const q = Math.min(qtyOf(s), isAdult ? leftA : leftK);
        if (isAdult) leftA -= q; else leftK -= q;
        shown.set(s, q);
    });
    return shown;
}

// Trash button of the Extra Breakfast row: a group with several open rooms picks the rooms, otherwise this booking's own lines
async function openExtraBfRemove(bookingId) {
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    let data = null;
    try { data = await (await fetch(`/booking/group-services/${realId}`)).json(); } catch (e) { /* use this booking's lines */ }
    if (data && data.canGroup) openGroupRemoveDialog(bookingId, 'Extra Breakfast');
    else openExtraBfPopup(bookingId);
}
window.openExtraBfRemove = openExtraBfRemove;

// The single summary row shown in the Extra Services list (the per-room lines live in the pop-up).
function appendExtraBfSummaryRow(serviceList, bookingId, roomServices) {
    const lines = roomServices.filter(isExtraBfService);
    if (lines.length === 0) return;
    const guests = lines.reduce((s, l) => s + (parseInt(l.QUANTITY, 10) || 0), 0);
    const total = lines.reduce((s, l) => s + (parseFloat(l.SERVICE_COST) || 0) * (parseInt(l.QUANTITY, 10) || 0), 0);
    const countOf = (re) => lines.filter(l => re.test(l.SERVICE_NAME || '')).reduce((s, l) => s + (parseInt(l.QUANTITY, 10) || 0), 0);
    const adults = countOf(/\(Adult\)/i), kids = countOf(/\(Kid\)/i);
    const rooms = new Set(lines.map(l => (l.SERVICE_NAME || '').split('·')[1]).filter(Boolean)).size;
    const who = [adults ? `${adults} adult${adults === 1 ? '' : 's'}` : '', kids ? `${kids} kid${kids === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
    const detail = [who, rooms > 1 ? `${rooms} rooms` : ''].filter(Boolean).join(' · ');
    const anyUnpaid = lines.some(l => l.STATUS !== 'paid');
    const status = anyUnpaid ? '<span class="badge bg-warning">UNPAID</span>' : '<span class="badge bg-success">PAID</span>';
    const row = document.createElement('div');
    row.className = 'service-item mb-1';
    row.style.cssText = 'background: #ffffff; color: #333333; border: 1px solid #e9ecef; border-radius: 6px; padding: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.05);';
    row.innerHTML = `
        <div class="row align-items-center">
            <div class="col-4"><span style="font-weight: 600; color: #495057; font-size: 0.9rem;">Extra Breakfast <small class="text-muted">(${detail})</small></span></div>
            <div class="col-2 text-center"><span style="font-weight: 600; color: #333333; font-size: 0.9rem;">${guests}</span></div>
            <div class="col-2 text-center"><span style="font-weight: 600; color: #28a745; font-size: 0.9rem;">₱${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
            <div class="col-2 text-center">${status}</div>
            <div class="col-2 text-center">${anyUnpaid ? `<button class="btn btn-sm" onclick="openExtraBfRemove('${bookingId}')" title="Remove extra breakfast" style="background-color: #f96332; border: none; border-radius: 50%; width: 28px; height: 28px; padding: 0; color: #fff; box-shadow: 0px 2px 8px rgba(249, 99, 50, 0.3); display: inline-flex; align-items: center; justify-content: center;"><i class="fa fa-trash-alt" style="font-size: 10px;"></i></button>` : ''}</div>
        </div>`;
    serviceList.appendChild(row);
}

function openExtraBfPopup(bookingId) {
    const roomServices = addedServicesMap[bookingId] || [];
    const lines = roomServices.map((s, i) => ({ s, i })).filter(x => isExtraBfService(x.s));
    if (lines.length === 0) { if (window.Swal) Swal.close(); return; }
    const money = (n) => '₱' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const total = lines.reduce((s, x) => s + (parseFloat(x.s.SERVICE_COST) || 0) * (parseInt(x.s.QUANTITY, 10) || 0), 0);
    const btn = 'border:none;border-radius:50%;width:26px;height:26px;padding:0;line-height:1;display:inline-flex;align-items:center;justify-content:center;';
    const modalEl = document.getElementById('dynamicRoomModal_' + bookingId);
    const readonlyBf = !!(modalEl && modalEl.classList.contains('room-modal-readonly'));
    const rowsHtml = lines.map(({ s, i }) => {
        const m = (s.SERVICE_NAME || '').match(/Extra Breakfast \((Adult|Kid)\)(?:\s*·\s*Room\s*(.+))?$/i);
        const type = m ? m[1] : '';
        const room = m && m[2] ? `Room ${m[2]}` : 'This room';   // a single booking's line carries no room number
        const qty = parseInt(s.QUANTITY, 10) || 0;
        const amount = (parseFloat(s.SERVICE_COST) || 0) * qty;
        const paid = s.STATUS === 'paid';
        const actions = (readonlyBf || paid)
            ? (paid ? '<span class="badge bg-success">PAID</span>' : '')
            : `<button type="button" data-act="reduce" data-idx="${i}" title="Take 1 off" style="${btn}background:#ffc107;color:#212529;font-weight:700;">&minus;</button>
               <button type="button" data-act="remove" data-idx="${i}" title="Remove this room's extra" style="${btn}background:#f96332;color:#fff;"><i class="fa fa-trash-alt" style="font-size:10px;"></i></button>`;
        return `<tr>
            <td style="text-align:left;font-weight:600;">${room}</td>
            <td>${type}</td>
            <td>${qty}</td>
            <td style="color:#28a745;font-weight:600;">${money(amount)}</td>
            <td style="white-space:nowrap;">${actions}</td>
        </tr>`;
    }).join('');
    Swal.fire({
        title: 'Extra Breakfast',
        width: 620,
        html: `<div style="font-size:0.85rem;color:#6c757d;margin-bottom:6px;">${readonlyBf ?'Checked out · view only' : `Above ${includedBreakfastPerRoom()} per room · remove or take 1 off for a room with fewer guests`}</div>
            <div style="max-height:55vh;overflow-y:auto;">
              <table class="table table-sm align-middle" style="font-size:0.9rem;margin:0;text-align:center;">
                <thead><tr><th style="text-align:left;">Room</th><th>Type</th><th>Qty</th><th>Amount</th><th></th></tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
            <div style="text-align:right;margin-top:8px;font-weight:700;">Total: ${money(total)}</div>`,
        showConfirmButton: true,
        confirmButtonText: 'Close',
        didOpen: () => {
            Swal.getHtmlContainer().querySelectorAll('button[data-act]').forEach((el) => {
                el.addEventListener('click', () => {
                    const idx = parseInt(el.getAttribute('data-idx'), 10);
                    const act = el.getAttribute('data-act');
                    Swal.close();
                    // let the pop-up finish closing before the reason prompt opens
                    setTimeout(() => {
                        if (act === 'reduce') reduceExtraService(idx, bookingId, { reopen: true });
                        else removeService(idx, bookingId, { reopen: true });
                    }, 150);
                });
            });
        }
    });
}
window.openExtraBfPopup = openExtraBfPopup;

// The room modal's Bootstrap focus trap steals focus from a Swal prompt opened on top of it (typing is
// impossible). Same workaround as the checkout dialog: pause the trap, and restore it when the prompt closes.
function suspendBsFocusTrap() {
    const openBsModal = document.querySelector('.modal.show');
    let bsModalInstance = null;
    let prevFocusCfg = null;
    let focustrapDeactivated = false;
    if (openBsModal && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        try {
            bsModalInstance = bootstrap.Modal.getInstance(openBsModal);
            if (bsModalInstance && bsModalInstance._config) {
                prevFocusCfg = bsModalInstance._config.focus;
                bsModalInstance._config.focus = false;
            }
            openBsModal.setAttribute('data-bs-focus', 'false');
            if (bsModalInstance && bsModalInstance._focustrap && typeof bsModalInstance._focustrap.deactivate === 'function') {
                bsModalInstance._focustrap.deactivate();
                focustrapDeactivated = true;
            }
        } catch (e) { /* ignore */ }
    }
    return { openBsModal, bsModalInstance, prevFocusCfg, focustrapDeactivated };
}

// Take one off a group's "Extra Breakfast" line (that room has fewer guests than the group's extra count)
function reduceExtraService(index, bookingId, opts) {
    const reopen = !!(opts && opts.reopen);
    const roomServices = addedServicesMap[bookingId] || [];
    const svc = roomServices[index];
    if (!svc || !svc.BS_ID) {
        Swal.fire({ icon: 'warning', title: 'Service not found.', confirmButtonText: 'OK' });
        return;
    }
    const unit = parseFloat(svc.SERVICE_COST) || 0;
    const focusState = suspendBsFocusTrap();
    Swal.fire({
        title: 'Remove 1 extra breakfast',
        html: `${svc.SERVICE_NAME}<br>₱${unit.toLocaleString('en-US', { minimumFractionDigits: 2 })} will be taken off the bill.`,
        input: 'text',
        inputPlaceholder: 'Reason...',
        inputValidator: (value) => (!value || value.trim() === '') ? 'You need to provide a reason!' : undefined,
        showCancelButton: true,
        confirmButtonText: 'Remove 1',
        icon: 'question',
        allowOutsideClick: false,
        focusConfirm: false,
        didOpen: () => {
            setTimeout(() => { const input = Swal.getInput(); if (input) input.focus(); }, 100);
        }
    }).then((result) => {
        restoreCheckoutModalFocus(focusState);
        if (!result.isConfirmed) {
            if (reopen) openExtraBfPopup(bookingId);
            return;
        }
        const bookingIdInput = document.getElementById(`bookingID-${bookingId}`);
        const bookingIdValue = bookingIdInput ? bookingIdInput.value : bookingId;
        fetch('/booking/reduce-service', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bookingId: bookingIdValue, bookingServiceId: svc.BS_ID, reduceBy: 1, reason: result.value })
        })
        .then((response) => response.json())
        .then((data) => {
            if (!data.success) throw new Error(data.error || 'Could not remove.');
            if (data.qty <= 0) {
                roomServices.splice(index, 1);
            } else {
                svc.QUANTITY = data.qty;
            }
            updateAddedServicesList(bookingId);
            calculateTotalCost(bookingId);
            calculateBalance(bookingId, bookingIdValue);
            toastSuccess('Removed', '1 extra breakfast removed.');
            if (reopen) openExtraBfPopup(bookingId);
        })
        .catch((error) => {
            console.error('Error reducing service:', error);
            toastError('Error', error.message || 'Failed to remove. Please try again.');
            if (reopen) openExtraBfPopup(bookingId);
        });
    });
}
window.reduceExtraService = reduceExtraService;

// Calculate total cost
async function calculateTotalCost(bookingId) {
    // Get room cost from the hidden field first, then fallback to display element
    let roomCost = 0;
    const hiddenRoomCostField = document.getElementById(`hidden-room-cost-${bookingId}`);
    
    if (hiddenRoomCostField && hiddenRoomCostField.value) {
        roomCost = parseFloat(hiddenRoomCostField.value) || 0;
    } else {
        // Fallback to extracting from display element
        const roomCostElement = document.getElementById(`total-room-cost-${bookingId}`);
        if (roomCostElement) {
            const roomCostText = roomCostElement.textContent;
            const roomCostMatch = roomCostText.match(/₱([\d,]+\.?\d*)/);
            if (roomCostMatch) {
                roomCost = parseFloat(roomCostMatch[1].replace(/,/g, '')) || 0;
            }
        }
    }
    
    // Get late checkout charge
    let lateCheckoutChargeText = document.getElementById(`late-checkout-charge-${bookingId}`)?.textContent || '0';
    let lateCheckoutCharge = (lateCheckoutChargeText !== "Free" && lateCheckoutChargeText !== "")
        ? parseFloat(lateCheckoutChargeText.replace('₱', '').replace(/,/g, '')) || 0
        : 0;

    // Compute total extra services cost with validation
    let extraServicesCost = calculateExtraServicesTotal(bookingId);
    updateExtraServicesTotalDisplay(bookingId);

    // Get penalty amount from billing data
    let penaltyAmount = 0;
    let masterBillTotal = null; // main room of a one-bill group: the bill also carries the other rooms' services
    try {
        const billingResponse = await fetch(`/booking/get-billing/${bookingId}?_=${Date.now()}`);
        const billingData = await billingResponse.json();
        penaltyAmount = parseFloat(billingData.penaltyAmount) || 0;
        if (Array.isArray(billingData.masterRooms) && billingData.masterRooms.length) {
            masterBillTotal = parseFloat(billingData.subTotal);
        }
    } catch (error) {
        console.error('Error fetching penalty amount:', error);
    }

    // Ensure all values are valid numbers
    if (isNaN(roomCost)) roomCost = 0;
    if (isNaN(lateCheckoutCharge)) lateCheckoutCharge = 0;
    if (isNaN(extraServicesCost)) extraServicesCost = 0;
    if (isNaN(penaltyAmount)) penaltyAmount = 0;

    // Compute final grand total (including penalty)
    let grandTotal = roomCost + extraServicesCost + lateCheckoutCharge + penaltyAmount;

    // the main room of a group shows the whole group's bill, the same Grand Total as its Guest Bill
    if (Number.isFinite(masterBillTotal)) grandTotal = masterBillTotal;

    // Validate grand total
    if (isNaN(grandTotal)) grandTotal = 0;

    // Format grand total with currency format
    let formattedGrandTotal = grandTotal.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    // a room of a one-bill group that is not the main one gets its total from calculateBalance only
    const idField = document.getElementById(`bookingID-${bookingId}`);
    const groupInfo = await fetch(`/booking/group-summary/${idField && idField.value ? idField.value : bookingId}?_=${Date.now()}`).then((x) => x.json()).catch(() => null);
    if (isGroupMate({ d: groupInfo })) return;

    // Update Grand Total Display
    const grandTotalElement = document.getElementById(`grand-total-${bookingId}`);
    if (grandTotalElement) {
        grandTotalElement.innerHTML = `<span class="text-primary"><strong>₱${formattedGrandTotal}</strong></span>`;
    }
    
    // Debug logging

}

// Guest Bill card of the booking window (KGrand style): room, extensions, services, total, discount,
// every payment, total paid and what is still owed - from the billing + payments already fetched by
// calculateBalance(), so it always agrees with the Total / Paid / Balance bar below it.
function renderGuestBill(bookingId, d) {
    const box = document.getElementById(`guest-bill-lines-${bookingId}`);
    if (!box) return;
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const line = (label, amount, cls, attrs) => `<div class="gb-line ${cls || ''}" ${attrs || ''}><span class="gb-label">${label}</span><span class="gb-amt">${amount}</span></div>`;
    let items = Array.isArray(d.billingData && d.billingData.items) ? d.billingData.items : [];
    let html = '';

    const stat = (st) => {
        const k = String(st || '').toLowerCase();
        if (!k || k === 'penalty') return '';
        return ` <small class="gb-st gb-st-${k === 'paid' ? 'paid' : 'unpaid'}">${k === 'paid' ? 'Paid' : (k === 'partial' ? 'Partial' : 'Unpaid')}</small>`;
    };
    // A group's main booking carries the other rooms' services, tagged "... · Room 304" by the server.
    // Those are listed room by room (header: room, number of services, subtotal), like the "remove services" window.
    const roomTag = /(?:\s*·\s*)?\bRoom\s+(\S+)\s*$/i;
    // Breakfast, kept short: the free breakfast lines of a room ("Breakfast (Adult) 3 x 500 Free" + "Breakfast (Kids) 2 x 350 Free") become ONE line,
    // "Breakfast x 2  Free" (the 2 per room that are inside the room rate), and the extras above that ("Extra Breakfast (Adult) / (Kid)")
    // become ONE line "Extra breakfast - 1 adult, 2 kids" with their amount. A breakfast line that does carry a charge (older bookings) is left as it is.
    const extraBfByRoom = new Map(); // room number -> extra breakfast persons of that room
    (function () {
        const own = String((d.billingData && d.billingData.roomNumber) || '');
        items.forEach((it) => {
            const text = String(it.description || '');
            if (!/^Extra Breakfast \((Adult|Kids?)\)/i.test(text)) return;
            const t = text.match(roomTag);
            const room = t ? t[1] : own;
            extraBfByRoom.set(room, (extraBfByRoom.get(room) || 0) + (Number(it.qty) || 0));
        });
        const inclRe = /^Breakfast \((Adult|Kids?)\)$/i, extraRe = /^Extra Breakfast \((Adult|Kids?)\)( \(₱[\d,.]+ × \d+ nights?\))?$/i;
        const slot = new Map();
        const out = [];
        items.forEach((it, i) => {
            const desc0 = String(it.description || '');
            const tag = desc0.match(roomTag);
            const clean = tag ? desc0.replace(roomTag, '').trim() : desc0;
            const sub = parseFloat(it.subTotal) || 0;
            let kind = null;
            if (i > 0 && inclRe.test(clean) && sub === 0) kind = 'incl';
            else if (i > 0 && extraRe.test(clean)) kind = 'extra';
            if (!kind) { out.push(it); return; }
            const key = kind + '|' + (tag ? tag[1] : '');
            let syn = slot.get(key);
            if (!syn) {
                syn = { _bf: kind, _room: tag ? tag[1] : own, description: (kind === 'incl' ? 'Breakfast' : 'Extra breakfast') + (tag ? ' · Room ' + tag[1] : ''), qty: '-', basePrice: 0, subTotal: 0, status: '', _a: 0, _k: 0, _paid: true };
                slot.set(key, syn);
                out.push(syn);
            }
            const who = /adult/i.test(clean) ? '_a' : '_k';
            syn[who] += Number(it.qty) || 0;
            syn.subTotal += sub;
            const perNight = /× (\d+) nights?\)/.exec(desc0);
            if (perNight) syn._nights = Math.max(syn._nights || 0, Number(perNight[1]));
            if (String(it.status || '').toLowerCase() !== 'paid') syn._paid = false;
        });
        items = out;
    })();
    const isService = (it, i) => i > 0 && (it.status !== 'penalty' || roomTag.test(String(it.description || ''))) && (!/\(Extended\)$/i.test(String(it.description || '')) || roomTag.test(String(it.description || '')));
    const masterRooms = Array.isArray(d.billingData && d.billingData.masterRooms) ? d.billingData.masterRooms : [];
    const grouped = masterRooms.length > 0 || items.some((it, i) => isService(it, i) && roomTag.test(String(it.description || '')));
    const byRoom = new Map();
    const ownRoom = String((d.billingData && d.billingData.roomNumber) || '');

    const itemLine = (it, i, cleanDesc, indent) => { // indent: the room number of a grouped service, or false
        const sub = parseFloat(it.subTotal) || 0;
        const base = parseFloat(it.basePrice) || 0;
        const hasQty = it.qty !== '-' && it.qty != null && Number(it.qty) > 0;
        const n = hasQty ? Number(it.qty) : 1;
        const desc = cleanDesc != null ? cleanDesc : String(it.description || '');
        if (it.status === 'penalty') return line(`${esc(desc || 'Cancellation Fee')} <small>· Penalty</small>`, money(sub), indent ? 'gb-child gb-penalty' : 'gb-penalty', indent ? `data-gb-room="${esc(indent)}"` : '');
        if (it._bf) {
            const cls = indent ? 'gb-child' : '';
            const attr = indent ? `data-gb-room="${esc(indent)}"` : '';
            if (it._bf === 'incl') {
                // the saved line counts every guest: the room's extra breakfasts are taken out (same figure as Extra Services)
                const inRate = (it._a || 0) + (it._k || 0) - (extraBfByRoom.get(it._room) || 0);
                const included = Math.max(0, Math.min(includedBreakfastPerRoom(), inRate));
                return line(`Breakfast × ${included}`, '', cls, attr);   // part of the room rate: no price of its own
            }
            const parts = [];
            if (it._a) parts.push(`${it._a} adult${it._a === 1 ? '' : 's'}`);
            if (it._k) parts.push(`${it._k} kid${it._k === 1 ? '' : 's'}`);
            if (it._nights) parts.push(`× ${it._nights} night${it._nights === 1 ? '' : 's'}`);
            return line(`Extra breakfast <small>· ${parts.join(', ')}</small>${stat(it._paid ? 'paid' : 'unpaid')}`, money(it.subTotal), cls, attr);
        }
        if (it._roomRow) return line(`Room (${n} × ${money(base)}) <small>· ${esc(it.roomType || '')}</small>`, money(sub), indent ? 'gb-child' : '', indent ? `data-gb-room="${esc(indent)}"` : '');
        if (i === 0) {
            // A group's main room: the first line carries every room, so show only this room's share here.
            const mateSum = masterRooms.reduce((t, m) => t + m.price * m.nights, 0);
            if (mateSum > 0) {
                const own = Math.max(0, sub - mateSum);
                return line(`Room (${n} × ${money(n ? own / n : own)}) <small>· ${esc(desc)}</small>${stat(it.status)}`, money(own));
            }
            return line(`Room (${n} × ${money(base)}) <small>· ${esc(desc)}</small>${stat(it.status)}`, money(sub));
        }
        if (/\(Extended\)$/i.test(desc)) return line(`Extended stay (${n} × ${money(base)})${stat(it.status)}`, money(sub));
        if (it.transfer) {
            // a room transfer: the price a night before / after and how many nights, not "2 × ₱100.00"
            const t = it.transfer;
            const sign = t.difference >= 0 ? '+' : '-';
            const detail = (t.oldRate != null && t.newRate != null ? `${money(t.oldRate)} → ${money(t.newRate)} / night · ` : '')
                + `${sign}${money(Math.abs(t.perNight))} × ${t.nights} night${t.nights === 1 ? '' : 's'}`;
            return line(`Room transfer ${esc(t.fromRoom)} → ${esc(t.toRoom)} <small>· ${detail}</small>${stat(it.status)}`, money(sub), indent ? 'gb-child' : '', indent ? `data-gb-room="${esc(indent)}"` : '');
        }
        return line(`${esc(desc || 'Service')}${hasQty ? ` <small>· ${n} × ${money(base)}</small>` : ''}${Number(it.subTotal) === 0 ? ' <small class="gb-st gb-st-paid">Free</small>' : stat(it.status)}`, money(sub), indent ? 'gb-child' : '', indent ? `data-gb-room="${esc(indent)}"` : '');
    };

    const mateRoomSum = masterRooms.reduce((t, m) => t + m.price * m.nights, 0);
    let ownHtml = '';
    let ownSum = 0;
    const roomTypeName = (items[0] && String(items[0].description || '')) || '';
    items.forEach((it, i) => {
        if (grouped && isService(it, i) && !(masterRooms.length && !roomTag.test(String(it.description || '')))) {
            const desc = String(it.description || '');
            const m = desc.match(roomTag);
            const room = m ? m[1] : ownRoom;
            if (!byRoom.has(room)) byRoom.set(room, []);
            byRoom.get(room).push([it, i, m ? desc.replace(roomTag, '').trim() : desc]);
        } else {
            const own = (i === 0 && mateRoomSum > 0) ? Math.max(0, (parseFloat(it.subTotal) || 0) - mateRoomSum) : (parseFloat(it.subTotal) || 0);
            ownSum += own;
            ownHtml += itemLine(it, i, null, masterRooms.length ? (ownRoom || '-') : false);
        }
    });
    // Extended nights released by an early check-out: shown crossed out, not counted.
    const voided = Array.isArray(d.billingData && d.billingData.voidedExtensions) ? d.billingData.voidedExtensions : [];
    const voidLine = (v, indent) => line(`<s>Extended stay (${v.qty} × ${money(v.cost)})</s> <small class="gb-st gb-st-void">Not stayed</small>`, `<s>${money(v.qty * v.cost)}</s>`, `gb-void${indent ? ' gb-child' : ''}`, indent ? `data-gb-room="${esc(indent)}"` : '');
    voided.filter((v) => v.isOwn).forEach((v) => { ownHtml += voidLine(v, masterRooms.length ? (ownRoom || '-') : false); });
    // One-bill group: list the rooms one by one (this room first), each with its own night(s), extension and services.
    masterRooms.forEach((m) => {
        const key = String(m.roomNo);
        if (!byRoom.has(key)) byRoom.set(key, []);
        voided.filter((v) => !v.isOwn && String(v.roomNo) === key).forEach((v) => byRoom.get(key).push([{ _void: v }, 1, '']));
        byRoom.get(key).unshift([{ _roomRow: true, basePrice: m.price, qty: m.nights, subTotal: m.price * m.nights, roomType: roomTypeName }, 1, 'Room']);
    });
    // The main room's own services that the server tags with its room number ("... · Room 405", e.g. its extra breakfast) belong to the
    // main room block: one "Room #405" header with everything of that room, not a second "Room #405" header below it.
    const ownTagged = masterRooms.length ? (byRoom.get(ownRoom) || []).filter((r) => !r[0]._roomRow && !r[0]._void) : [];
    const ownTaggedSum = ownTagged.reduce((t2, r) => t2 + (parseFloat(r[0].subTotal) || 0), 0);
    const ownTaggedHtml = ownTagged.map((r) => itemLine(r[0], r[1], r[2], ownRoom || '-')).join('');
    if (masterRooms.length) {
        html += line(`<i class="fas fa-chevron-down gb-chev"></i> <b>Room #${esc(ownRoom)}</b> <small>· main room</small>`, money(ownSum + ownTaggedSum), 'gb-roomhead gb-room-main', `data-gb-head="${esc(ownRoom || '-')}" onclick="window.toggleGuestBillRoom('${bookingId}', this.getAttribute('data-gb-head'))" style="cursor:pointer;"`) + ownHtml + ownTaggedHtml;
    } else {
        html += ownHtml;
    }
    if (grouped) {
        const rooms = [...byRoom.keys()].sort((a, b) => (a === ownRoom ? -1 : b === ownRoom ? 1 : parseInt(a, 10) - parseInt(b, 10)));
        rooms.forEach((room) => {
            if (masterRooms.length && room === ownRoom && ownTagged.length) {
                // the main room's tagged lines are already inside its main block (above); only anything else of it still goes here
                const rest = byRoom.get(room).filter((r) => r[0]._roomRow || r[0]._void);
                if (!rest.length) return;
            }
            const rows = (masterRooms.length && room === ownRoom && ownTagged.length) ? byRoom.get(room).filter((r) => r[0]._roomRow || r[0]._void) : byRoom.get(room);
            const sum = rows.reduce((t, r) => t + (r[0]._void ? 0 : (parseFloat(r[0].subTotal) || 0)), 0);
            const extra = rows.filter((r) => !r[0]._roomRow && !r[0]._void).length;
            html += line(`<i class="fas fa-chevron-down gb-chev"></i> <b>Room #${esc(room)}</b> <small>· ${masterRooms.length ? (extra ? `room + ${extra} extra${extra === 1 ? '' : 's'}` : 'room only') : `${rows.length} service${rows.length === 1 ? '' : 's'}`}</small>`, money(sum), 'gb-roomhead gb-room-mate', `data-gb-head="${esc(room || ownRoom || '-')}" onclick="window.toggleGuestBillRoom('${bookingId}', this.getAttribute('data-gb-head'))" style="cursor:pointer;"`);
            rows.forEach((r) => { html += r[0]._void ? voidLine(r[0]._void, room || ownRoom || '-') : itemLine(r[0], r[1], r[2], room || ownRoom || '-'); });
        });
    }

    html += masterRooms.length
        ? line('GRAND TOTAL <small>· all rooms</small>', money(d.grossTotal), 'gb-total gb-grand')
        : line('Total', money(d.grossTotal), 'gb-total');
    if (d.discountAmount > 0) {
        html += line(`Discount${d.discountRemarks ? ` <small>· ${esc(d.discountRemarks)}</small>` : ''}`, '-' + money(d.discountAmount), 'gb-neg');
    }
    if (d.reservationFee > 0) {
        html += line('Reservation fee (deducted)', '-' + money(d.reservationFee), 'gb-neg');
    }

    const skip = ['reservation_fee', 'discount', 'security_deposit', 'security_deposit_refund'];
    const pays = (Array.isArray(d.paymentsData) ? d.paymentsData : [])
        .filter((p) => !skip.includes(p.PAYMENT_TYPE))
        .slice()
        .sort((a, b) => new Date(a.PAYMENT_DATE) - new Date(b.PAYMENT_DATE) || (a.IDNo - b.IDNo));
    // Credit left unpaid at check-out is ONE amount for the booking (or the whole group), however many bill items it was split over:
    // the credit rows made together (same minute, same note) are shown as a single line.
    const merged = [];
    const creditAt = new Map();
    pays.forEach((p) => {
        if (!isUnsettledCredit(p)) { merged.push(p); return; }
        const when = p.PAYMENT_DATE ? String(p.PAYMENT_DATE).slice(0, 16) : '';
        const key = when + '|' + String(p.REMARKS || '');
        if (creditAt.has(key)) {
            const first = creditAt.get(key);
            first.AMOUNT_PAID = (parseFloat(first.AMOUNT_PAID) || 0) + (parseFloat(p.AMOUNT_PAID) || 0);
        } else {
            const copy = Object.assign({}, p, { PAYMENT_TYPE: '', ROOM_NUMBER: null });
            creditAt.set(key, copy);
            merged.push(copy);
        }
    });
    merged.forEach((p) => {
        const amt = parseFloat(p.AMOUNT_PAID) || 0;
        const dt = p.PAYMENT_DATE ? new Date(p.PAYMENT_DATE) : null;
        const when = dt && !isNaN(dt)
            ? dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
            : '';
        // Guest credit used for a service (helpers/applyGuestCredit.js): two rows (+ on the service, - off the room side) that
        // move money already paid - one line here, saying where it went. It does not change Total paid.
        if (String(p.PAYMENT_METHOD || '').toLowerCase() === 'guest_credit') {
            if (amt < 0) return;
            html += line(`Guest credit used<small>${when ? ' · ' + esc(when) : ''}${p.NAME ? ' · ' + esc(p.NAME) : ''}</small>`
                + (p.REMARKS ? `<div class="gb-note">${esc(p.REMARKS)}</div>` : ''), '↪ ' + money(amt), 'gb-credit-move');
            return;
        }
        const isRefund = p.PAYMENT_TYPE === 'refund' || amt < 0;
        const onCredit = isUnsettledCredit(p);
        const label = `${isRefund ? 'Refund' : (onCredit ? 'Credit (not paid yet)' : 'Payment')}${!onCredit && p.PAYMENT_METHOD ? ' · ' + esc(p.PAYMENT_METHOD) : ''}`
            + `${p.ROOM_NUMBER && String(p.BOOKING_ID) !== String(d.bookingId) ? ' · Room ' + esc(p.ROOM_NUMBER) : ''}`
            + `<small>${p.PAYMENT_TYPE ? ' · ' + esc(String(p.PAYMENT_TYPE).replace(/_/g, ' ')) : ''}${p.SERVICE_NAME ? ' · ' + esc(p.SERVICE_NAME) : ''}${when ? ' · ' + esc(when) : ''}${p.NAME ? ' · ' + esc(p.NAME) : ''}</small>`
            + (p.SERVICE_NAME && Number(p.SERVICE_ACTIVE) === 0 ? `<div class="gb-note">${esc(p.SERVICE_NAME)} was removed: this money is now the guest's credit</div>` : '')
            + (p.REMARKS ? `<div class="gb-note">${isRefund ? 'Reason: ' : 'Note: '}${esc(p.REMARKS)}</div>` : '');
        html += line(label, onCredit ? money(Math.abs(amt)) : ((isRefund ? '' : '-') + money(Math.abs(amt)).replace(/^/, isRefund ? '+' : '')), onCredit ? 'gb-penalty' : (isRefund ? 'gb-neg' : 'gb-pay'));
    });

    if (pays.length) html += line('Total paid', money(d.totalPaid));

    const left = d.netBalance - d.totalPaid;
    if (left > 0.005) html += line('Balance still owed', money(left), 'gb-state owed');
    else if (left < -0.005) html += line('Refund due to the guest', money(-left), 'gb-state refund');
    else html += line('Fully paid', '✓', 'gb-state paid');

    box.innerHTML = html;
    if (grouped) markGuestBillGroup(bookingId);
    applyGuestBillRooms(bookingId);
    applyMateRoomLine(bookingId);
    applyGuestBillPayButton(bookingId, d, left);
}
window.renderGuestBill = renderGuestBill;

// The "+ Payment" button of the Guest Bill is greyed out once the guest is checked out - EXCEPT when something is still owed:
// the guest can still settle it. If what is owed is credit (left unpaid at check-out) the button settles that credit;
// anything else owed opens the normal billing / payment window.
function applyGuestBillPayButton(bookingId, d, left) {
    try {
        const btn = document.querySelector(`#guest-bill-${bookingId} .gb-btn-pay`);
        if (!btn || btn.style.display === 'none') return;
        if (btn.getAttribute('data-orig-disabled') == null) btn.setAttribute('data-orig-disabled', btn.disabled ? '1' : '0');
        if (btn.getAttribute('data-orig-html') == null) btn.setAttribute('data-orig-html', btn.innerHTML);
        if (btn.getAttribute('data-orig-onclick') == null) btn.setAttribute('data-orig-onclick', btn.getAttribute('onclick') || '');
        const cancelled = !!(d.billingData && d.billingData.isCancelled);
        const credit = (Array.isArray(d.paymentsData) ? d.paymentsData : []).filter((p) => isUnsettledCredit(p));
        const creditSum = credit.reduce((sum, p) => sum + (parseFloat(p.AMOUNT_PAID) || 0), 0);
        const owed = left > 0.005 || creditSum > 0.005;
        if (cancelled || !owed) {
            // back to how the page built it
            if (btn.getAttribute('data-bd-enabled') === '1') {
                btn.innerHTML = btn.getAttribute('data-orig-html');
                btn.setAttribute('onclick', btn.getAttribute('data-orig-onclick'));
                btn.removeAttribute('data-bd-enabled');
            }
            if (btn.getAttribute('data-orig-disabled') === '1') { btn.disabled = true; btn.setAttribute('aria-disabled', 'true'); btn.style.opacity = '0.6'; btn.style.pointerEvents = 'none'; btn.style.cursor = 'not-allowed'; }
            return;
        }
        btn.disabled = false;
        btn.removeAttribute('aria-disabled');
        btn.removeAttribute('tabindex');
        btn.style.opacity = '1';
        btn.style.pointerEvents = '';
        btn.style.cursor = '';
        btn.setAttribute('data-bd-enabled', '1');
        if (creditSum > 0.005) {
            window.__bdCreditToSettle = window.__bdCreditToSettle || {};
            window.__bdCreditToSettle[bookingId] = { amount: creditSum, ids: credit.map((p) => p.IDNo), note: credit[0] && credit[0].REMARKS || '' };
            btn.innerHTML = '<i class="fas fa-hand-holding-usd me-1"></i>Settle credit';
            btn.setAttribute('onclick', `window.bdSettleCredit('${bookingId}')`);
            btn.title = 'The guest pays the credit that was left at check-out';
        } else {
            btn.innerHTML = btn.getAttribute('data-orig-html');
            btn.setAttribute('onclick', btn.getAttribute('data-orig-onclick'));
        }
    } catch (e) { /* the button just stays as it was */ }
}

// The guest pays (all or part of) the credit left at check-out, in the normal Payment window.
// The money counts as received NOW (today's shift, the real method), see creditModel.payCredit.
window.bdSettleCredit = async function (bookingId) {
    const c = (window.__bdCreditToSettle || {})[bookingId];
    const modalEl = document.getElementById('modal-payment');
    if (!c || !c.ids.length) return;
    if (!modalEl || typeof bootstrap === 'undefined') return window.bdSettleCreditQuick(bookingId);
    const idInput = document.getElementById(`bookingID-${bookingId}`);
    const realId = idInput && idInput.value ? idInput.value : bookingId;
    const hidden = document.getElementById('hiddenBookingId');
    if (hidden) hidden.value = realId;
    const bidInput = document.getElementById('bookingID');
    if (bidInput) bidInput.value = realId;
    if (window.PaymentDepositSection) window.PaymentDepositSection.hide();
    const roomNo = (document.getElementById(`room-number-${bookingId}`) || {}).textContent || '';
    if (hidden) hidden.dataset.roomNumber = roomNo;
    if (typeof updatePaymentSummaryCard === 'function') {
        updatePaymentSummaryCard(c.amount, { roomNumber: roomNo });
    } else {
        const amountInput = document.getElementById('paymentAmountInput');
        if (amountInput) amountInput.value = c.amount;
    }
    window.__creditSettleIds = null; // all of the credit of this booking / group
    modalEl.dataset.skipPaymentStep = 'false';
    modalEl.dataset.creditSettlement = '1';
    if (typeof $ !== 'undefined') $(modalEl).find('.payment-amount-group, .payment-method-group, .payment-details-section').show();
    const refresh = async () => {
        delete window.__bdCreditToSettle[bookingId];
        await calculateBalance(bookingId, realId);
        try { if (typeof scheduleCalendarRefresh === 'function') scheduleCalendarRefresh(); } catch (e) { /* no-op */ }
    };
    window.onPaymentConfirmed = function onCreditPaid() { refresh(); };
    const onHidden = function () {
        modalEl.removeEventListener('hidden.bs.modal', onHidden);
        delete modalEl.dataset.creditSettlement;
        if (window.onPaymentConfirmed === onCreditPaidRef) window.onPaymentConfirmed = null;
    };
    const onCreditPaidRef = window.onPaymentConfirmed;
    modalEl.addEventListener('hidden.bs.modal', onHidden);
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
};

// Quick fallback (no Payment window on the page): marks the credit entries as settled, same as on the Credit page.
window.bdSettleCreditQuick = async function (bookingId) {
    const c = (window.__bdCreditToSettle || {})[bookingId];
    if (!c || !c.ids.length) return;
    const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const r = await Swal.fire({
        icon: 'question',
        title: 'Settle credit',
        html: `<p style="margin-bottom:6px;">The guest pays <b>${money(c.amount)}</b> now.</p>${c.note ? `<p style="font-size:.85rem;color:#6c757d;">${String(c.note).replace(/[<>&]/g, '')}</p>` : ''}`,
        showCancelButton: true,
        confirmButtonText: 'Yes, it is paid',
        cancelButtonText: 'Cancel',
        confirmButtonColor: '#5b8435',
        heightAuto: false
    });
    if (!r.isConfirmed) return;
    try {
        const res = await fetch('/credit/settle-selected', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentIds: c.ids }) });
        const j = await res.json();
        if (!res.ok || !j || !j.success) throw new Error((j && j.message) || 'Could not settle the credit');
        try { if (typeof toastSuccess === 'function') toastSuccess('Credit', `${money(c.amount)} settled.`); } catch (e) { /* no-op */ }
        delete window.__bdCreditToSettle[bookingId];
        const idInput = document.getElementById(`bookingID-${bookingId}`);
        await calculateBalance(bookingId, idInput && idInput.value ? idInput.value : bookingId);
        try { if (typeof scheduleCalendarRefresh === 'function') scheduleCalendarRefresh(); } catch (e) { /* no-op */ }
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Not settled', text: e.message, heightAuto: false });
    }
};

// A room that is not the main booking of a one-bill group has no room charge of its own (the main carries it), so its bill
// would start at "Room 1 x P0.00". Show the room's own night(s) at its nightly rate instead, and count them in its Total.
function applyMateRoomLine(bookingId) {
    const mate = (window.__gbMate || {})[bookingId];
    const box = document.getElementById(`guest-bill-lines-${bookingId}`);
    if (!mate || !box || !(mate.rate > 0) || !(mate.nights > 0)) return;
    const first = box.querySelector('.gb-line');
    const total = box.querySelector('.gb-line.gb-total');
    if (!first || !total || first.hasAttribute('data-mate-room')) return;
    const money = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const amt = mate.rate * mate.nights;
    const label = first.querySelector('.gb-label');
    const firstAmt = first.querySelector('.gb-amt');
    const isRoomLine = label && /^\s*Room\s*\(/i.test(label.textContent || '') && firstAmt && /^₱0\.00$/.test((firstAmt.textContent || '').trim());
    if (isRoomLine) {
        label.innerHTML = `Room (${mate.nights} × ${money(mate.rate)}) <small>· ${mate.type || ''}</small>`;
        firstAmt.textContent = money(amt);
    } else {
        first.insertAdjacentHTML('beforebegin', `<div class="gb-line" data-mate-room="1"><span class="gb-label">Room (${mate.nights} × ${money(mate.rate)}) <small>· ${mate.type || ''}</small></span><span class="gb-amt">${money(amt)}</span></div>`);
    }
    first.setAttribute('data-mate-room', '1');
    const totAmt = total.querySelector('.gb-amt');
    const cur = parseFloat(String(totAmt.textContent).replace(/[^0-9.\-]/g, '')) || 0;
    totAmt.textContent = money(cur + amt);
}
window.applyMateRoomLine = applyMateRoomLine;

// Collapse / expand: the whole bill (only Total and what is owed stay), or one room's services of a group.
// The state is kept per booking window, so it survives the bill being redrawn after a payment or a new service.
window.__gbCollapsedRooms = window.__gbCollapsedRooms || {};
// Only a group booking gets the collapse (a single booking is always shown in full). It starts collapsed, once.
function markGuestBillGroup(bookingId) {
    const card = document.getElementById(`guest-bill-${bookingId}`);
    if (!card || card.hasAttribute("data-gb-group")) return;
    card.setAttribute("data-gb-group", "1");
    card.classList.add("gb-collapsed");
    const icon = card.querySelector(".gb-toggle i");
    if (icon) icon.className = "fas fa-chevron-down";
}
window.markGuestBillGroup = markGuestBillGroup;
function applyGuestBillRooms(bookingId) {
    const box = document.getElementById(`guest-bill-lines-${bookingId}`);
    if (!box) return;
    const set = window.__gbCollapsedRooms[bookingId] || new Set();
    box.querySelectorAll('[data-gb-head]').forEach((h) => {
        const closed = set.has(h.getAttribute('data-gb-head'));
        h.classList.toggle('gb-closed', closed);
    });
    box.querySelectorAll('[data-gb-room]').forEach((c) => { c.style.display = set.has(c.getAttribute('data-gb-room')) ? 'none' : ''; });
}
window.toggleGuestBillRoom = function (bookingId, room) {
    const set = window.__gbCollapsedRooms[bookingId] || (window.__gbCollapsedRooms[bookingId] = new Set());
    if (set.has(room)) set.delete(room); else set.add(room);
    applyGuestBillRooms(bookingId);
};
window.toggleGuestBill = function (bookingId) {
    const card = document.getElementById(`guest-bill-${bookingId}`);
    if (!card) return;
    const collapsed = card.classList.toggle('gb-collapsed');
    const icon = card.querySelector('.gb-toggle i');
    if (icon) icon.className = collapsed ? 'fas fa-chevron-down' : 'fas fa-chevron-up';
};

// A payment made with "credit" (or a marker) that has not been settled yet = the guest still owes it.
function isUnsettledCredit(payment) {
    const m = String((payment && payment.PAYMENT_METHOD) || '').toLowerCase();
    return (m === 'credit' || m === 'marker') && !(payment && payment.SETTLED_DATE) && (parseFloat(payment && payment.AMOUNT_PAID) || 0) > 0;
}
window.isUnsettledCredit = isUnsettledCredit;

// Calculate balance
async function calculateBalance(bookingId, currentBookingId) {
    try {
        // Fetch billing, room payments, and security deposit separately
        const [billingResponse, paymentsResponse, depositResponse, group] = await Promise.all([
            fetch(`/booking/get-billing/${bookingId}?_=${Date.now()}`),
            fetch(`/payments/get-payments/${bookingId}?_=${Date.now()}`),
            fetch(`/dashboard/booking/security-deposit/${bookingId}?_=${Date.now()}`),
            fetchGroupWindow(bookingId).catch(() => null)
        ]);
        const billingData = await billingResponse.json();
        const paymentsResponseData = await paymentsResponse.json();
        const depositResponseData = await depositResponse.json();
        
        // Extract payments array from response
        const paymentsData = (paymentsResponseData && paymentsResponseData.data) ? paymentsResponseData.data : (Array.isArray(paymentsResponseData) ? paymentsResponseData : []);
        
        // Calculate total payments made (exclude reservation_fee and discount payments)
        const totalPaymentsMade = (paymentsData && Array.isArray(paymentsData)) ? paymentsData.reduce((sum, payment) => {
            if (payment.PAYMENT_TYPE === 'reservation_fee' || payment.PAYMENT_TYPE === 'discount' || payment.PAYMENT_TYPE === 'security_deposit' || payment.PAYMENT_TYPE === 'security_deposit_refund') {
                return sum;
            }
            // Credit (a balance left unpaid on purpose) is not money received yet: it stays in the balance until it is settled.
            if (isUnsettledCredit(payment)) return sum;
            return sum + parseFloat(payment.AMOUNT_PAID);
        }, 0) : 0;
        
        // Get billing details
        const subTotal = parseFloat(billingData.subTotal);
        const reservationFee = parseFloat(billingData.reservationFee) || 0;
        const discountAmount = parseFloat(billingData.discountAmount) || 0;
        const penaltyAmount = parseFloat(billingData.penaltyAmount) || 0;
        const discountRemarks = (billingData.discountRemarks || '').trim();
        const discountAppliedFlag = parseInt(billingData.discountApplied, 10) || 0;
        
        // Calculate gross total (before reservation fee and discount)
        // Note: subTotal already includes penalty from billing model
        const grossTotal = subTotal;
        
        // Update Grand Total to include penalty (subTotal already includes it, but update display)
        const grandTotalElement = document.getElementById(`grand-total-${bookingId}`);
        if (grandTotalElement) {
            const formattedGrandTotal = grossTotal.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
            grandTotalElement.innerHTML = `<span class="text-primary"><strong>₱${formattedGrandTotal}</strong></span>`;
        }
        
        // Calculate net balance (after reservation fee and discount)
        const netBalance = grossTotal - reservationFee - discountAmount;
        
        // Calculate remaining balance after payments
        const remainingBalance = Math.max(0, netBalance - totalPaymentsMade);
        
        // Handle Reservation Fee Display
        if (reservationFee > 0) {
            const reservationFeeRow = document.getElementById(`reservation-fee-row-${bookingId}`);
            const reservationFeeElement = document.getElementById(`reservation-fee-${bookingId}`);
            if (reservationFeeRow && reservationFeeElement) {
                reservationFeeRow.style.display = 'block';
                reservationFeeElement.innerHTML = `<span class="text-danger"><strong>-₱${parseFloat(reservationFee).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong></span>`;
            } else {
                console.error(`❌ Reservation Fee elements not found for booking ${bookingId}`);
            }
        } else {
            const reservationFeeRow = document.getElementById(`reservation-fee-row-${bookingId}`);
            if (reservationFeeRow) {
                reservationFeeRow.style.display = 'none';
            }
        }
        
        // Also update billing modal elements if they exist
        const billingReservationFeeRow = document.getElementById('reservationFeeRow');
        const billingReservationFeeElement = document.getElementById('billingReservationFeeAmount');
        if (billingReservationFeeRow && billingReservationFeeElement) {
            if (reservationFee > 0) {
                billingReservationFeeRow.style.display = 'block';
                billingReservationFeeElement.textContent = `₱${parseFloat(reservationFee).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
            } else {
                billingReservationFeeRow.style.display = 'none';
            }
        }

        // Handle Discount Display
        const removeDiscountBtn = document.getElementById(`removeDiscountBtn-${bookingId}`);
        if (removeDiscountBtn) removeDiscountBtn.style.display = discountAmount > 0 ? 'inline-block' : 'none';
        if (discountAmount > 0) {
            const discountRow = document.getElementById(`discount-row-${bookingId}`);
            const discountAmountElement = document.getElementById(`discount-amount-${bookingId}`);
            const discountRowRemarks = document.getElementById(`discount-row-remarks-${bookingId}`);
            if (discountRow && discountAmountElement) {
                discountRow.style.display = 'block';
                // Set label - always show "Discount"
                const label = document.querySelector(`#discount-row-${bookingId} .discount-summary-amount label`);
                if (label) {
                    label.textContent = 'Discount';
                }
                discountAmountElement.innerHTML = `<span class="text-danger"><strong>-₱${parseFloat(discountAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong></span>`;
            } else {
                console.error(`❌ Discount elements not found for booking ${bookingId}`);
            }
            if (discountRowRemarks) {
                discountRowRemarks.textContent = discountRemarks || '—';
                discountRowRemarks.style.color = discountRemarks ? '#495057' : '#adb5bd';
                discountRowRemarks.style.fontStyle = discountRemarks ? 'normal' : 'italic';
            }
            // Prefill inputs and show remarks row if provided
            const amountInput = document.getElementById(`discountAmountManual-${bookingId}`);
            if (amountInput) amountInput.value = parseFloat(discountAmount).toFixed(2);
            const remarksInput = document.getElementById(`discountRemarks-${bookingId}`);
            if (remarksInput) remarksInput.value = discountRemarks;
            const remarksInline = document.getElementById(`discount-remarks-display-${bookingId}`);
            const remarksLabel = document.getElementById(`discount-remarks-label-${bookingId}`);
            if (remarksInline) {
                if (discountRemarks) {
                    if (remarksLabel) remarksLabel.style.display = 'block';
                    remarksInline.style.display = 'block';
                    remarksInline.textContent = discountRemarks;
                } else {
                    if (remarksLabel) remarksLabel.style.display = 'none';
                    remarksInline.style.display = 'none';
                    remarksInline.textContent = '';
                }
            }
        } else {
            const discountRow = document.getElementById(`discount-row-${bookingId}`);
            if (discountRow) {
                discountRow.style.display = 'none';
            }
            const discountRowRemarks = document.getElementById(`discount-row-remarks-${bookingId}`);
            if (discountRowRemarks) {
                discountRowRemarks.textContent = '—';
            }
            const remarksInline = document.getElementById(`discount-remarks-display-${bookingId}`);
            const remarksLabel = document.getElementById(`discount-remarks-label-${bookingId}`);
            if (remarksInline) { remarksInline.style.display = 'none'; remarksInline.textContent=''; }
            if (remarksLabel) { remarksLabel.style.display = 'none'; }
        }
        
        // Also update billing modal elements if they exist
        const billingDiscountRow = document.getElementById('discountRow');
        const billingDiscountElement = document.getElementById('billingDiscountAmount');
        if (billingDiscountRow && billingDiscountElement) {
            if (discountAmount > 0) {
                billingDiscountRow.style.display = 'block';
                billingDiscountElement.textContent = `₱${parseFloat(discountAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
            } else {
                billingDiscountRow.style.display = 'none';
            }
        }

        // Calculate total security deposit (held shows amount; refunded shows history)
        const depositData = depositResponseData?.success ? depositResponseData.data : null;
        const securityDepositHeld = depositData ? (parseFloat(depositData.heldAmount ?? depositData.amount) || 0) : 0;
        const hasDepositHistory = !!(depositData && depositData.hasHistory);

        // Handle Security Deposit Display (4th column after Balance)
        const securityDepositCol = document.getElementById(`security-deposit-col-${bookingId}`);
        const securityDepositElement = document.getElementById(`security-deposit-${bookingId}`);
        const summaryCols = document.querySelectorAll(`.summary-totals-col-${bookingId}`);
        if (hasDepositHistory) {
            if (securityDepositCol && securityDepositElement) {
                securityDepositCol.style.display = 'block';
                if (securityDepositHeld > 0) {
                    const formattedDeposit = securityDepositHeld.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                    securityDepositElement.innerHTML = `<span class="text-info"><strong>₱${formattedDeposit}</strong></span>`;
                } else {
                    securityDepositElement.innerHTML = `<span class="text-muted"><strong>Refunded</strong></span>`;
                }
            }
            summaryCols.forEach(col => {
                col.classList.remove('col-md-4');
                col.classList.add('col-md-3');
            });
        } else {
            if (securityDepositCol) securityDepositCol.style.display = 'none';
            summaryCols.forEach(col => {
                col.classList.remove('col-md-3');
                col.classList.add('col-md-4');
            });
        }

        // Use the correct balance calculation (same as billing.js)
        const balanceToShow = remainingBalance;

        // Format Balance with Comma Separator
        let formattedBalance = balanceToShow.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

        // Format Paid Amount with Comma Separator
        let formattedPaid = totalPaymentsMade.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });

        // Display Paid in UI
        let paidElement = document.getElementById(`Paid-${bookingId}`);
        if (paidElement) {
            paidElement.innerHTML = `<span class="text-success"><strong>₱${formattedPaid}</strong></span>`;
        } else {
            console.error(`❌ Paid element not found: Paid-${bookingId}`);
        }

        // Display Balance in UI
        let balanceElement = document.getElementById(`Balance-${bookingId}`);
            
        if (balanceElement) {
            if (balanceToShow > 0) {
                balanceElement.innerHTML = `<span class="text-danger"><strong>₱${formattedBalance}</strong></span>`;
            } else {
                balanceElement.innerHTML = `<span class="text-success"><strong>₱0.00</strong></span>`;
            }
        } else {
            console.error(`❌ Balance element not found: Balance-${bookingId}`);
        }

        prepareGroupWindow(bookingId, group);
        try {
            renderGuestBill(bookingId, {
                bookingId, billingData, paymentsData, grossTotal, netBalance,
                discountAmount, discountRemarks, reservationFee,
                totalPaid: totalPaymentsMade
            });
        } catch (e) { console.warn('Guest Bill render failed:', e); }

        // Hide/Show Discount Section based on payment status
        const discountSection = document.getElementById(`discount-section-${bookingId}`) ||
                               document.querySelector(`#dynamicRoomModal_${bookingId} .discount-section`);
        
        if (discountSection) {
            if (balanceToShow <= 0) {
                // Hide discount section when fully paid
                discountSection.style.display = 'none';
            } else {
                // Show discount section when there's unpaid balance
                discountSection.style.display = 'block';
            }
        }
        
        applyGroupWindow(bookingId, group);   // same step as above: nothing is shown in between
    } catch (error) {
        console.error('❌ Error calculating balance:', error);
    }
}

// Master Billing (like KGrand): a room that is NOT the main booking has no bill of its own - its window shows the
// room's own figures and says where the group's payments are recorded (the main booking).
// Everything it needs is fetched together with the bill, so the window is drawn once with the final figures: drawing the
// bill first and correcting it a moment later made it flicker.
async function fetchGroupWindow(bookingKey) {
    const idInput = document.getElementById(`bookingID-${bookingKey}`);
    const realId = idInput && idInput.value ? idInput.value : bookingKey;
    const get = (path) => fetch(`/booking/${path}/${realId}?_=${Date.now()}`).then((x) => x.json()).catch(() => null);
    const d = await get('group-summary');
    if (!d || !d.success || !d.isMaster) return { d, own: null, details: null };
    const [rb, details] = await Promise.all([get('room-bill'), get('booking_details')]);
    return { d, own: rb && rb.success && rb.isMaster && rb.own ? rb.own : null, details };
}
const isGroupMate = (group) => !!(group && group.d && group.d.success && group.d.isMaster && !group.d.isMain);
// (before the Guest Bill is drawn: its room line of a room that is not the main one uses these)
function prepareGroupWindow(bookingId, group) {
    window.__gbMate = window.__gbMate || {};
    const bd = group && group.details;
    if (isGroupMate(group) && bd) window.__gbMate[bookingId] = { rate: parseFloat(bd.ROOM_NIGHT_RATE) || 0, nights: parseInt(bd.ORIGINAL_DAYS, 10) || 1, type: bd.ROOM_TYPE || '' };
    else delete window.__gbMate[bookingId];
}
// Room Info of a room in a one-bill group: its own rate and room cost (the saved row of the main room adds up the
// whole group, the other rows carry ₱0). Only what is shown changes.
function showOwnRoomInfo(bookingId, own, details) {
    if (!own || own.cancelled) return;
    const money = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const rateEl = document.getElementById(`room-rate-${bookingId}`);
    if (rateEl && Number(details && details.ROOM_NIGHT_RATE) > 0) rateEl.textContent = `₱${money(details.ROOM_NIGHT_RATE)}`;
    const paidState = own.room.remaining <= 0.004 ? 'paid' : (own.room.paid > 0.004 ? 'partial' : 'unpaid');
    if (typeof updateRoomCostPaymentDisplay === 'function') updateRoomCostPaymentDisplay(bookingId, paidState, money(own.room.total));
}
function applyGroupWindow(bookingId, group) {
    try {
        const d = group && group.d;
        const old = document.getElementById(`group-note-${bookingId}`);
        if (d && d.success && d.isMaster) markGuestBillGroup(bookingId);
        if (d && d.success && d.isMaster && d.isMain) showOwnRoomInfo(bookingId, group.own, group.details);
        if (!d || !d.success || !d.isMaster || d.isMain) { if (old) old.remove(); return; }
        const money = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        // This room's OWN bill (its room, extension, services, penalty) - every room of the group can be paid on its own. Falls back to the group's numbers.
        const own = group.own;
        const T = own ? { total: own.total, paid: own.paid, balance: own.balance } : { total: d.total, paid: d.paid, balance: d.balance };
        const grand = document.getElementById(`grand-total-${bookingId}`);
        if (grand) grand.innerHTML = `<span class="text-primary"><strong>₱${money(T.total)}</strong></span>`;
        const paid = document.getElementById(`Paid-${bookingId}`);
        if (paid) paid.innerHTML = `<span class="text-success"><strong>₱${money(T.paid)}</strong></span>`;
        const bal = document.getElementById(`Balance-${bookingId}`);
        if (bal) bal.innerHTML = T.balance > 0 ? `<span class="text-danger"><strong>₱${money(T.balance)}</strong></span>` : '<span class="text-success"><strong>₱0.00</strong></span>';
        const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const html = own && own.cancelled
            ? `This room of group <b>${esc(d.groupName)}</b> is cancelled: it is not charged on the group's bill (only a cancellation fee, if any). <a href="#" data-open-main="${d.mainBookingId}" style="font-weight:600;">Open main booking</a>`
            : own
            ? `Part of group <b>${esc(d.groupName)}</b>. This room's own bill is shown and it is paid on its own here. The whole group's bill is on the main booking (Room ${esc(d.mainRoomNo || '')}). <a href="#" data-open-main="${d.mainBookingId}" style="font-weight:600;">Open main booking</a>`
            : `Part of group <b>${esc(d.groupName)}</b>. The group's bill, payments and refunds are on the main booking (Room ${esc(d.mainRoomNo || '')}). <a href="#" data-open-main="${d.mainBookingId}" style="font-weight:600;">Open main booking</a>`;
        let note = old;
        if (!note) {
            note = document.createElement('div');
            note.id = `group-note-${bookingId}`;
            note.style.cssText = 'margin-top:8px;padding:8px 12px;border-radius:6px;background:#f1f3f5;color:#495057;font-size:0.8rem;text-align:left;';
            const row = document.getElementById(`summary-totals-row-${bookingId}`);
            if (row && row.parentNode) row.parentNode.insertBefore(note, row.nextSibling);
        }
        // Guest Bill card of a room that is not the main booking (KGrand): the group's figures replace this
        // room's own "balance" line, and paying is done on the main booking, so the Payment button goes.
        const gbLines = document.getElementById(`guest-bill-lines-${bookingId}`);
        if (gbLines) {
            gbLines.querySelectorAll('.gb-state, .gb-group').forEach((el) => el.remove());
            // Only this room's own bill is listed here (its night(s), extension, services). The group's totals, payments and
            // balance live on the main booking, so just point there.
            applyMateRoomLine(bookingId);
            showOwnRoomInfo(bookingId, own, group.details);
            // This room's own bill is shown open (a main booking's group bill starts collapsed).
            const gbCard = document.getElementById(`guest-bill-${bookingId}`);
            if (gbCard) {
                gbCard.classList.remove('gb-collapsed');
                const gbIcon = gbCard.querySelector('.gb-toggle i');
                if (gbIcon) gbIcon.className = 'fas fa-chevron-up';
            }
            gbLines.insertAdjacentHTML('beforeend',
                `<div class="gb-note gb-group" style="padding:6px 2px;">${own ? 'This room is paid on its own. ' : ''}The group's full bill, payments and refunds are on the main booking (Room ${esc(d.mainRoomNo || '')}). <a href="#" data-gb-main="${d.mainBookingId}" style="font-weight:600;">Open main booking</a></div>`);
            if (own) {
                // what this room has paid and what it still owes, and whether its room charge is paid
                const roomLine = gbLines.querySelector('[data-mate-room] .gb-label');
                if (roomLine && !roomLine.querySelector('.gb-st')) {
                    const k = own.room.remaining <= 0.004 ? 'paid' : (own.room.paid > 0.004 ? 'partial' : 'unpaid');
                    roomLine.insertAdjacentHTML('beforeend', ` <small class="gb-st gb-st-${k === 'paid' ? 'paid' : 'unpaid'}">${k === 'paid' ? 'Paid' : (k === 'partial' ? 'Partial' : 'Unpaid')}</small>`);
                }
                gbLines.insertAdjacentHTML('beforeend',
                    `<div class="gb-line gb-state"><span class="gb-label">Paid</span><span class="gb-amt">₱${money(own.paid)}</span></div>` +
                    `<div class="gb-line gb-state"><span class="gb-label">${own.cancelled ? 'Cancelled: owed' : own.balance > 0 ? 'Balance still owed' : 'Fully paid'}</span><span class="gb-amt">₱${money(own.balance)}</span></div>`);
            }
            const gbLink = gbLines.querySelector('[data-gb-main]');
            if (gbLink) gbLink.addEventListener('click', (e) => { e.preventDefault(); const l = document.querySelector(`#group-note-${bookingId} [data-open-main]`); if (l) l.click(); });
        }
        const gbPay = document.querySelector(`#guest-bill-${bookingId} .gb-btn-pay`);
        if (gbPay) { gbPay.style.display = own ? '' : 'none'; if (own) gbPay.setAttribute('onclick', `window.bdPay('${bookingId}')`); }
        note.innerHTML = html;
        const link = note.querySelector('[data-open-main]');
        if (link) link.addEventListener('click', (e) => {
            e.preventDefault();
            const mainId = link.getAttribute('data-open-main');
            const modalEl = document.getElementById(`dynamicRoomModal_${bookingId}`);
            const opener = window.createDynamicRoomModalFromBookingApi || (typeof createDynamicRoomModalFromBookingApi === 'function' ? createDynamicRoomModalFromBookingApi : null);
            if (!opener) return;
            if (modalEl && window.bootstrap) { const inst = bootstrap.Modal.getInstance(modalEl); if (inst) inst.hide(); }
            setTimeout(() => opener(mainId), 350);
        });
    } catch (e) { /* the room keeps showing its own numbers */ }
}

// Parse billing line items into room, extension, and service charges
function parseBillingChargeItems(billingData) {
    let roomRate = 0;
    let originalQty = 1;
    let extensionDays = 0;
    let extensionRate = 0;
    let extensionAmount = 0;
    let servicesTotal = 0;

    if (!billingData?.items?.length) {
        return { roomRate, originalQty, extensionDays, extensionRate, extensionAmount, servicesTotal, perNightItems: [] };
    }

    const perNightItems = [];   // services charged per night (extra bed)
    const roomItem = billingData.items[0];
    roomRate = parseFloat(roomItem.basePrice) || 0;
    originalQty = parseFloat(roomItem.qty) || 1;

    for (let i = 1; i < billingData.items.length; i++) {
        const item = billingData.items[i];
        const desc = (item.description || '').toLowerCase();
        if (desc.includes('penalty') || desc.includes('cancellation fee')) continue;

        const isExtension = desc.includes('(extended)') || desc.includes('extended stay') || desc.includes('extended day');
        if (isExtension) {
            const qty = parseFloat(item.qty) || 0;
            const subTotal = parseFloat(item.subTotal) || 0;
            extensionDays += qty;
            extensionAmount += subTotal;
            const itemRate = parseFloat(item.basePrice) || 0;
            if (itemRate > 0) extensionRate = itemRate;
        } else {
            servicesTotal += parseFloat(item.subTotal) || 0;
            if (item.perNight) perNightItems.push({ ...item.perNight, subTotal: parseFloat(item.subTotal) || 0 });
        }
    }

    if (extensionDays > 0 && extensionAmount > 0) {
        extensionRate = extensionAmount / extensionDays;
    }

    return { roomRate, originalQty, extensionDays, extensionRate, extensionAmount, servicesTotal, perNightItems };
}

// Helper function to compute checkout context (financial details)
async function computeCheckoutContext(bookingId) {
    try {
        const [paymentsResponse, billingResponse, bookingResponse] = await Promise.all([
            fetch(`/payments/get-payments/${bookingId}?_=${Date.now()}`),
            fetch(`/booking/get-billing/${bookingId}?_=${Date.now()}`),
            fetch(`/booking/booking_details/${bookingId}?_=${Date.now()}`)
        ]);
        
        const paymentsData = await paymentsResponse.json();
        const billingData = await billingResponse.json();
        const bookingData = await bookingResponse.json();
        
        const paymentsArray = (paymentsData && paymentsData.data) ? paymentsData.data : (Array.isArray(paymentsData) ? paymentsData : []);
        const totalPaid = (paymentsArray && Array.isArray(paymentsArray)) ? paymentsArray.reduce((sum, payment) => {
            if (payment.PAYMENT_TYPE === 'reservation_fee' || payment.PAYMENT_TYPE === 'discount' || payment.PAYMENT_TYPE === 'security_deposit' || payment.PAYMENT_TYPE === 'security_deposit_refund') {
                return sum;
            }
            return sum + parseFloat(payment.AMOUNT_PAID);
        }, 0) : 0;
        
        const reservationFee = parseFloat(billingData.reservationFee) || 0;
        const discountAmount = parseFloat(billingData.discountAmount) || 0;

        const {
            roomRate,
            originalQty,
            extensionDays,
            extensionRate,
            extensionAmount,
            servicesTotal,
            perNightItems
        } = parseBillingChargeItems(billingData);

        let calendarActualDays = 1;
        if (bookingData && bookingData.CHECK_IN_DATE) {
            const checkInDate = new Date(bookingData.CHECK_IN_DATE);
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            checkInDate.setHours(0, 0, 0, 0);
            const diffTime = today - checkInDate;
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            calendarActualDays = Math.max(1, diffDays);
        }

        const totalBookedDays = originalQty + extensionDays;
        // "No refund" picked in the new check-out window: the guest still pays every night booked.
        const keepAllNights = window.__bdKeepNights === true;
        const isEarlyRoomCheckout = !keepAllNights && calendarActualDays < originalQty;
        const isEarlyExtensionCheckout = !keepAllNights && extensionDays > 0 && calendarActualDays < totalBookedDays;
        const isEarlyCheckout = isEarlyRoomCheckout || isEarlyExtensionCheckout;

        const billedRoomDays = isEarlyRoomCheckout ? calendarActualDays : originalQty;
        const roomAmountForActualDays = roomRate * billedRoomDays;

        let billedExtensionDays = extensionDays;
        let billedExtensionAmount = extensionAmount;
        if (extensionDays > 0 && isEarlyExtensionCheckout) {
            const extensionDaysUsed = Math.max(0, Math.min(calendarActualDays - originalQty, extensionDays));
            billedExtensionDays = extensionDaysUsed;
            billedExtensionAmount = extensionRate * billedExtensionDays;
        }

        // Extra bed / extra breakfast (per night): the nights not stayed come off too, the same way the server saves it at check-out.
        let extraBedReduction = 0;
        if (isEarlyCheckout) {
            const nightsStayed = billedRoomDays + billedExtensionDays;
            perNightItems.forEach((line) => {
                const nights = Math.max(1, nightsStayed - (line.offset || 0));
                extraBedReduction += Math.max(0, line.subTotal - line.qty * line.price * nights);
            });
        }
        const billedServicesTotal = servicesTotal - extraBedReduction;

        const fullRoomAmount = roomRate * originalQty;
        const fullGrossTotal = fullRoomAmount + extensionAmount + servicesTotal;
        const grossTotal = roomAmountForActualDays + billedExtensionAmount + billedServicesTotal;
        // A room of a one-bill (Master) group: the main room's bill rate carries EVERY room of the group and another room's
        // is 0, so the nights THIS room did not stay are worth its own price (billing ROOM_PRICE) - the server takes off the
        // same at check-out (syncMasterRoomCharge). Before, the main room alone took 3 nights x the whole group's rate off.
        const ownNightRate = Number(bookingData && bookingData.ROOM_NIGHT_RATE) || 0;
        const inOneBill = ownNightRate > 0 && Math.abs(ownNightRate - roomRate) > 0.005
            && ((Array.isArray(billingData.masterRooms) && billingData.masterRooms.length > 0) || roomRate === 0);
        const oneBillFix = inOneBill ? (roomRate - ownNightRate) * Math.max(0, originalQty - billedRoomDays) : 0;
        const earlyCheckoutAdjustment = Math.max(0, fullGrossTotal - grossTotal - oneBillFix);
        const netBalance = grossTotal - reservationFee;
        const overpayment = Math.max(0, totalPaid - netBalance);

        return {
            totalPaid,
            reservationFee,
            discountAmount,
            roomRate,
            originalQty,
            actualDays: billedRoomDays,
            calendarActualDays,
            totalBookedDays,
            isEarlyCheckout,
            isEarlyRoomCheckout,
            isEarlyExtensionCheckout,
            extensionDays,
            billedExtensionDays,
            extensionRate,
            extensionAmount,
            billedExtensionAmount,
            servicesTotal: billedServicesTotal,
            extraBedReduction,
            servicesAndExtensionsTotal: billedExtensionAmount + billedServicesTotal,
            roomAmountForActualDays,
            grossTotal,
            fullGrossTotal,
            earlyCheckoutAdjustment,
            netBalance,
            overpayment,
            originalRoomAmount: fullRoomAmount,
            originalGrossTotal: fullGrossTotal,
            originalGrandTotal: fullGrossTotal - reservationFee - discountAmount
        };
    } catch (error) {
        console.error('Error computing checkout context:', error);
        return null;
    }
}

// --- Security deposit handling folded into the Confirm Checkout SweetAlert ---
// (fetch/build/wire/collect helpers so the deposit action doesn't need its own separate popup)
async function fetchCheckoutDepositInfo(bookingId) {
    try {
        const resp = await fetch(`/dashboard/booking/security-deposit/${bookingId}`);
        const data = await resp.json();
        return (data.success && data.data) ? data.data : { exists: false, amount: 0 };
    } catch (e) {
        return { exists: false, amount: 0 };
    }
}

function getCheckoutInitialOverpayment(checkoutContext) {
    if (!checkoutContext) return 0;
    const netBalance = checkoutContext.grossTotal - checkoutContext.reservationFee;
    return Math.max(0, checkoutContext.totalPaid - netBalance);
}

function buildCheckoutUnpaidBalanceWarningHtml(unpaidBalance) {
    if (!unpaidBalance || unpaidBalance <= 0) return '';
    const formatted = `₱${parseFloat(unpaidBalance).toFixed(2)}`;
    return `
        <div id="checkoutUnpaidBalanceWarning" style="margin-top:12px; padding:10px 12px; background:#f8d7da; border-left:3px solid #dc3545; border-radius:4px; font-size:0.85rem; text-align:left;">
            <strong style="color:#842029;">Outstanding Balance: ${formatted}</strong>
            <div style="margin-top:4px; color:#842029;">Guest has not paid in full. You will proceed to payment collection on the next step.</div>
        </div>
    `;
}

function buildCheckoutEarlyCheckoutBanner(checkoutContext) {
    if (!checkoutContext || !checkoutContext.isEarlyCheckout) return '';
    const {
        calendarActualDays,
        totalBookedDays,
        originalQty,
        extensionDays,
        billedExtensionDays,
        isEarlyRoomCheckout,
        isEarlyExtensionCheckout,
        earlyCheckoutAdjustment,
        extraBedReduction
    } = checkoutContext;

    let detail = '';
    if (isEarlyRoomCheckout) {
        detail += `Guest stayed <strong>${calendarActualDays}</strong> of <strong>${originalQty}</strong> booked room day(s). `;
    }
    if (isEarlyExtensionCheckout && extensionDays > 0) {
        detail += `Extension adjusted to <strong>${billedExtensionDays}</strong> of <strong>${extensionDays}</strong> extended day(s). `;
    }
    if (extraBedReduction > 0) {
        detail += `Extra bed / breakfast for the unused night(s): <strong>${formatCheckoutCurrency(extraBedReduction)}</strong> taken off. `;
    }
    if (earlyCheckoutAdjustment > 0) {
        detail += `Charges reduced by <strong>${formatCheckoutCurrency(earlyCheckoutAdjustment)}</strong>.`;
    }

    return `
        <div style="margin-top:12px; padding:10px 12px; background:#fff3cd; border-left:3px solid #ffc107; border-radius:4px; font-size:0.85rem; text-align:left;">
            <strong style="color:#856404;">⚠️ Early Checkout</strong>
            <div style="margin-top:4px; color:#856404;">
                Booked ${totalBookedDays} day(s) total, checking out on day ${calendarActualDays}. ${detail}
            </div>
        </div>
    `;
}

function buildCheckoutOverpaymentHtml(checkoutContext) {
    const overpayment = checkoutContext ? checkoutContext.overpayment : 0;
    const isEarlyCheckout = checkoutContext ? checkoutContext.isEarlyCheckout : false;
    const hasOverpayment = overpayment > 0;

    let helpText = 'Enter a cancellation fee if applicable.';
    if (hasOverpayment) {
        helpText = 'Overpayment detected - refunding the excess to the guest by default. Uncheck "With refund" to keep it as a penalty instead.';
    } else if (isEarlyCheckout) {
        helpText = 'No overpayment from early checkout. You may still add a manual cancellation fee if needed.';
    }

    return `
        <div id="checkoutOverpaymentSection" style="${(isEarlyCheckout || hasOverpayment) ? '' : 'display:none; '}margin-top:15px; padding:12px; background:#f8f9fa; border-radius:6px; border:1px solid #dee2e6; text-align:left;">
            <div style="font-weight:600; color:#495057; margin-bottom:10px; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px;">
                <i class="fas fa-receipt"></i> Overpayment / Cancellation
            </div>
            <p id="overpaymentSectionHelp" style="font-size:0.8rem; color:#6c757d; margin-bottom:10px;">${helpText}</p>
            <div id="withRefundRow" class="form-check choice-row" style="text-align:left; margin-top:0;${hasOverpayment ? '' : ' display:none;'}">
                <input class="form-check-input" type="checkbox" value="" id="withRefundChk">
                <label class="form-check-label" for="withRefundChk">With refund</label>
            </div>
            <div id="refundAmtWrap" style="margin-top:10px; display:none; text-align:left;">
                <label for="refundAmountInput" class="form-label" style="margin-bottom:4px;">Refund Amount</label>
                <input type="number" min="0" step="0.01" id="refundAmountInput" class="swal2-input" placeholder="0.00" style="width:100%; box-sizing:border-box; margin:0;">
                <small class="text-muted" style="display:block; margin-top:6px;">Enter the exact refund to give to the guest.</small>
            </div>
            <div id="cancellationFeeWrap" style="margin-top:10px; text-align:left;">
                <label for="cancellationFeeInput" class="form-label" style="margin-bottom:4px;">Cancellation Fee / Penalty</label>
                <input type="number" min="0" step="0.01" id="cancellationFeeInput" class="swal2-input" placeholder="0.00" style="width:100%; box-sizing:border-box; margin:0;">
                <small id="cancellationFeeHelp" class="text-muted" style="display:block; margin-top:6px;">${hasOverpayment ? '₱0 since the overpayment is being refunded above. Uncheck "With refund" (or lower the refund amount) to keep some of it as a penalty instead.' : 'Optional. Added to the guest balance if entered.'}</small>
            </div>
        </div>
    `;
}

function getEffectiveUnpaidBalance(checkoutContextCache, depositInfo) {
    if (!checkoutContextCache) return 0;
    let balance = Math.max(0, checkoutContextCache.netBalance - checkoutContextCache.totalPaid);
    if (!depositInfo || !depositInfo.exists) return balance;

    const selected = document.querySelector('input[name="csdAction"]:checked');
    if (!selected) return balance;

    const action = selected.value;
    const deductAmount = parseFloat(document.getElementById('csdDeductAmount')?.value || '0') || 0;
    const applyRemainderToBalance = document.getElementById('csdApplyRemainderToBalance')?.checked || false;

    let appliedToBalance = 0;
    if (action === 'apply_to_balance') {
        appliedToBalance = Math.min(Math.max(0, depositInfo.amount - deductAmount), balance);
    } else if (action === 'partial_deduct' && applyRemainderToBalance) {
        appliedToBalance = Math.min(Math.max(0, depositInfo.amount - deductAmount), balance);
    }
    return Math.max(0, balance - appliedToBalance);
}

// What is still unpaid at check-out is left as the guest's credit; it needs the name of whoever approved it.
async function askCreditForBalance(remaining) {
    const formatted = `₱${parseFloat(remaining).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const r = await Swal.fire({
        icon: 'warning',
        title: 'Balance left unpaid',
        html: `<p style="margin-bottom:8px;"><b>${formatted}</b> is still unpaid.</p><p style="margin-bottom:10px;font-size:.9rem;color:#6c757d;">It will be left as the guest's <b>credit</b>, and the guest is checked out.</p>`,
        input: 'text',
        inputLabel: 'Approved by',
        inputPlaceholder: 'Who approved leaving this unpaid?',
        inputValidator: (v) => (String(v || '').trim() ? null : 'Enter who approved this.'),
        showCancelButton: true,
        confirmButtonText: 'Put on credit & check out',
        cancelButtonText: 'Go back',
        confirmButtonColor: '#0c2a42',
        cancelButtonColor: '#6c757d',
        heightAuto: false
    });
    return r.isConfirmed ? String(r.value).trim() : null;
}

async function confirmUnpaidBalanceCheckout(remainingBalance) {
    if (remainingBalance <= 0) return true;
    const formatted = `₱${parseFloat(remainingBalance).toFixed(2)}`;
    const result = await Swal.fire({
        icon: 'warning',
        title: 'Outstanding Balance',
        html: `<p>This booking still has an outstanding balance of <strong>${formatted}</strong>.</p><p>Are you sure you want to check out without collecting full payment?</p>`,
        showCancelButton: true,
        confirmButtonText: 'Yes, proceed',
        cancelButtonText: 'Go back',
        confirmButtonColor: '#dc3545',
        cancelButtonColor: '#6c757d'
    });
    return result.isConfirmed;
}

function buildCheckoutDepositHtml(depositInfo, unpaidBalance) {
    if (!depositInfo || !depositInfo.exists) return '';
    const formatCurrency = (amount) => `₱${parseFloat(amount || 0).toFixed(2)}`;

    const applyOptionHtml = unpaidBalance > 0 ? `
        <label class="csd-option" id="csdOptionApply">
            <input type="radio" name="csdAction" id="csdActionApply" value="apply_to_balance">
            <span class="csd-option-label">
                <strong>Apply to Balance</strong>
                <span class="csd-option-desc">Use deposit toward outstanding room balance; refund any excess.</span>
            </span>
        </label>
    ` : '';

    const fullRefundOptionHtml = `
        <label class="csd-option" id="csdOptionFull">
            <input type="radio" name="csdAction" id="csdActionFull" value="full_refund">
            <span class="csd-option-label">
                <strong>Full Refund</strong>
                <span class="csd-option-desc">Return the entire deposit to the guest.</span>
            </span>
        </label>
    `;

    const partialOptionHtml = `
        <label class="csd-option" id="csdOptionPartial">
            <input type="radio" name="csdAction" id="csdActionPartial" value="partial_deduct">
            <span class="csd-option-label">
                <strong>Partial / Deduct</strong>
                <span class="csd-option-desc">Deduct for damages or charges; apply the remainder to balance.</span>
            </span>
        </label>
        <div id="csdPartialWrap" style="display:none; margin:6px 0 10px 1.5rem; padding:10px; background:#fff; border:1px solid #dee2e6; border-radius:6px;">
            <label for="csdDeductAmount" class="form-label" style="margin-bottom:4px; font-size:0.8rem; font-weight:600; display:block;">Deduction Amount</label>
            <input type="number" min="0" step="0.01" id="csdDeductAmount" class="swal2-input" placeholder="0.00" style="width:100%; box-sizing:border-box; margin:0;">
            <div id="csdApplyRemainderWrap" style="display:none; margin-top:8px;">
                <div class="form-check">
                    <input class="form-check-input" type="checkbox" id="csdApplyRemainderToBalance">
                    <label class="form-check-label" for="csdApplyRemainderToBalance" style="font-size:0.8rem;">Apply remainder to outstanding balance</label>
                </div>
            </div>
        </div>
    `;

    const depositOptionsHtml = unpaidBalance > 0
        ? `${applyOptionHtml}${fullRefundOptionHtml}${partialOptionHtml}`
        : `${fullRefundOptionHtml}${partialOptionHtml}`;

    return `
        <div id="csdDepositSection" style="margin-top:15px; padding:12px; background:#f8f9fa; border-radius:6px; border:1px solid #dee2e6; text-align:left;">
            <div style="font-weight:600; color:#495057; margin-bottom:10px; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px;">
                <i class="fas fa-hand-holding-usd"></i> Security Deposit
            </div>
            <div style="margin-bottom:10px; font-size:0.875rem; color:#495057;">
                How to handle the security deposit of <strong style="color:#198754;">${formatCurrency(depositInfo.amount)}</strong>?
            </div>
            ${depositOptionsHtml}
            <label for="csdRemarks" class="form-label" style="margin:8px 0 4px; font-size:0.8rem; font-weight:600; display:block;">Remarks (optional)</label>
            <input type="text" id="csdRemarks" class="swal2-input" placeholder="e.g. damage charge, key not returned" style="width:100%; box-sizing:border-box; margin:0;">
        </div>
    `;
}

function wireCheckoutDepositControls(depositInfo, unpaidBalance, checkoutContextCache) {
    if (!depositInfo || !depositInfo.exists) return;
    const partialWrap = document.getElementById('csdPartialWrap');
    const applyRemainderWrap = document.getElementById('csdApplyRemainderWrap');
    const formatCurrency = (amount) => `₱${parseFloat(amount || 0).toFixed(2)}`;
    const totalPaid = checkoutContextCache ? checkoutContextCache.totalPaid : 0;

    const updateSelected = () => {
        document.querySelectorAll('.csd-option').forEach((opt) => opt.classList.remove('csd-option-selected'));
        const checked = document.querySelector('input[name="csdAction"]:checked');
        if (checked) {
            const parent = checked.closest('.csd-option');
            if (parent) parent.classList.add('csd-option-selected');
        }
    };

    // Recompute how much of the deposit would be applied to the balance right now,
    // and reflect it immediately in the Summary pills (Paid / Balance) at the top.
    const updateSummaryPreview = () => {
        const selected = document.querySelector('input[name="csdAction"]:checked');
        if (!selected) {
            const paidPill = document.getElementById('summaryPaidPill');
            const balancePill = document.getElementById('summaryBalancePill');
            if (paidPill) paidPill.textContent = formatCurrency(totalPaid);
            if (balancePill) balancePill.textContent = formatCurrency(unpaidBalance);
            const warningEl = document.getElementById('checkoutUnpaidBalanceWarning');
            if (warningEl) {
                if (unpaidBalance > 0) {
                    warningEl.style.display = 'block';
                    warningEl.innerHTML = `
                        <strong style="color:#842029;">Outstanding Balance: ${formatCurrency(unpaidBalance)}</strong>
                        <div style="margin-top:4px; color:#842029;">Guest has not paid in full. You will proceed to payment collection on the next step.</div>
                    `;
                } else {
                    warningEl.style.display = 'none';
                }
            }
            return;
        }

        const action = selected.value;
        const deductAmount = parseFloat(document.getElementById('csdDeductAmount')?.value || '0') || 0;
        const applyRemainderChk = document.getElementById('csdApplyRemainderToBalance');
        const applyRemainderToBalance = !!(applyRemainderChk && applyRemainderChk.checked);

        let appliedToBalance = 0;
        if (action === 'apply_to_balance') {
            const afterDeduction = Math.max(0, depositInfo.amount - deductAmount);
            appliedToBalance = Math.min(afterDeduction, unpaidBalance);
        } else if (action === 'partial_deduct' && applyRemainderToBalance) {
            const remainder = Math.max(0, depositInfo.amount - deductAmount);
            appliedToBalance = Math.min(remainder, unpaidBalance);
        }

        const newBalance = Math.max(0, unpaidBalance - appliedToBalance);
        const newPaid = totalPaid + appliedToBalance;

        const paidPill = document.getElementById('summaryPaidPill');
        const balancePill = document.getElementById('summaryBalancePill');
        if (paidPill) paidPill.textContent = formatCurrency(newPaid);
        if (balancePill) balancePill.textContent = formatCurrency(newBalance);

        const warningEl = document.getElementById('checkoutUnpaidBalanceWarning');
        if (warningEl) {
            if (newBalance > 0) {
                warningEl.style.display = 'block';
                warningEl.innerHTML = `
                    <strong style="color:#842029;">Outstanding Balance: ${formatCurrency(newBalance)}</strong>
                    <div style="margin-top:4px; color:#842029;">Guest has not paid in full. You will proceed to payment collection on the next step.</div>
                `;
            } else {
                warningEl.style.display = 'none';
            }
        }
    };

    const updateVisibility = () => {
        const selected = document.querySelector('input[name="csdAction"]:checked');
        const action = selected ? selected.value : '';
        if (partialWrap) partialWrap.style.display = action === 'partial_deduct' ? 'block' : 'none';
        if (applyRemainderWrap) {
            applyRemainderWrap.style.display = (action === 'partial_deduct' && unpaidBalance > 0) ? 'block' : 'none';
        }
        updateSelected();
        updateSummaryPreview();
    };
    document.querySelectorAll('input[name="csdAction"]').forEach((radio) => {
        radio.addEventListener('change', updateVisibility);
    });
    document.getElementById('csdDeductAmount')?.addEventListener('input', updateSummaryPreview);
    document.getElementById('csdApplyRemainderToBalance')?.addEventListener('change', updateSummaryPreview);
    updateVisibility();
}

function collectCheckoutDepositSelection(depositInfo) {
    if (!depositInfo || !depositInfo.exists) return { valid: true, selection: null };

    const selected = document.querySelector('input[name="csdAction"]:checked');
    if (!selected) {
        return { valid: false, error: 'Please select how to handle the security deposit.' };
    }
    const action = selected.value;
    const deductAmount = parseFloat(document.getElementById('csdDeductAmount')?.value || '0') || 0;
    const applyRemainderToBalance = document.getElementById('csdApplyRemainderToBalance')?.checked || false;
    const remarks = document.getElementById('csdRemarks')?.value || '';

    if (action === 'partial_deduct') {
        if (deductAmount <= 0) {
            return { valid: false, error: 'Please enter a deduction amount greater than 0 for the security deposit.' };
        }
        if (deductAmount > depositInfo.amount) {
            return { valid: false, error: 'Security deposit deduction cannot exceed the held amount.' };
        }
    }

    return { valid: true, selection: { action, deductAmount, applyRemainderToBalance, remarks } };
}

function formatCheckoutCurrency(amount) {
    return `₱${parseFloat(amount || 0).toFixed(2)}`;
}

function buildCheckoutDetailsHtml(checkoutContext) {
    if (!checkoutContext) return '';
    const {
        totalPaid,
        actualDays,
        originalQty,
        calendarActualDays,
        totalBookedDays,
        roomRate,
        roomAmountForActualDays,
        extensionDays,
        billedExtensionDays,
        extensionRate,
        extensionAmount,
        billedExtensionAmount,
        servicesTotal,
        grossTotal,
        fullGrossTotal,
        earlyCheckoutAdjustment,
        reservationFee,
        isEarlyCheckout,
        isEarlyRoomCheckout,
        isEarlyExtensionCheckout
    } = checkoutContext;
    const initialNetBalance = grossTotal - reservationFee;
    const initialOverpayment = Math.max(0, totalPaid - initialNetBalance);

    const extensionRows = extensionDays > 0 ? `
        <div class="checkout-detail-row"><span style="color:#6c757d;">Extended Days:</span> <strong>${isEarlyExtensionCheckout ? `${billedExtensionDays} of ${extensionDays}` : extensionDays}</strong></div>
        <div class="checkout-detail-row"><span style="color:#6c757d;">Extension Rate/Day:</span> <strong>${formatCheckoutCurrency(extensionRate)}</strong></div>
        <div class="checkout-detail-row"><span style="color:#6c757d;">Extension Amount:</span> <strong>${formatCheckoutCurrency(billedExtensionAmount)}</strong></div>
    ` : '';

    const servicesRow = servicesTotal > 0 ? `
        <div class="checkout-detail-row"><span style="color:#6c757d;">Services:</span> <strong>${formatCheckoutCurrency(servicesTotal)}</strong></div>
    ` : '';

    const discountOptionHtml = (isEarlyCheckout && checkoutContext.discountAmount > 0) ? `
        <div class="form-check choice-row" style="text-align:left; margin-top:10px;">
            <input class="form-check-input" type="checkbox" value="" id="applyDiscountChk">
            <label class="form-check-label" for="applyDiscountChk">Apply discount to early checkout (${formatCheckoutCurrency(checkoutContext.discountAmount)})</label>
        </div>
    ` : '';

    const adjustmentRow = earlyCheckoutAdjustment > 0 ? `
        <div class="checkout-detail-row"><span style="color:#6c757d;">Early Checkout Adj.:</span> <strong style="color:#198754;">-${formatCheckoutCurrency(earlyCheckoutAdjustment)}</strong></div>
    ` : '';

    return `
        <div id="checkoutDetailsSection" style="margin-top:15px; padding:12px; background:#f8f9fa; border-radius:6px; border:1px solid #dee2e6; text-align:left;">
            <div style="font-weight:600; color:#495057; margin-bottom:14px; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px; line-height:1.4;">Checkout Details</div>
            <div class="checkout-detail-grid" style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:0.875rem;">
                <div class="checkout-detail-row"><span style="color:#6c757d;">Booked Days:</span> <strong>${totalBookedDays}</strong></div>
                <div class="checkout-detail-row"><span style="color:#6c757d;">Actual Days:</span> <strong>${calendarActualDays}</strong></div>
                <div class="checkout-detail-row"><span style="color:#6c757d;">Room Days Billed:</span> <strong>${isEarlyRoomCheckout ? `${actualDays} of ${originalQty}` : originalQty}</strong></div>
                <div class="checkout-detail-row"><span style="color:#6c757d;">Room Rate/Day:</span> <strong>${formatCheckoutCurrency(roomRate)}</strong></div>
                <div class="checkout-detail-row"><span style="color:#6c757d;">Room Amount:</span> <strong>${formatCheckoutCurrency(roomAmountForActualDays)}</strong></div>
                ${extensionRows}
                ${servicesRow}
                ${adjustmentRow}
                <div class="checkout-detail-row"><span style="color:#6c757d;">Discount:</span> <strong id="discountDisplay">${formatCheckoutCurrency(0)}</strong></div>
                <div class="checkout-detail-row"><span style="color:#6c757d;">Amount Due:</span> <strong style="color:#0d6efd;" id="netBalanceDisplay">${formatCheckoutCurrency(initialNetBalance)}</strong></div>
                <div class="checkout-detail-row"><span style="color:#6c757d;">Overpayment:</span> <strong style="color:${initialOverpayment > 0 ? '#dc3545' : '#6c757d'}" id="overpaymentDisplay">${formatCheckoutCurrency(initialOverpayment)}</strong></div>
            </div>
            ${buildCheckoutEarlyCheckoutBanner(checkoutContext)}
            <div id="overpaymentWarning" style="${initialOverpayment > 0 ? 'display:block' : 'display:none'}; margin-top:10px; padding:8px; background:#fff3cd; border-left:3px solid #ffc107; border-radius:4px; font-size:0.85rem;">
                <strong style="color:#856404;">⚠️ Overpayment Detected</strong>
                <div style="margin-top:4px; color:#856404;" id="overpaymentWarningText">
                    Guest paid ${formatCheckoutCurrency(totalPaid)} but only owes ${formatCheckoutCurrency(initialNetBalance)}.
                    Overpayment of ${formatCheckoutCurrency(initialOverpayment)} can be kept as penalty or refunded below.
                </div>
            </div>
            ${discountOptionHtml}
        </div>
    `;
}

function buildCheckoutIntroHtml() {
    return `
        <div style="text-align:center; margin-bottom:8px; color:#6c757d;">
            <div style="font-size:0.95rem;">Proceed to checkout this booking?</div>
        </div>
    `;
}

// Emergency vs designated (scheduled) checkout-date choice. Only rendered when the
// checkout was opened from the calendar (dateChoice is non-null). When overdue, the
// scheduled-date option is pre-selected so a forgotten checkout does not stretch the
// calendar bar over later bookings; otherwise "today" is pre-selected.
function buildCheckoutDateChoiceHtml(dateChoice) {
    // The choice was removed: an overdue booking is always checked out on its own scheduled date (decided by the server).
    return '';

    // A booking that is due today is checked out straight away: the date choice is only for an early / overdue checkout.
    const t = new Date();
    const todayKey = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    if (dateChoice.scheduled === todayKey) return '';

    const overdue = !!dateChoice.overdue;
    let scheduledPretty = 'the scheduled date';
    if (dateChoice.scheduled) {
        const d = new Date(`${dateChoice.scheduled}T00:00:00`);
        if (!isNaN(d.getTime())) {
            scheduledPretty = d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
        }
    }
    const todayPretty = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

    const schedSelected = overdue;
    const opt = (value, selected, title, desc) => `
        <label class="csd-option${selected ? ' csd-option-selected' : ''}">
            <input type="radio" name="checkoutDateMode" value="${value}" ${selected ? 'checked' : ''}>
            <span class="csd-option-label">
                <strong>${title}</strong>
                <span class="csd-option-desc">${desc}</span>
            </span>
        </label>`;

    return `
        <div id="checkoutDateChoiceSection" style="margin:12px 0; padding:12px; background:#fff8e1; border:1px solid #ffe0a3; border-radius:6px; text-align:left;">
            <div style="font-weight:600; color:#8a6d3b; margin-bottom:10px; font-size:0.78rem; text-transform:uppercase; letter-spacing:0.5px;">
                <i class="fas fa-triangle-exclamation"></i> Checkout Date
            </div>
            ${opt('scheduled', schedSelected,
                `Use scheduled checkout date (${scheduledPretty})`,
                'For a booking that was not checked out on time. Records the checkout on its scheduled date so later bookings on this room don\'t overlap.')}
            ${opt('now', !schedSelected,
                `Emergency checkout – today (${todayPretty})`,
                'The guest is actually leaving now (earlier or later than planned). Records today\'s date as the checkout.')}
        </div>
    `;
}

function setupCheckoutDateChoiceControls() {
    const section = document.getElementById('checkoutDateChoiceSection');
    if (!section) return;
    const radios = section.querySelectorAll('input[name="checkoutDateMode"]');
    const sync = () => {
        radios.forEach((r) => {
            const opt = r.closest('.csd-option');
            if (opt) opt.classList.toggle('csd-option-selected', r.checked);
        });
    };
    radios.forEach((r) => r.addEventListener('change', sync));
    sync();
}

function buildCheckoutSummaryHtml(checkoutContext, unpaidBalance) {
    if (!checkoutContext) return '';
    const amountDue = checkoutContext.grossTotal - checkoutContext.reservationFee;
    const paid = checkoutContext.totalPaid;
    const balance = Math.max(0, unpaidBalance);
    return `
        <div id="checkoutSummarySection" style="text-align:center; margin-top:15px; padding:12px; background:#f8f9fa; border-radius:6px; border:1px solid #dee2e6;">
            <span class="section-label" style="margin-bottom:.5rem;">Summary</span>
            <div style="display:flex; gap:12px; margin-top:12px; flex-wrap:wrap; justify-content:center; align-items:center;">
                <div style="text-align:center;">
                    <span class="section-label">Amount Due</span>
                    <span class="balance-pill grand-total-pill">${formatCheckoutCurrency(amountDue)}</span>
                </div>
                <div style="text-align:center;">
                    <span class="section-label">Paid</span>
                    <span class="balance-pill paid-pill" id="summaryPaidPill">${formatCheckoutCurrency(paid)}</span>
                </div>
                <div style="text-align:center;">
                    <span class="section-label">Balance</span>
                    <span class="balance-pill balance-pill-red" id="summaryBalancePill">${formatCheckoutCurrency(balance)}</span>
                </div>
            </div>
            ${buildCheckoutUnpaidBalanceWarningHtml(unpaidBalance)}
        </div>
    `;
}

function setupCheckoutDetailsSection(checkoutContextCache) {
    if (!checkoutContextCache) return;
    const { totalPaid, discountAmount, grossTotal, reservationFee } = checkoutContextCache;
    const initialNetBalance = grossTotal - reservationFee;
    const initialOverpayment = Math.max(0, totalPaid - initialNetBalance);

    const updateCheckoutDetails = () => {
        const applyDiscountChk = document.getElementById('applyDiscountChk');
        const applyDiscount = applyDiscountChk ? applyDiscountChk.checked : false;
        const calculatedNetBalance = grossTotal - reservationFee - (applyDiscount ? discountAmount : 0);
        const calculatedOverpayment = Math.max(0, totalPaid - calculatedNetBalance);

        const discountDisplay = document.getElementById('discountDisplay');
        const netBalanceDisplay = document.getElementById('netBalanceDisplay');
        const overpaymentDisplay = document.getElementById('overpaymentDisplay');
        const overpaymentWarning = document.getElementById('overpaymentWarning');
        const overpaymentWarningText = document.getElementById('overpaymentWarningText');

        if (discountDisplay) discountDisplay.textContent = formatCheckoutCurrency(applyDiscount ? discountAmount : 0);
        if (netBalanceDisplay) netBalanceDisplay.textContent = formatCheckoutCurrency(calculatedNetBalance);
        if (overpaymentDisplay) {
            overpaymentDisplay.textContent = formatCheckoutCurrency(calculatedOverpayment);
            overpaymentDisplay.style.color = calculatedOverpayment > 0 ? '#dc3545' : '#6c757d';
        }
        if (overpaymentWarning) {
            if (calculatedOverpayment > 0) {
                overpaymentWarning.style.display = 'block';
                if (overpaymentWarningText) {
                    overpaymentWarningText.innerHTML = `
                        Guest paid ${formatCheckoutCurrency(totalPaid)} but only owes ${formatCheckoutCurrency(calculatedNetBalance)}.
                        Overpayment of ${formatCheckoutCurrency(calculatedOverpayment)} will be applied as penalty unless refund is selected.
                    `;
                }
            } else {
                overpaymentWarning.style.display = 'none';
            }
        }

        window._updatedNetBalance = calculatedNetBalance;
        window._updatedOverpayment = calculatedOverpayment;
        window._applyDiscount = applyDiscount;
    };

    const applyDiscountChk = document.getElementById('applyDiscountChk');
    if (applyDiscountChk) {
        applyDiscountChk.addEventListener('change', updateCheckoutDetails);
    }
    window._applyDiscount = false;
    window._updatedNetBalance = initialNetBalance;
    window._updatedOverpayment = initialOverpayment;
}

function setupCheckoutOverpaymentControls(bookingId, checkoutContextCache) {
    const formatInputNumber = (value) => {
        if (value === '' || value === null || value === undefined) return '';
        const num = parseFloat(value);
        if (Number.isNaN(num)) return '';
        return Number.isInteger(num) ? num.toString() : num.toFixed(2);
    };

    const chk = document.getElementById('withRefundChk');
    const wrap = document.getElementById('refundAmtWrap');
    const withRefundRow = document.getElementById('withRefundRow');
    const input = document.getElementById('refundAmountInput');
    const cancellationFeeInput = document.getElementById('cancellationFeeInput');
    if (!cancellationFeeInput) return;

    const getCurrentOverpayment = () => {
        return window._updatedOverpayment !== undefined
            ? window._updatedOverpayment
            : (checkoutContextCache
                ? Math.max(0, checkoutContextCache.totalPaid - (checkoutContextCache.grossTotal - checkoutContextCache.reservationFee))
                : 0);
    };

    const totalPaid = checkoutContextCache ? checkoutContextCache.totalPaid : 0;
    const isEarlyCheckout = checkoutContextCache ? checkoutContextCache.isEarlyCheckout : false;
    let syncingFromRefund = false;
    let syncingFromCancellation = false;

    const syncCancellationFee = () => {
        const currentOverpayment = getCurrentOverpayment();
        if (currentOverpayment <= 0) return;
        if (chk && chk.checked) {
            const refundVal = parseFloat(input && input.value ? input.value : '0') || 0;
            const calc = Math.max(0, currentOverpayment - refundVal);
            if (!syncingFromCancellation) {
                cancellationFeeInput.value = formatInputNumber(calc);
            }
        } else if (!cancellationFeeInput.dataset.manualEdit) {
            cancellationFeeInput.value = formatInputNumber(currentOverpayment);
        }
    };

    const setCancellationFeeReadOnly = () => {
        const currentOverpayment = getCurrentOverpayment();
        const allowManualEdit = isEarlyCheckout || currentOverpayment <= 0 || (chk && chk.checked);
        cancellationFeeInput.readOnly = !allowManualEdit && currentOverpayment > 0;
    };

    const currentOverpayment = getCurrentOverpayment();

    if (withRefundRow) {
        withRefundRow.style.display = currentOverpayment > 0 ? 'block' : 'none';
    }
    if (chk) {
        if (currentOverpayment <= 0) {
            chk.disabled = true;
            chk.checked = false;
            if (wrap) wrap.style.display = 'none';
        } else {
            // Default to refunding the overpayment (e.g. a guest who already
            // paid in full and then checks out early) rather than quietly
            // keeping it as a penalty - staff can still uncheck this to fall
            // back to the old penalty behavior for an actual cancellation fee.
            chk.disabled = false;
            chk.checked = true;
            if (wrap) wrap.style.display = 'block';
            if (input) {
                input.value = formatInputNumber(currentOverpayment);
                input.setAttribute('max', currentOverpayment);
            }
        }
        chk.addEventListener('change', () => {
            if (!chk.disabled) {
                if (wrap) wrap.style.display = chk.checked ? 'block' : 'none';
                if (chk.checked && input) {
                    setTimeout(() => input.focus(), 0);
                    const op = getCurrentOverpayment();
                    if (op > 0) {
                        input.value = formatInputNumber(op);
                        input.setAttribute('max', op);
                    }
                }
                delete cancellationFeeInput.dataset.manualEdit;
                syncCancellationFee();
                setCancellationFeeReadOnly();
            }
        });
    }

    if (input && currentOverpayment > 0) {
        input.setAttribute('max', currentOverpayment);
        input.setAttribute('placeholder', `Max: ${formatCheckoutCurrency(currentOverpayment)}`);
        input.addEventListener('input', () => {
            if (syncingFromCancellation) return;
            const refundVal = parseFloat(input.value || '');
            if (!isNaN(refundVal) && refundVal >= 0) {
                syncingFromRefund = true;
                syncCancellationFee();
                syncingFromRefund = false;
            }
        });
    }

    cancellationFeeInput.addEventListener('input', () => {
        cancellationFeeInput.dataset.manualEdit = '1';
        if (syncingFromRefund || !chk || !chk.checked) return;
        const feeVal = parseFloat(cancellationFeeInput.value || '');
        if (!isNaN(feeVal) && feeVal >= 0 && input) {
            const op = getCurrentOverpayment();
            syncingFromCancellation = true;
            input.value = formatInputNumber(Math.max(0, op - feeVal));
            syncingFromCancellation = false;
        }
    });

    const applyDiscountChk = document.getElementById('applyDiscountChk');
    if (applyDiscountChk && input) {
        applyDiscountChk.addEventListener('change', () => {
            const op = getCurrentOverpayment();
            if (withRefundRow) withRefundRow.style.display = op > 0 ? 'block' : 'none';
            if (op > 0) {
                input.setAttribute('max', op);
                input.setAttribute('placeholder', `Max: ${formatCheckoutCurrency(op)}`);
                if (chk && chk.checked) input.value = formatInputNumber(op);
            }
            delete cancellationFeeInput.dataset.manualEdit;
            syncCancellationFee();
            setCancellationFeeReadOnly();
        });
    }

    if (currentOverpayment > 0) {
        // "With refund" now defaults to checked above, so this should reflect
        // that (cancellation fee = overpayment - refund = 0), not the old
        // always-penalty default - syncCancellationFee() already does that math.
        syncCancellationFee();
    } else {
        cancellationFeeInput.value = '';
    }
    setCancellationFeeReadOnly();
}

async function runCheckoutPreConfirm(bookingId, depositInfo, { allowScopeSelection = true } = {}) {
    const chk = document.getElementById('withRefundChk');
    const input = document.getElementById('refundAmountInput');
    const cancellationFeeInput = document.getElementById('cancellationFeeInput');
    const hasRefund = !!(chk && chk.checked);
    let amount = 0;
    let penaltyAmount = 0;
    let computedOverpayment = 0;

    let checkoutContextCache = window._checkoutContextCache;
    const ensureCheckoutContext = async () => {
        if (checkoutContextCache) return checkoutContextCache;
        checkoutContextCache = await computeCheckoutContext(bookingId);
        return checkoutContextCache;
    };

    const finalNetBalance = window._updatedNetBalance !== undefined
        ? window._updatedNetBalance
        : (checkoutContextCache ? (checkoutContextCache.grossTotal - checkoutContextCache.reservationFee) : 0);
    const finalOverpayment = window._updatedOverpayment !== undefined
        ? window._updatedOverpayment
        : (checkoutContextCache ? Math.max(0, checkoutContextCache.totalPaid - finalNetBalance) : 0);

    if (hasRefund) {
        amount = parseFloat(input && input.value ? input.value : '');
        if (isNaN(amount) || amount < 0) {
            Swal.showValidationMessage('Please enter a valid refund amount.');
            return false;
        }
        // 0 is allowed: the hotel keeps the whole overpayment as a penalty (no refund) - same as unticking "With refund".

        try {
            const context = await ensureCheckoutContext();
            if (!context) {
                Swal.showValidationMessage('Unable to verify payment amount. Please try again.');
                return false;
            }
            const { totalPaid } = context;

            if (amount > totalPaid) {
                Swal.fire({
                    icon: 'warning',
                    title: 'Refund Amount Exceeds Paid Amount',
                    html: `<p>The refund amount (₱${amount.toFixed(2)}) exceeds the total paid amount (₱${totalPaid.toFixed(2)}).</p><p><strong>You cannot refund more than what was paid.</strong></p>`,
                    confirmButtonText: 'OK',
                    confirmButtonColor: '#0d6efd'
                });
                return false;
            }

            if (amount > finalOverpayment) {
                Swal.fire({
                    icon: 'warning',
                    title: 'Refund Amount Exceeds Overpayment',
                    html: `
                        <p>The refund amount (₱${amount.toFixed(2)}) exceeds the overpayment amount (₱${finalOverpayment.toFixed(2)}).</p>
                        <p><strong>You cannot refund more than the overpayment (paid amount minus net amount due).</strong></p>
                        <p style="margin-top:8px; font-size:0.9em; color:#6c757d;">
                            Net Amount Due: ₱${finalNetBalance.toFixed(2)}<br>
                            Total Paid: ₱${totalPaid.toFixed(2)}<br>
                            Maximum Refund: ₱${finalOverpayment.toFixed(2)}
                        </p>
                    `,
                    confirmButtonText: 'OK',
                    confirmButtonColor: '#0d6efd'
                });
                return false;
            }

            computedOverpayment = finalOverpayment;
            penaltyAmount = Math.max(0, finalOverpayment - amount);
        } catch (error) {
            Swal.showValidationMessage('Unable to verify payment amount. Please try again.');
            return false;
        }
    } else {
        computedOverpayment = finalOverpayment;
        if (computedOverpayment > 0) penaltyAmount = computedOverpayment;
    }

    let scope = 'individual';
    if (allowScopeSelection) {
        const sel = document.querySelector('input[name="checkoutScope"]:checked');
        if (sel && (sel.value === 'group' || sel.value === 'individual')) scope = sel.value;
    }

    let cancellationFee = 0;
    if (cancellationFeeInput && cancellationFeeInput.value !== '') {
        cancellationFee = parseFloat(cancellationFeeInput.value) || 0;
        if (cancellationFee < 0) {
            Swal.showValidationMessage('Cancellation fee cannot be negative.');
            return false;
        }
    } else if (!hasRefund && computedOverpayment > 0) {
        cancellationFee = computedOverpayment;
    } else if (hasRefund) {
        cancellationFee = Math.max(0, finalOverpayment - amount);
    }

    const applyDiscount = window._applyDiscount !== undefined ? window._applyDiscount : false;

    // Emergency vs designated-date checkout (calendar only). Absent -> 'now' (unchanged behaviour).
    let checkoutDateMode = 'now';
    const dateModeSel = document.querySelector('input[name="checkoutDateMode"]:checked');
    if (dateModeSel && dateModeSel.value === 'scheduled') checkoutDateMode = 'scheduled';

    // A refund of 0 is a checkout with no refund (the overpayment stays as the penalty).
    return { hasRefund: hasRefund && amount > 0, amount, scope, penaltyAmount: cancellationFee, applyDiscount, checkoutDateMode };
}

function restoreCheckoutModalFocus(focusState) {
    const { openBsModal, bsModalInstance, prevFocusCfg, focustrapDeactivated } = focusState || {};
    if (!openBsModal || !bsModalInstance || !bsModalInstance._config) return;
    try {
        bsModalInstance._config.focus = (prevFocusCfg !== null ? prevFocusCfg : true);
        openBsModal.setAttribute('data-bs-focus', String(prevFocusCfg !== false));
        if (focustrapDeactivated && bsModalInstance._focustrap && typeof bsModalInstance._focustrap.activate === 'function') {
            bsModalInstance._focustrap.activate();
        }
    } catch (e) { /* ignore */ }
}

async function openConfirmCheckoutDialog(bookingId, {
    groupHtml = '',
    allowScopeSelection = true,
    checkoutContext,
    depositInfo,
    depositUnpaidBalance,
    focusState = {},
    dateChoice = null
}) {
    const modalHtml = `
        ${buildCheckoutIntroHtml()}
        ${buildCheckoutDateChoiceHtml(dateChoice)}
        ${buildCheckoutDetailsHtml(checkoutContext)}
        ${groupHtml}
        ${buildCheckoutOverpaymentHtml(checkoutContext)}
        ${buildCheckoutSummaryHtml(checkoutContext, depositUnpaidBalance)}
        <style>
            .swal2-actions { gap: 10px !important; }
            .swal2-actions button { margin: 0 !important; }
        </style>
    `;

    const result = await Swal.fire({
        iconHtml: '<i class="fas fa-clipboard-check" style="color:#0d6efd;"></i>',
        title: 'Confirm Checkout',
        html: modalHtml,
        showCancelButton: true,
        confirmButtonText: 'Proceed to Payment',
        cancelButtonText: 'Cancel',
        width: '750px',
        customClass: {
            popup: 'swal-checkout',
            confirmButton: 'btn btn-primary',
            cancelButton: 'btn btn-secondary'
        },
        buttonsStyling: false,
        showClass: { popup: 'swal2-show' },
        hideClass: { popup: 'swal2-hide' },
        willClose: () => restoreCheckoutModalFocus(focusState),
        focusConfirm: false,
        didOpen: async () => {
            let checkoutContextCache = checkoutContext || await computeCheckoutContext(bookingId);
            if (document.getElementById('checkoutDetailsSection')) {
                setupCheckoutDetailsSection(checkoutContextCache);
            }
            setupCheckoutOverpaymentControls(bookingId, checkoutContextCache);
            window._checkoutContextCache = checkoutContextCache;
            setupCheckoutDateChoiceControls();
        },
        preConfirm: () => runCheckoutPreConfirm(bookingId, depositInfo, { allowScopeSelection })
    });

    if (result.isConfirmed && result.value) {
        beginCheckoutPaymentFlow(bookingId, result.value, depositInfo);
    }
}

async function prepareCheckoutModalData(bookingId) {
    const checkoutContext = await computeCheckoutContext(bookingId);
    const depositInfo = await fetchCheckoutDepositInfo(bookingId);
    const depositUnpaidBalance = checkoutContext ? Math.max(0, checkoutContext.netBalance - checkoutContext.totalPaid) : 0;
    return { checkoutContext, depositInfo, depositUnpaidBalance };
}

function depositAffectsBalance(depositSelection) {
    if (!depositSelection) return false;
    if (depositSelection.action === 'apply_to_balance') return true;
    return depositSelection.action === 'partial_deduct' && !!depositSelection.applyRemainderToBalance;
}

async function processCheckoutDeposit(bookingId, depositSelection) {
    const response = await fetch('/dashboard/booking/refund-security-deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            BookingID: bookingId,
            action: depositSelection.action,
            deductAmount: depositSelection.action === 'partial_deduct' ? depositSelection.deductAmount : 0,
            applyRemainderToBalance: depositSelection.action === 'partial_deduct' ? depositSelection.applyRemainderToBalance : false,
            remarks: depositSelection.remarks
        })
    });
    const result = await response.json();
    if (!result.success) {
        throw new Error(result.message || 'Failed to process security deposit.');
    }
    return result;
}

async function revertCheckoutDeposit(bookingId) {
    try {
        await fetch('/dashboard/booking/revert-security-deposit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ BookingID: bookingId })
        });
    } catch (error) {
        console.error('Failed to revert security deposit after checkout error:', error);
    }
}

function getCheckoutPaymentBalanceFromContext(checkoutContext, applyDiscount = false) {
    if (!checkoutContext) return 0;
    const discount = applyDiscount ? (checkoutContext.discountAmount || 0) : 0;
    return Math.max(0, checkoutContext.grossTotal - checkoutContext.reservationFee - discount - checkoutContext.totalPaid);
}

// A single booking leaving early with "No refund" (the nights not stayed are still billed) or a penalty: bd_checkout.js sets
// window.__bdSingleExtra = { bookingId, extra } so the Payment window asks for that amount too.
function getCheckoutSingleExtra(bookingId) {
    const x = window.__bdSingleExtra;
    return (x && String(x.bookingId) === String(bookingId)) ? (Number(x.extra) || 0) : 0;
}

function getCheckoutPaymentBalanceForBooking(bookingId, checkoutContext, applyDiscount = false) {
    if (!checkoutContext) return 0;
    const discount = applyDiscount ? (checkoutContext.discountAmount || 0) : 0;
    return Math.max(0, checkoutContext.grossTotal + getCheckoutSingleExtra(bookingId) - checkoutContext.reservationFee - discount - checkoutContext.totalPaid);
}

function buildCheckoutPaymentBreakdown(checkoutContext, applyDiscount = false) {
    if (!checkoutContext) {
        return {
            roomAmount: 0,
            extensionAmount: 0,
            serviceAmount: 0,
            reservationFee: 0,
            discountAmount: 0,
            amountPaid: 0,
            isEarlyCheckout: false
        };
    }
    const discount = applyDiscount ? (checkoutContext.discountAmount || 0) : 0;
    return {
        roomAmount: checkoutContext.roomAmountForActualDays || 0,
        extensionAmount: checkoutContext.billedExtensionAmount || 0,
        serviceAmount: checkoutContext.servicesTotal || 0,
        reservationFee: checkoutContext.reservationFee || 0,
        discountAmount: discount,
        amountPaid: checkoutContext.totalPaid || 0,
        isEarlyCheckout: !!checkoutContext.isEarlyCheckout
    };
}

function storePendingRoomMenuCheckout(bookingId, checkoutParams) {
    window._pendingRoomMenuCheckout = {
        bookingId,
        hasRefund: checkoutParams.hasRefund,
        amount: checkoutParams.amount || 0,
        scope: checkoutParams.scope || 'individual',
        penaltyAmount: checkoutParams.penaltyAmount || 0,
        applyDiscount: checkoutParams.applyDiscount || false,
        checkoutDateMode: checkoutParams.checkoutDateMode === 'scheduled' ? 'scheduled' : 'now'
    };
}

async function finalizeRoomMenuCheckoutAfterPayment() {
    const pending = window._pendingRoomMenuCheckout;
    if (!pending) return;

    const checkoutContext = await computeCheckoutContext(pending.bookingId);
    let remainingBalance = getCheckoutPaymentBalanceForBooking(pending.bookingId, checkoutContext, pending.applyDiscount);
    // A one-bill group's main room: what is left is the GROUP's balance, after the nights released by this check-out.
    const gp = (window.__bdGroupPay && String(window.__bdGroupPay.bookingId) === String(pending.bookingId)) ? window.__bdGroupPay : null;
    if (gp) {
        try {
            const gs = await fetch(`/booking/group-summary/${pending.bookingId}?_=${Date.now()}`).then((x) => x.json());
            remainingBalance = Math.max(0, Math.round(((Number(gs && gs.balance) || 0) - (Number(gp.released) || 0)) * 100) / 100);
            // one room leaving: only ITS share has to be settled now; what the other rooms owe stays on the group's bill
            if (gp.leftForOthers != null) remainingBalance = Math.max(0, Math.round((remainingBalance - (Number(gp.leftForOthers) || 0)) * 100) / 100);
        } catch (e) { remainingBalance = 0; }
    }

    // Something is still unpaid after the payment: it is left as the guest's credit (approved by someone), then the check-out goes on.
    if (remainingBalance > 0.005) {
        const approver = await askCreditForBalance(remainingBalance);
        if (!approver) {
            window._pendingRoomMenuCheckout = null;
            window.__bdGroupPay = null;
            return;
        }
        try {
            const pr = await fetch('/booking/process-payment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // (on the group's bill - the main room - when one room of a one-bill group leaves)
                body: JSON.stringify({ bookingId: (gp && gp.payBookingId) || pending.bookingId, paymentAmount: remainingBalance, paymentMethod: 'credit', paymentNotes: `Credit approved by: ${approver}.` })
            });
            const pj = await pr.json();
            if (!pr.ok || !(pj && pj.success)) throw new Error((pj && (pj.message || pj.error)) || 'Credit could not be recorded');
        } catch (e) {
            window._pendingRoomMenuCheckout = null;
            window.__bdGroupPay = null;
            Swal.fire({ icon: 'error', title: 'Not checked out', text: `The balance could not be put on credit (${e.message}).`, heightAuto: false });
            return;
        }
    }

    const {
        bookingId,
        hasRefund,
        amount,
        scope,
        penaltyAmount,
        applyDiscount,
        checkoutDateMode
    } = pending;
    window._pendingRoomMenuCheckout = null;
    window.onPaymentConfirmed = null;
    window.__bdGroupPay = null;
    window.__bdSingleExtra = null;

    startCheckoutProcess(
        bookingId,
        hasRefund,
        amount || 0,
        scope || 'individual',
        penaltyAmount || 0,
        applyDiscount || false,
        null,
        checkoutDateMode || 'now'
    );
}

async function openRoomMenuCheckoutPaymentModal(bookingId, paymentBalance, checkoutContext, applyDiscount, depositInfo) {
    const paymentModalEl = document.getElementById('modal-payment');
    if (!paymentModalEl) {
        const confirmed = paymentBalance > 0
            ? await confirmUnpaidBalanceCheckout(paymentBalance)
            : true;
        if (confirmed) {
            await finalizeRoomMenuCheckoutAfterPayment();
        } else {
            window._pendingRoomMenuCheckout = null;
        }
        return;
    }

    // One room of a one-bill group leaving (bd_checkout.js): the money goes on the group's bill, i.e. the MAIN room (the
    // group's Paid counts the main room's room payments only); the room checked out afterwards is still this one.
    const payTo = (window.__bdGroupPay && String(window.__bdGroupPay.bookingId) === String(bookingId) && window.__bdGroupPay.payBookingId) || bookingId;
    const hiddenBookingIdInput = document.getElementById('hiddenBookingId');
    if (hiddenBookingIdInput) hiddenBookingIdInput.value = payTo;
    const bookingIdInput = document.getElementById('bookingID');
    if (bookingIdInput) bookingIdInput.value = payTo;

    let roomNumber = '';
    try {
        const data = await fetch(`/booking/get-billing/${bookingId}?_=${Date.now()}`).then((r) => r.json());
        roomNumber = data.roomNumber || '';
    } catch (error) {
        console.warn('Unable to load room number for checkout payment modal:', error);
    }
    if (hiddenBookingIdInput) hiddenBookingIdInput.dataset.roomNumber = roomNumber;

    // A one-bill group's main room pays for the whole group (set by bd_checkout.js): its numbers replace this room's own.
    const groupPay = (window.__bdGroupPay && String(window.__bdGroupPay.bookingId) === String(bookingId)) ? window.__bdGroupPay : null;
    const breakdown = groupPay ? Object.assign({}, buildCheckoutPaymentBreakdown(checkoutContext, applyDiscount), groupPay.breakdown) : buildCheckoutPaymentBreakdown(checkoutContext, applyDiscount);
    if (!groupPay) breakdown.roomAmount = (breakdown.roomAmount || 0) + getCheckoutSingleExtra(bookingId);
    const grossBalance = groupPay ? groupPay.balance : getCheckoutPaymentBalanceForBooking(bookingId, checkoutContext, applyDiscount);

    if (depositInfo?.exists && window.PaymentDepositSection) {
        window.PaymentDepositSection.configure({
            bookingId,
            roomNumber,
            depositInfo,
            unpaidBalance: grossBalance
        });
        if (typeof window.PaymentDepositSection.reflectAppliedToSummary === 'function') {
            window.PaymentDepositSection.reflectAppliedToSummary();
        }
    } else if (window.PaymentDepositSection) {
        window.PaymentDepositSection.hide();
    }

    const effectivePaymentBalance = depositInfo?.exists && window.PaymentDepositSection?.isVisible()
        ? (parseFloat(document.getElementById('paymentAmountInput')?.value || paymentBalance) || paymentBalance)
        : paymentBalance;

    if (typeof updatePaymentSummaryCard === 'function') {
        updatePaymentSummaryCard(effectivePaymentBalance, {
            roomNumber,
            ...breakdown
        });
    } else {
        const totalAmountEl = document.getElementById('paymentTotalAmount');
        if (totalAmountEl) {
            totalAmountEl.textContent = effectivePaymentBalance.toLocaleString('en-US', { minimumFractionDigits: 2 });
        }
        const amountInput = document.getElementById('paymentAmountInput');
        if (amountInput) amountInput.value = effectivePaymentBalance;
        const hiddenAmountInput = document.getElementById('paymentAmount');
        if (hiddenAmountInput) hiddenAmountInput.value = effectivePaymentBalance;
    }

    paymentModalEl.dataset.skipPaymentStep = effectivePaymentBalance <= 0 ? 'true' : 'false';
    paymentModalEl.dataset.checkoutPaymentFlow = 'true';
    if (typeof $ !== 'undefined') {
        $(paymentModalEl).find('.payment-amount-group, .payment-method-group, .payment-details-section')
            .toggle(effectivePaymentBalance > 0);
    }
    const confirmBtn = paymentModalEl.querySelector('#confirmPaymentButton');
    const confirmBtnText = confirmBtn?.querySelector('.btn-text');
    if (confirmBtnText) {
        confirmBtnText.textContent = effectivePaymentBalance > 0
            ? 'Confirm Payment & Check Out'
            : 'Confirm & Check Out';
    }
    if (confirmBtn && effectivePaymentBalance <= 0 && depositInfo?.exists) {
        confirmBtn.disabled = false;
        confirmBtn.classList.remove('btn-secondary');
        confirmBtn.classList.add('btn-success');
    }

    // kept in a variable: the hidden handler below compares against it (a function expression's own name is not visible outside it)
    const onCheckoutPaymentConfirmed = function () {
        finalizeRoomMenuCheckoutAfterPayment();
    };
    window.onPaymentConfirmed = onCheckoutPaymentConfirmed;

    const onHidden = function onCheckoutPaymentModalHidden() {
        paymentModalEl.removeEventListener('hidden.bs.modal', onHidden);
        delete paymentModalEl.dataset.checkoutPaymentFlow;
        if (window.onPaymentConfirmed === onCheckoutPaymentConfirmed) {
            window.onPaymentConfirmed = null;
            window._pendingRoomMenuCheckout = null;
            window.__bdGroupPay = null;
            window.__bdSingleExtra = null;
        }
        if (window.PaymentDepositSection) {
            window.PaymentDepositSection.hide();
        }
        if (confirmBtnText) {
            confirmBtnText.textContent = 'Confirm Payment';
        }
    };
    paymentModalEl.addEventListener('hidden.bs.modal', onHidden);

    const paymentModal = bootstrap.Modal.getOrCreateInstance(paymentModalEl);
    paymentModal.show();
}

async function beginCheckoutPaymentFlow(bookingId, checkoutParams, depositInfo) {
    const checkoutContext = await computeCheckoutContext(bookingId);
    if (!checkoutContext) {
        toastError('Checkout', 'Unable to compute checkout details. Please try again.');
        return;
    }
    window._checkoutContextCache = checkoutContext;

    const groupPay = (window.__bdGroupPay && String(window.__bdGroupPay.bookingId) === String(bookingId)) ? window.__bdGroupPay : null;
    const paymentBalance = groupPay ? groupPay.balance : getCheckoutPaymentBalanceForBooking(bookingId, checkoutContext, checkoutParams.applyDiscount);
    storePendingRoomMenuCheckout(bookingId, checkoutParams);

    if (paymentBalance > 0 || depositInfo?.exists) {
        await openRoomMenuCheckoutPaymentModal(
            bookingId,
            paymentBalance,
            checkoutContext,
            checkoutParams.applyDiscount,
            depositInfo
        );
        return;
    }

    await finalizeRoomMenuCheckoutAfterPayment();
}

// Trigger checkout: use SweetAlert with a refund checkbox and amount input
function triggerCheckout(bookingId) {
    // Calendar: the simple KGrand-style check-out window (bd_checkout.js). It hands the cases it does not cover yet
    // (the whole group, groups with a bill per room) back to the old dialog below.
    if (!window.__bdLegacyCheckout && typeof window.bdCheckoutOpen === 'function' && document.getElementById('calendar')) {
        return window.bdCheckoutOpen(bookingId, () => {
            window.__bdLegacyCheckout = true;
            try { triggerCheckout(bookingId); } finally { window.__bdLegacyCheckout = false; }
        });
    }
    // Inject one-time styles for prettier Swal
    if (!document.getElementById('swal-checkout-styles')) {
        const style = document.createElement('style');
        style.id = 'swal-checkout-styles';
        style.textContent = `
            .swal-checkout.swal2-popup{ width:750px !important; max-width:92vw !important; }
            .swal-checkout .swal2-title{ font-size:1.25rem; font-weight:700; color:#2b2f32; margin-top:.25rem; }
            .swal-checkout .section-label{ font-size:.75rem; text-transform:uppercase; letter-spacing:.3px; color:#6c757d; font-weight:600; display:block; margin-bottom:.25rem; text-align:center; }
            .swal-checkout .balance-pill{ display:inline-block; padding:.25rem .5rem; border-radius:999px; background:#f1f3f5; color:#0c5460; font-weight:700; font-size:1.1rem; text-align:center; }
            .swal-checkout .grand-total-pill{ color:#0d6efd !important; }
            .swal-checkout .paid-pill{ color:#28a745 !important; }
            .swal-checkout .balance-pill-red{ color:#dc3545 !important; }
            .swal-checkout .swal2-actions{ margin-top: .75rem; }
            .swal-checkout .choice-row{ margin-top:.5rem; }
            .checkout-detail-row{ display:flex; justify-content:space-between; align-items:baseline; gap:10px; padding:2px 12px; }
            .checkout-detail-row span{ white-space:nowrap; }
            .checkout-detail-row strong{ text-align:right; }
            .checkout-detail-grid{ position:relative; }
            .checkout-detail-grid::before{ content:''; position:absolute; top:0; bottom:0; left:50%; width:1px; background:#dee2e6; }
            .csd-option{ display:flex; align-items:flex-start; gap:.6rem; padding:.6rem .8rem; margin-bottom:.4rem; border:1.5px solid #dee2e6; border-radius:8px; background:#fff; cursor:pointer; transition:border-color .15s, background-color .15s, box-shadow .15s; }
            .csd-option:hover{ border-color:#adb5bd; background:#f1f3f5; }
            .csd-option.csd-option-selected{ border-color:#0c2a42; background:#e8f0f7; box-shadow:0 0 0 2px rgba(12,42,66,.12); }
            .csd-option input[type="radio"]{ flex-shrink:0; width:1.05em; height:1.05em; margin-top:.15em; cursor:pointer; accent-color:#0c2a42; }
            .csd-option-label{ flex:1; cursor:pointer; margin:0; color:#212529; text-align:left; }
            .csd-option-label strong{ display:block; font-size:.9rem; color:#212529; margin-bottom:.1rem; }
            .csd-option-desc{ font-size:.75rem; color:#6c757d; line-height:1.35; }
        `;
        document.head.appendChild(style);
    }

    // Workaround: Disable Bootstrap modal focus trap while Swal is open
    const openBsModal = document.querySelector('.modal.show');
    let bsModalInstance = null;
    let prevFocusCfg = null;
    let focustrapDeactivated = false;
    if (openBsModal && typeof bootstrap !== 'undefined' && bootstrap.Modal) {
        try {
            bsModalInstance = bootstrap.Modal.getInstance(openBsModal);
            if (bsModalInstance && bsModalInstance._config) {
                prevFocusCfg = bsModalInstance._config.focus;
                bsModalInstance._config.focus = false;
            }
            openBsModal.setAttribute('data-bs-focus', 'false');
            // Explicitly deactivate Bootstrap's internal FocusTrap if present
            if (bsModalInstance && bsModalInstance._focustrap && typeof bsModalInstance._focustrap.deactivate === 'function') {
                bsModalInstance._focustrap.deactivate();
                focustrapDeactivated = true;
            }
        } catch (e) { /* ignore */ }
    }

    const focusState = { openBsModal, bsModalInstance, prevFocusCfg, focustrapDeactivated };

    // Emergency / designated-date choice: only present when checkout was opened from the calendar.
    const checkoutBtn = document.getElementById(`btnCheckout-${bookingId}`);
    const dateChoice = (checkoutBtn && checkoutBtn.getAttribute('data-ec-choice') === '1')
        ? {
            scheduled: checkoutBtn.getAttribute('data-ec-scheduled') || '',
            overdue: checkoutBtn.getAttribute('data-ec-overdue') === '1'
        }
        : null;

    fetch(`/payments/group-breakdown/${bookingId}`, { method: 'GET', headers: { 'Content-Type': 'application/json' } })
        .then(r => r.ok ? r.json() : null)
        .then(async (groupData) => {
            const isGroupBooking = !!(groupData && groupData.success && groupData.isGroup);
            // The user already picked "the whole group" in the new check-out window -> don't ask the scope again.
            const forcedScope = window.__bdForceScope || null;
            window.__bdForceScope = null;
            const groupHtml = (isGroupBooking && (forcedScope === 'group' || forcedScope === 'individual')) ? `
                <div style="display:none;"><input type="radio" name="checkoutScope" value="${forcedScope}" checked></div>
                <p style="text-align:center; margin:8px 0 0; font-weight:600; color:#0c2a42;">${forcedScope === 'group' ? 'Checking out the whole group' : 'Checking out this room only'}</p>
            ` : isGroupBooking ? `
                <div style="text-align:left; margin-top:10px;">
                    <label class="form-label" style="margin-bottom:4px;">Checkout Scope</label>
                    <div class="form-check">
                        <input class="form-check-input" type="radio" name="checkoutScope" id="scopeIndividual" value="individual" checked>
                        <label class="form-check-label" for="scopeIndividual">This booking only</label>
                    </div>
                    <div class="form-check">
                        <input class="form-check-input" type="radio" name="checkoutScope" id="scopeGroup" value="group">
                        <label class="form-check-label" for="scopeGroup">Entire group</label>
                    </div>
                </div>
            ` : '';
            const { checkoutContext, depositInfo, depositUnpaidBalance } = await prepareCheckoutModalData(bookingId);
            await openConfirmCheckoutDialog(bookingId, {
                groupHtml,
                allowScopeSelection: isGroupBooking,
                checkoutContext,
                depositInfo,
                depositUnpaidBalance,
                focusState,
                dateChoice
            });
        })
        .catch(async () => {
            const { checkoutContext, depositInfo, depositUnpaidBalance } = await prepareCheckoutModalData(bookingId);
            await openConfirmCheckoutDialog(bookingId, {
                groupHtml: '',
                allowScopeSelection: false,
                checkoutContext,
                depositInfo,
                depositUnpaidBalance,
                focusState,
                dateChoice
            });
        });
}

// Handle checkout process
function startCheckoutProcess(bookingId, hasRefund, refundAmount = 0, scope = 'individual', penaltyAmount = 0, applyDiscount = false, depositSelection = null, checkoutDateMode = 'now') {
    const showProcessing = () => {
        Swal.fire({
            title: 'Processing Checkout...',
            text: 'Please wait while we process your checkout.',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });
    };

    const runCheckoutApi = () => fetch('/booking/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId, scope, hasRefund, refundAmount, penaltyAmount, applyDiscount, checkoutDateMode, keepBookedNights: window.__bdKeepNights === true })
    })
        .then(r => {
            if (!r.ok) {
                return r.json().then(err => Promise.reject(err));
            }
            return r.json();
        })
        .then(resp => {
            if (!resp || !resp.success) {
                throw new Error(resp?.message || 'Checkout failed');
            }
            return resp;
        });

    const finishSuccess = (resp) => {
        Swal.close();
        toastSuccess('Checkout', resp.message || 'Checkout completed successfully.');
        // inside the Dashboard's frame: tell the Dashboard first, so its (invisible) layer over the building is removed
        try { if (window.parent !== window) window.parent.postMessage({ type: 'bd-closed' }, window.location.origin); } catch (e) { /* ignore */ }
        setTimeout(() => { location.reload(); }, 600);
    };

    const finishError = (err, extraMessage = '') => {
        console.error('Checkout error:', err);
        Swal.close();
        const baseMessage = err?.message || err?.error || 'Failed to checkout. Please try again.';
        toastError('Checkout', extraMessage ? `${baseMessage} ${extraMessage}` : baseMessage);
    };

    showProcessing();

    if (depositSelection && depositAffectsBalance(depositSelection)) {
        processCheckoutDeposit(bookingId, depositSelection)
            .then(() => runCheckoutApi())
            .then((resp) => finishSuccess(resp))
            .catch(async (err) => {
                await revertCheckoutDeposit(bookingId);
                finishError(err, 'Security deposit changes were rolled back.');
            });
        return;
    }

    if (depositSelection) {
        let checkoutCompleted = false;
        runCheckoutApi()
            .then((checkoutResp) => {
                checkoutCompleted = true;
                return processCheckoutDeposit(bookingId, depositSelection).then(() => checkoutResp);
            })
            .then((resp) => finishSuccess(resp))
            .catch((err) => {
                finishError(
                    err,
                    checkoutCompleted
                        ? 'Checkout completed, but the security deposit still needs manual processing.'
                        : ''
                );
            });
        return;
    }

    runCheckoutApi()
        .then((resp) => finishSuccess(resp))
        .catch((err) => finishError(err));
}

// Function to show payments
function showPayments(bookingId) {
    // Remove any existing payments modal
    const existingModal = document.getElementById(`paymentsModal_${bookingId}`);
    if (existingModal) {
        existingModal.remove();
    }

    // Create payments modal HTML
    const modalHTML = `
    <div class="modal fade" id="paymentsModal_${bookingId}" tabindex="-1" aria-labelledby="paymentsModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
        <div class="modal-dialog modal-dialog-centered modal-xl">
            <div class="modal-content" style="background-color: #ffffff; border: 4px solid transparent;">
                
                <!-- Modal Header -->
                <div class="modal-header py-2" style="background-color: #0c2a42; border-bottom: 1px solid #eeeeee;">
                    <h6 class="modal-title mb-0" style="color: #ffffff;">
                        <i class="fas fa-credit-card me-2"></i>
                        <strong>Payment Details</strong>
                    </h6>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                
                <!-- Modal Body -->
                <div class="modal-body p-3" style="background-color: #ffffff; color: #495057;">
                    <!-- Loading indicator -->
                    <div id="payments-loading-${bookingId}" class="text-center py-4">
                        <div class="spinner-border text-primary" role="status">
                            <span class="visually-hidden">Loading...</span>
                        </div>
                        <p class="mt-2 text-muted">Loading payment details...</p>
                    </div>
                    
                    
                    <!-- Payment Items Table -->
                    <div id="payment-items-${bookingId}" style="display: none;">
                        <h6 class="mb-3">
                            <i class="fas fa-list me-1"></i>Charges & Payments
                        </h6>
                        
                        <!-- Charges Section -->
                        <div class="mb-3">
                            <h6 class="text-primary mb-2">
                                <i class="fas fa-receipt me-1"></i>Charges
                        </h6>
                        <div class="table-responsive">
                            <table class="table table-bordered" style="background-color: white !important;">
                                <thead style="background-color: white !important;">
                                    <tr style="background-color: white !important;">
                                        <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Item</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Amount</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Status</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Remarks</th>
                                        </tr>
                                    </thead>
                                    <tbody id="charges-items-table-${bookingId}" style="background-color: white !important;">
                                        <!-- Charges will be populated here -->
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <!-- Security Deposits Section (separate from room payments) -->
                        <div class="mb-3" id="security-deposits-section-${bookingId}" style="display: none;">
                            <h6 class="mb-2" style="color: #0c2a42;">
                                <i class="fas fa-shield-alt me-1"></i>Security Deposits
                            </h6>
                            <div class="table-responsive">
                                <table class="table table-bordered" style="background-color: white !important;">
                                    <thead style="background-color: white !important;">
                                        <tr style="background-color: white !important;">
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Amount</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Status</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Deducted</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">To Balance</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Cash Refund</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Method</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Remarks</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Collected</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Refunded</th>
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody id="security-deposits-table-${bookingId}" style="background-color: white !important;"></tbody>
                                </table>
                            </div>
                        </div>
                        
                        <!-- Payments Section -->
                        <div class="mb-3">
                            <h6 class="text-success mb-2">
                                <i class="fas fa-money-bill-wave me-1"></i>Payments Made
                            </h6>
                            <div class="table-responsive">
                                <table class="table table-bordered" style="background-color: white !important;">
                                    <thead style="background-color: white !important;">
                                        <tr style="background-color: white !important;">
                                            <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Payment Type</th>
                                        <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Amount</th>
                                        <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Status</th>
                                        <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Method</th>
                                        <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Remarks</th>
                                        <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Payment Date</th>
                                        <th style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">Processed By</th>
                                    </tr>
                                </thead>
                                    <tbody id="payments-table-${bookingId}" style="background-color: white !important;">
                                        <!-- Payments will be populated here -->
                                </tbody>
                            </table>
                            </div>
                        </div>
                        
                        <!-- Payment Summary at Bottom -->
                        <div id="payment-summary-${bookingId}" class="mt-3" style="display: none;">
                <div class="row">
                    <div class="col-md-3">
                        <div class="text-center py-1">
                            <div class="text-primary mb-0" style="font-size: 0.7rem;">
                                <i class="fas fa-receipt me-1"></i>Total Amount
                            </div>
                            <div class="text-primary mb-0" id="total-amount-${bookingId}" style="font-size: 1rem;">₱0.00</div>
                        </div>
                    </div>
                    <div class="col-md-3">
                        <div class="text-center py-1">
                            <div class="text-success mb-0" style="font-size: 0.7rem;">
                                <i class="fas fa-check-circle me-1"></i>Total Paid
                            </div>
                            <div class="text-success mb-0" id="total-paid-${bookingId}" style="font-size: 1rem;">₱0.00</div>
                        </div>
                    </div>
                    <div class="col-md-3">
                        <div class="text-center py-1">
                            <div class="text-warning mb-0" style="font-size: 0.7rem;">
                                <i class="fas fa-tag me-1"></i>Discount
                            </div>
                            <div class="text-warning mb-0" id="total-discount-${bookingId}" style="font-size: 1rem;">₱0.00</div>
                        </div>
                    </div>
                    <div class="col-md-3">
                        <div class="text-center py-1">
                            <div class="text-danger mb-0" style="font-size: 0.7rem;">
                                <i class="fas fa-exclamation-circle me-1"></i>Balance
                            </div>
                            <div class="text-danger mb-0" id="balance-due-${bookingId}" style="font-size: 1rem;">₱0.00</div>
                        </div>
                    </div>
                </div>
                        </div>
                    </div>
                    
                    <!-- No payments message -->
                    <div id="no-payments-${bookingId}" style="display: none;" class="text-center py-4">
                        <i class="fas fa-receipt fa-3x text-muted mb-3"></i>
                        <h6 class="text-muted">No payment items found</h6>
                        <p class="text-muted small">All charges will appear here once they are recorded.</p>
                    </div>
                </div>
                
                <!-- Modal Footer -->
                <div class="modal-footer py-2" style="background: linear-gradient(135deg, #ffffff 0%, #ffffff 100%); border-top: 1px solid #495057;">
                    <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
                </div>
            </div>
        </div>
    </div>
    `;

    // Add modal to body
    document.body.insertAdjacentHTML('beforeend', modalHTML);

    // Show the modal
    const modal = document.getElementById(`paymentsModal_${bookingId}`);
    const bootstrapModal = new bootstrap.Modal(modal);

    // Force this modal ABOVE every currently-open modal (Room Reservation
    // Details, and on the Check-out tab the checkout/payment modal too),
    // otherwise it can render on a lower layer than the modal that opened it.
    const liftPaymentsModal = () => {
        let maxZ = 1055;
        document.querySelectorAll('.modal.show').forEach((m) => {
            if (m === modal) return;
            const z = parseInt(window.getComputedStyle(m).zIndex, 10);
            if (Number.isFinite(z)) maxZ = Math.max(maxZ, z);
        });
        const top = maxZ + 20;
        modal.style.setProperty('z-index', String(top), 'important');
        const backdrops = document.querySelectorAll('.modal-backdrop.show');
        if (backdrops.length) {
            backdrops[backdrops.length - 1].style.setProperty('z-index', String(top - 5), 'important');
        }
    };

    raiseStackedModal(modal, 1065);
    modal.addEventListener('shown.bs.modal', liftPaymentsModal, { once: true });
    bootstrapModal.show();
    liftPaymentsModal();
    setTimeout(liftPaymentsModal, 60);

    // Load payment data
    loadPaymentData(bookingId);

    // Clean up modal when hidden
    modal.addEventListener('hidden.bs.modal', function () {
        modal.remove();
    });
}

// Render security deposits in the Payments modal (from security_deposits table)
function renderSecurityDepositsInModal(bookingId, depositData) {
    const section = document.getElementById(`security-deposits-section-${bookingId}`);
    const tbody = document.getElementById(`security-deposits-table-${bookingId}`);
    if (!section || !tbody) return;

    const records = depositData?.records || [];
    tbody.innerHTML = '';

    if (!records.length) {
        section.style.display = 'none';
        return;
    }

    const formatMoney = (val) => `₱${(parseFloat(val) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
    const formatDate = (val) => val
        ? new Date(val).toLocaleString('en-PH', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true })
        : '-';

    section.style.display = 'block';
    records.forEach(record => {
        const row = document.createElement('tr');
        row.style.backgroundColor = 'white';
        const isHeld = record.status === 'held';
        const statusHtml = isHeld
            ? '<span class="text-info">Held</span>'
            : '<span class="text-success">Refunded</span>';
        row.innerHTML = `
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: right; color: black;">${formatMoney(record.amount)}</td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center;">${statusHtml}</td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: right; color: black;">${record.deductionAmount > 0 ? formatMoney(record.deductionAmount) : '-'}</td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: right; color: black;">${record.appliedToBalance > 0 ? formatMoney(record.appliedToBalance) : '-'}</td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: right; color: black;">${record.cashRefundAmount > 0 ? formatMoney(record.cashRefundAmount) : '-'}</td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black;">${record.paymentMethod || 'cash'}</td>
            <td style="border: 1px solid #dee2e6; padding: 8px; color: black;">${record.remarks || '-'}</td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black;">
                <div>${formatDate(record.collectedAt)}</div>
                <small class="text-muted">${record.collectedBy || '-'}</small>
            </td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black;">
                <div>${formatDate(record.refundedAt)}</div>
                <small class="text-muted">${record.refundedBy || '-'}</small>
            </td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center;">
                ${!isHeld ? `<button type="button" class="btn btn-outline-warning btn-sm" onclick="undoSecurityDepositRefund('${bookingId}')" title="Undo refund and return deposit to held"><i class="fas fa-undo me-1"></i>Undo</button>` : '-'}
            </td>
        `;
        tbody.appendChild(row);
    });
}

// Undo a mistaken security deposit refund (returns deposit to held)
async function undoSecurityDepositRefund(bookingId) {
    const confirm = await Swal.fire({
        title: 'Undo Deposit Refund?',
        html: 'This will return the security deposit to <strong>Held</strong> status.<br><br>If deposit was applied to balance, that payment will also be removed.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ffc107',
        confirmButtonText: 'Yes, undo refund',
        cancelButtonText: 'Cancel'
    });

    if (!confirm.isConfirmed) return;

    try {
        const response = await fetch('/dashboard/booking/revert-security-deposit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ BookingID: bookingId })
        });
        const result = await response.json();

        if (!result.success) {
            Swal.fire('Error', result.message || 'Failed to undo deposit refund.', 'error');
            return;
        }

        Swal.fire('Done', result.message || 'Deposit refund undone.', 'success');

        if (typeof loadPaymentData === 'function' && document.getElementById(`paymentsModal_${bookingId}`)) {
            loadPaymentData(bookingId);
        }
        if (typeof calculateBalance === 'function') {
            calculateBalance(bookingId);
        }
    } catch (err) {
        console.error('Undo security deposit refund error:', err);
        Swal.fire('Error', 'An error occurred while undoing the deposit refund.', 'error');
    }
}

window.undoSecurityDepositRefund = undoSecurityDepositRefund;

// Function to load payment data
async function loadPaymentData(bookingId) {
    try {
        // Show loading indicator
        const loadingDiv = document.getElementById(`payments-loading-${bookingId}`);
        const summaryDiv = document.getElementById(`payment-summary-${bookingId}`);
        const itemsDiv = document.getElementById(`payment-items-${bookingId}`);
        const noPaymentsDiv = document.getElementById(`no-payments-${bookingId}`);
        
        if (loadingDiv) loadingDiv.style.display = 'block';
        if (summaryDiv) summaryDiv.style.display = 'none';
        if (itemsDiv) itemsDiv.style.display = 'none';
        if (noPaymentsDiv) noPaymentsDiv.style.display = 'none';

        // Try to fetch data from APIs, with fallback to mock data
        let allPaymentItems = [];
        let hasApiData = false;
        let groupData = null;

        try {
            // First, try to fetch group breakdown to see if this is a group booking
            const groupBreakdownResponse = await fetch(`/payments/group-breakdown/${bookingId}`, {
                method: 'GET',
                headers: { 'Content-Type': 'application/json' }
            });

            if (groupBreakdownResponse.ok) {
                groupData = await groupBreakdownResponse.json();
                
                // Only process if it's actually a group booking
                if (!groupData.success || !groupData.isGroup) {
                    groupData = null; // Not a group booking
                }
            }

            // If it's a group booking, use group data
            if (groupData && groupData.success && groupData.isGroup) {
                // Process group bookings
                groupData.bookings.forEach(booking => {
                    // Add room cost for this booking
                    if (booking.ROOM_TOTAL > 0) {
                        allPaymentItems.push({
                            type: 'room',
                            item_name: `Room ${booking.ROOM_NUMBER}`,
                            description: `Room ${booking.ROOM_NUMBER} - ${booking.QTY || 0} day(s)`,
                            amount: parseFloat(booking.ROOM_TOTAL || 0),
                            status: booking.ROOM_PAYMENT_STATUS || 'unpaid',
                            payment_date: null,
                            icon: 'fa-bed',
                            processed_by: '-',
                            payment_method: '-',
                            remarks: '-',
                            bookingId: booking.BOOKING_ID,
                            roomNumber: booking.ROOM_NUMBER
                        });
                    }
                });

                // Add services for all group bookings
                if (groupData.services && groupData.services.length > 0) {
                    groupData.services.forEach(service => {
                        const isCancelled = service.ACTIVE === 0;
                        const serviceStatus = isCancelled ? 'Cancelled' : (service.STATUS || 'unpaid');
                        
                        allPaymentItems.push({
                            type: 'service',
                            item_name: `${service.SERVICE_NAME || 'Service'} (Room ${service.ROOM_NUMBER})`,
                            description: `Service - Qty: ${service.QTY || 1}`,
                            amount: parseFloat(service.TOTAL_COST || 0),
                            status: serviceStatus,
                            payment_date: isCancelled ? service.EDITED_DT : null,
                            icon: 'fa-concierge-bell',
                            processed_by: isCancelled ? service.EDITED_BY_NAME : '-',
                            payment_method: '-',
                            remarks: isCancelled ? service.REMARKS : '-',
                            isCancelled: isCancelled,
                            bookingId: service.BOOKING_ID,
                            roomNumber: service.ROOM_NUMBER
                        });
                    });
                }

                // Add extensions for all group bookings
                if (groupData.extensions && groupData.extensions.length > 0) {
                    groupData.extensions.forEach(extension => {
                        const isCancelled = extension.ACTIVE === 0;
                        const extensionStatus = isCancelled ? 'Cancelled' : (extension.PAYMENT_STATUS || 'unpaid');
                        
                        allPaymentItems.push({
                            type: 'extension',
                            item_name: `Room Extension (Room ${extension.ROOM_NUMBER})`,
                            description: `Extended stay - ${extension.QTY || 0} day(s)`,
                            amount: parseFloat(extension.COST || 0),
                            status: extensionStatus,
                            payment_date: isCancelled ? extension.EDITED_DT : null,
                            icon: 'fa-calendar-plus',
                            processed_by: isCancelled ? extension.EDITED_BY_NAME : '-',
                            payment_method: '-',
                            remarks: isCancelled ? extension.REMARKS : '-',
                            isCancelled: isCancelled,
                            bookingId: extension.BOOKING_ID,
                            roomNumber: extension.ROOM_NUMBER
                        });
                    });
                }

                // Add cancellation penalty for all group bookings
                if (groupData.bookings && groupData.bookings.length > 0) {
                    groupData.bookings.forEach(booking => {
                        if (booking.CANCELLATION_PENALTY > 0) {
                            const cancellationPenalty = parseFloat(booking.CANCELLATION_PENALTY || 0);
                            
                            // Find corresponding payment for cancellation fee
                            let cancellationPayment = null;
                            if (groupData.payments && groupData.payments.length > 0) {
                                cancellationPayment = groupData.payments.find(p => 
                                    (p.PAYMENT_TYPE === 'cancellation_fee') &&
                                    p.BOOKING_ID === booking.BOOKING_ID
                                );
                            }
                            
                            // Determine status based on payment
                            let cancellationStatus = 'unpaid';
                            if (cancellationPayment) {
                                const paidAmount = parseFloat(cancellationPayment.AMOUNT_PAID || 0);
                                if (paidAmount >= cancellationPenalty) {
                                    cancellationStatus = 'paid';
                                } else if (paidAmount > 0) {
                                    cancellationStatus = 'partial';
                                }
                            } else {
                                // If there's no dedicated cancellation_fee payment but the booking balance is zero or less,
                                // consider the cancellation fee as fully paid (covered by room payments).
                                const bookingBalance = parseFloat(booking.BALANCE || 0);
                                if (!isNaN(bookingBalance) && bookingBalance <= 0) {
                                    cancellationStatus = 'paid';
                                }
                            }
                            
                            allPaymentItems.push({
                                type: 'penalty',
                                item_name: `Cancellation Fee (Room ${booking.ROOM_NUMBER})`,
                                description: 'Cancellation penalty charge',
                                amount: cancellationPenalty,
                                status: cancellationStatus,
                                payment_date: cancellationPayment ? cancellationPayment.PAYMENT_DATE : null,
                                icon: 'fa-exclamation-triangle',
                                processed_by: cancellationPayment ? cancellationPayment.NAME || 'System' : '-',
                                payment_method: cancellationPayment ? cancellationPayment.PAYMENT_METHOD : '-',
                                remarks: cancellationPayment ? cancellationPayment.REMARKS : '-',
                                bookingId: booking.BOOKING_ID,
                                roomNumber: booking.ROOM_NUMBER
                            });
                        }
                    });
                }

                // Add payments for all group bookings
                if (groupData.payments && groupData.payments.length > 0) {
                    groupData.payments.forEach(payment => {
                        if (payment.PAYMENT_TYPE && 
                            (payment.PAYMENT_TYPE.toLowerCase() === 'discount' || 
                             payment.PAYMENT_TYPE.toLowerCase() === 'reservation_fee')) {
                            return; // Skip discount and reservation_fee
                        }
                        
                        allPaymentItems.push({
                            type: 'payment',
                            payment_type: payment.PAYMENT_TYPE,
                            item_name: `Payment - Room ${payment.ROOM_NUMBER}`,
                            description: payment.REMARKS || payment.PAYMENT_METHOD || 'Payment',
                            amount: parseFloat(payment.AMOUNT_PAID || 0),
                            // Mark both positive payments and refunds (negative) as paid
                            // as long as they have a payment date
                            status: (parseFloat(payment.AMOUNT_PAID || 0) !== 0 && payment.PAYMENT_DATE) ? 'paid' : 'unpaid',
                            payment_date: payment.PAYMENT_DATE,
                            icon: getPaymentIcon(payment.PAYMENT_TYPE),
                            processed_by: payment.NAME || 'System',
                            payment_method: payment.PAYMENT_METHOD || '-',
                            remarks: payment.REMARKS || '-',
                            bookingId: payment.BOOKING_ID,
                            roomNumber: payment.ROOM_NUMBER
                        });
                    });
                }

                // Update modal title to show group name
                const modalHeader = document.querySelector(`#paymentsModal_${bookingId} .modal-title strong`);
                if (modalHeader && groupData.groupName) {
                    modalHeader.textContent = `Payment Details - ${groupData.groupName}`;
                }

                hasApiData = true;
            } else {
                // Not a group booking, use regular breakdown
            const [paymentsResponse, breakdownResponse] = await Promise.all([
                fetch(`/payments/get-payments/${bookingId}`, {
                    method: 'GET',
                    headers: { 'Content-Type': 'application/json' }
                }),
                fetch(`/payments/breakdown/${bookingId}`, {
                    method: 'GET',
                    headers: { 'Content-Type': 'application/json' }
                })
            ]);

            if (paymentsResponse.ok) {
                const paymentsDataResponse = await paymentsResponse.json();
                
                // Extract the data array from the response
                const paymentsData = (paymentsDataResponse && paymentsDataResponse.data) ? paymentsDataResponse.data : (Array.isArray(paymentsDataResponse) ? paymentsDataResponse : []);
                
                // Add payments from payments table (exclude discount and reservation_fee)
                if (paymentsData && paymentsData.length > 0) {
                    paymentsData.forEach(payment => {
                        // Skip discount and reservation_fee entries
                        if (payment.PAYMENT_TYPE && 
                            (payment.PAYMENT_TYPE.toLowerCase() === 'discount' || 
                             payment.PAYMENT_TYPE.toLowerCase() === 'reservation_fee')) {
                            return; // Skip this payment
                        }
                        
                // Determine payment status more accurately
                let paymentStatus = 'unpaid';
                const amountPaid = parseFloat(payment.AMOUNT_PAID || 0);
                // Treat both positive payments and refunds (negative amounts) as paid entries
                // as long as they have a payment date
                if (amountPaid !== 0 && payment.PAYMENT_DATE) {
                    paymentStatus = 'paid';
                }
                        
                allPaymentItems.push({
                    type: 'payment',
                    payment_type: payment.PAYMENT_TYPE,
                    item_name: getPaymentTypeName(payment.PAYMENT_TYPE),
                    description: payment.REMARKS || payment.PAYMENT_METHOD || 'Payment',
                    amount: amountPaid,
                    status: paymentStatus,
                    payment_date: payment.PAYMENT_DATE,
                    icon: getPaymentIcon(payment.PAYMENT_TYPE),
                    processed_by: payment.NAME || 'System',
                    payment_method: payment.PAYMENT_METHOD || '-',
                    remarks: payment.REMARKS || '-'
                });
                    });
                    hasApiData = true;
                    }
                }

                if (breakdownResponse.ok) {
                const breakdownData = await breakdownResponse.json();
                
                // Add breakdown items if available
                if (breakdownData && breakdownData.success) {
                    // Add room cost
                    if (breakdownData.booking && breakdownData.booking.ROOM_TOTAL > 0) {
                        // Use actual payment status from billing table
                        const roomStatus = breakdownData.booking.ROOM_PAYMENT_STATUS || 'unpaid';
                        
                        // The room payment of this booking: a payment of type room (payments no longer carry a BILLING_ID)
                        let roomPayment = null;
                        if (breakdownData.payments && breakdownData.payments.length > 0) {
                            roomPayment = breakdownData.payments.find(p => 
                                p.PAYMENT_TYPE === 'room_payment' || 
                                p.PAYMENT_TYPE === 'room'
                            );
                        }
                        
                        allPaymentItems.push({
                            type: 'room',
                            item_name: 'Room Cost',
                            description: `Room ${breakdownData.booking.ROOM_NUMBER || 'N/A'} - ${breakdownData.booking.QTY || 0} day(s)`,
                            amount: parseFloat(breakdownData.booking.ROOM_TOTAL || 0),
                            status: roomStatus,
                            payment_date: roomPayment ? roomPayment.PAYMENT_DATE : null,
                            icon: 'fa-bed',
                            processed_by: roomPayment ? roomPayment.NAME || 'System' : '-',
                            payment_method: roomPayment ? roomPayment.PAYMENT_METHOD : '-',
                            remarks: roomPayment ? roomPayment.REMARKS : '-'
                        });
                    }

                    // Add services
                    if (breakdownData.services && breakdownData.services.length > 0) {
                        breakdownData.services.forEach(service => {
                            // Check if service is cancelled (ACTIVE = 0)
                            const isCancelled = service.ACTIVE === 0;
                            
                            // Use actual status from booking_service table, but show "Cancelled" if ACTIVE = 0
                            const serviceStatus = isCancelled ? 'Cancelled' : (service.STATUS || 'unpaid');
                            
                            // Find corresponding payment for this service using specific BOOKING_SERVICE_ID
                            let servicePayment = null;
                            if (!isCancelled && breakdownData.payments && breakdownData.payments.length > 0) {
                                // Find by specific BOOKING_SERVICE_ID
                                if (service.BOOKING_SERVICE_ID) {
                                    servicePayment = breakdownData.payments.find(p => 
                                        p.BOOKING_SERVICE_ID && p.BOOKING_SERVICE_ID == service.BOOKING_SERVICE_ID
                                    );
                                }
                            }
                            
                            allPaymentItems.push({
                                type: 'service',
                                item_name: service.SERVICE_NAME || 'Service',
                                description: `Service - Qty: ${service.QTY || 1}`,
                                amount: parseFloat(service.TOTAL_COST || 0),
                                status: serviceStatus,
                                payment_date: isCancelled ? service.EDITED_DT : (servicePayment ? servicePayment.PAYMENT_DATE : null),
                                icon: 'fa-concierge-bell',
                                processed_by: isCancelled ? service.EDITED_BY_NAME : (servicePayment ? servicePayment.NAME || 'System' : '-'),
                                payment_method: isCancelled ? '-' : (servicePayment ? servicePayment.PAYMENT_METHOD : '-'),
                                remarks: isCancelled ? service.REMARKS : (servicePayment ? servicePayment.REMARKS : '-'),
                                isCancelled: isCancelled // Add flag to identify cancelled services
                            });
                        });
                    }

                    // Add extensions
                    if (breakdownData.extensions && breakdownData.extensions.length > 0) {
                        breakdownData.extensions.forEach(extension => {
                            // Check if extension is cancelled (ACTIVE = 0)
                            const isCancelled = extension.ACTIVE === 0;
                            
                            // Use actual status from booking_extension table, but show "Cancelled" if ACTIVE = 0
                            const extensionStatus = isCancelled ? 'Cancelled' : (extension.PAYMENT_STATUS || 'unpaid');
                            
                            // Find corresponding payment for this extension
                            let extensionPayment = null;
                            if (!isCancelled && breakdownData.payments && breakdownData.payments.length > 0) {
                                extensionPayment = breakdownData.payments.find(p => 
                                    p.PAYMENT_TYPE === 'extension_payment' || 
                                    p.PAYMENT_TYPE === 'extension' ||
                                    (p.BOOKING_EXTENSION_ID && p.BOOKING_EXTENSION_ID > 0)
                                );
                            }
                            
                            allPaymentItems.push({
                                type: 'extension',
                                item_name: 'Room Extension',
                                description: `Extended stay - ${extension.QTY || 0} day(s)`,
                                amount: parseFloat(extension.COST || 0),
                                status: extensionStatus,
                                payment_date: isCancelled ? extension.EDITED_DT : (extensionPayment ? extensionPayment.PAYMENT_DATE : null),
                                icon: 'fa-calendar-plus',
                                processed_by: isCancelled ? extension.EDITED_BY_NAME : (extensionPayment ? extensionPayment.NAME || 'System' : '-'),
                                payment_method: isCancelled ? '-' : (extensionPayment ? extensionPayment.PAYMENT_METHOD : '-'),
                                remarks: isCancelled ? extension.REMARKS : (extensionPayment ? extensionPayment.REMARKS : '-'),
                                isCancelled: isCancelled // Add flag to identify cancelled extensions
                            });
                        });
                    }

                    // Add cancellation penalty from billing table
                    if (breakdownData.booking && breakdownData.booking.CANCELLATION_PENALTY > 0) {
                        const cancellationPenalty = parseFloat(breakdownData.booking.CANCELLATION_PENALTY || 0);
                        
                        // Find corresponding payment for cancellation fee
                        let cancellationPayment = null;
                        if (breakdownData.payments && breakdownData.payments.length > 0) {
                            cancellationPayment = breakdownData.payments.find(p => 
                                p.PAYMENT_TYPE === 'cancellation_fee' || p.PAYMENT_TYPE === 'penalty'
                            );
                        }
                        
                        // Determine status based on payment
                        let cancellationStatus = 'unpaid';
                        if (cancellationPayment) {
                            const paidAmount = parseFloat(cancellationPayment.AMOUNT_PAID || 0);
                            if (paidAmount >= cancellationPenalty) {
                                cancellationStatus = 'paid';
                            } else if (paidAmount > 0) {
                                cancellationStatus = 'partial';
                            }
                        } else if (breakdownData.booking && !isNaN(parseFloat(breakdownData.booking.BALANCE))) {
                            // If there's no dedicated cancellation_fee payment but the overall booking balance is
                            // zero or less, treat the cancellation fee as paid (covered by room payments).
                            const bookingBalance = parseFloat(breakdownData.booking.BALANCE || 0);
                            if (bookingBalance <= 0) {
                                cancellationStatus = 'paid';
                            }
                        }
                        
                        allPaymentItems.push({
                            type: 'penalty',
                            item_name: 'Cancellation Fee',
                            description: 'Cancellation penalty charge',
                            amount: cancellationPenalty,
                            status: cancellationStatus,
                            payment_date: cancellationPayment ? cancellationPayment.PAYMENT_DATE : null,
                            icon: 'fa-exclamation-triangle',
                            processed_by: cancellationPayment ? cancellationPayment.NAME || 'System' : '-',
                            payment_method: cancellationPayment ? cancellationPayment.PAYMENT_METHOD : '-',
                            remarks: cancellationPayment ? cancellationPayment.REMARKS : '-'
                        });
                    }
                    hasApiData = true;
                    }
                }
            }
        } catch (apiError) {
            // API not available, will use fallback data
        }

        // If no API data, use fallback data from the current modal
        if (!hasApiData) {
            allPaymentItems = getFallbackPaymentData(bookingId);
        }

        // Load security deposits separately (NOT from payments table)
        let depositData = null;
        try {
            const depositRes = await fetch(`/dashboard/booking/security-deposit/${bookingId}?_=${Date.now()}`);
            const depositJson = await depositRes.json();
            if (depositJson.success) depositData = depositJson.data;
        } catch (depositErr) {
            console.warn('Could not load security deposit:', depositErr);
        }
        renderSecurityDepositsInModal(bookingId, depositData);

        // Hide loading indicator
        if (loadingDiv) loadingDiv.style.display = 'none';

        const hasDeposits = !!(depositData && depositData.hasHistory);

        if (allPaymentItems.length > 0 || hasDeposits) {
            if (itemsDiv) itemsDiv.style.display = 'block';
            if (allPaymentItems.length > 0) {
                // Pass group data if it's a group booking
                const displayOptions = groupData && groupData.isGroup ? { 
                    isGroup: true, 
                    groupDiscount: groupData.groupDiscount, 
                    groupReservationFee: groupData.groupReservationFee,
                    groupName: groupData.groupName
                } : { isGroup: false };
                displayPaymentData(bookingId, allPaymentItems, displayOptions);
            } else if (summaryDiv) {
                summaryDiv.style.display = 'none';
            }
        } else {
            // Show no payments message
            if (noPaymentsDiv) noPaymentsDiv.style.display = 'block';
        }

    } catch (error) {
        console.error('Error loading payment data:', error);
        
        // Hide loading indicator
        const loadingDiv = document.getElementById(`payments-loading-${bookingId}`);
        if (loadingDiv) loadingDiv.style.display = 'none';
        
        // Try fallback data
        try {
            const fallbackData = getFallbackPaymentData(bookingId);
            if (fallbackData.length > 0) {
                displayPaymentData(bookingId, fallbackData);
                return;
            }
        } catch (fallbackError) {
            // Fallback data failed
        }
        
        // Show error message
        const noPaymentsDiv = document.getElementById(`no-payments-${bookingId}`);
        if (noPaymentsDiv) {
            noPaymentsDiv.innerHTML = `
                <i class="fas fa-exclamation-triangle fa-3x text-warning mb-3"></i>
                <h6 class="text-warning">Error Loading Payments</h6>
                <p class="text-muted small">Unable to load payment details. Please try again.</p>
            `;
            noPaymentsDiv.style.display = 'block';
        }
    }
}

// Function to get fallback payment data from current modal
function getFallbackPaymentData(bookingId) {
    const fallbackItems = [];
    
    try {
        // Get room cost from the modal
        const roomCostElement = document.getElementById(`total-room-cost-${bookingId}`);
        const roomRateElement = document.getElementById(`room-rate-${bookingId}`);
        const totalDaysElement = document.getElementById(`total-days-${bookingId}`);
        const roomTypeElement = document.getElementById(`room-type-${bookingId}`);
        
        if (roomCostElement && roomRateElement && totalDaysElement) {
            const roomCostText = roomCostElement.textContent;
            const roomCost = parseFloat(roomCostText.replace(/[^\d.]/g, '')) || 0;
            const roomRate = parseFloat(roomRateElement.textContent.replace(/[^\d.]/g, '')) || 0;
            const days = parseInt(totalDaysElement.textContent) || 0;
            const roomType = roomTypeElement ? roomTypeElement.textContent : 'Room';
            
            if (roomCost > 0) {
                fallbackItems.push({
                    type: 'room',
                    item_name: 'Room Cost',
                    description: `${roomType} - ${days} day(s) @ ₱${roomRate.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`,
                    amount: roomCost,
                    status: 'unpaid', // Default to unpaid
                    payment_date: null,
                    icon: 'fa-bed',
                    processed_by: '-',
                    payment_method: '-',
                    remarks: '-'
                });
            }
        }

        // Get services from the added services list
        const servicesList = document.getElementById(`added-services-list-${bookingId}`);
        if (servicesList) {
            const serviceItems = servicesList.querySelectorAll('.service-item');
            serviceItems.forEach(item => {
                const serviceName = item.querySelector('.service-name')?.textContent || 'Service';
                const serviceCost = item.querySelector('.service-cost')?.textContent || '₱0.00';
                const cost = parseFloat(serviceCost.replace(/[^\d.]/g, '')) || 0;
                
                if (cost > 0) {
                    fallbackItems.push({
                        type: 'service',
                        item_name: serviceName,
                        description: 'Additional Service',
                        amount: cost,
                        status: 'unpaid',
                        payment_date: null,
                        icon: 'fa-concierge-bell',
                        processed_by: '-',
                        payment_method: '-',
                        remarks: '-'
                    });
                }
            });
        }

        // Get grand total
        const grandTotalElement = document.getElementById(`grand-total-${bookingId}`);
        if (grandTotalElement) {
            const grandTotalText = grandTotalElement.textContent;
            const grandTotal = parseFloat(grandTotalText.replace(/[^\d.]/g, '')) || 0;
            
            // If we have a grand total but no room cost item, add it
            if (grandTotal > 0 && !fallbackItems.some(item => item.type === 'room')) {
                fallbackItems.push({
                    type: 'room',
                    item_name: 'Total Charges',
                    description: 'All booking charges',
                    amount: grandTotal,
                    status: 'unpaid',
                    payment_date: null,
                    icon: 'fa-receipt'
                });
            }
        }

    } catch (error) {
        console.error('Error getting fallback data:', error);
    }
    
    return fallbackItems;
}

function isNonRoomPaymentType(paymentType) {
    const type = String(paymentType || '').toLowerCase();
    return type === 'reservation_fee' || type === 'discount' || type === 'security_deposit' || type === 'security_deposit_refund';
}

// Helper function to get payment type name
function getPaymentTypeName(paymentType) {
    if (!paymentType) return 'Payment';
    
    switch (paymentType.toLowerCase()) {
        case 'room': return 'Room Payment';
        case 'service': return 'Service Payment';
        case 'extension': return 'Extension Payment';
        case 'cancellation_fee': return 'Cancellation Fee';
        case 'security_deposit': return 'Security Deposit';
        case 'security_deposit_refund': return 'Security Deposit Refund';
        default: return paymentType;
    }
}

// Helper function to get payment icon
function getPaymentIcon(paymentType) {
    if (!paymentType) return 'fa-receipt';
    
    switch (paymentType.toLowerCase()) {
        case 'room': return 'fa-bed';
        case 'service': return 'fa-concierge-bell';
        case 'extension': return 'fa-calendar-plus';
        case 'cancellation_fee': return 'fa-exclamation-triangle';
        case 'security_deposit': return 'fa-shield-alt';
        case 'security_deposit_refund': return 'fa-hand-holding-usd';
        default: return 'fa-receipt';
    }
}

// Function to display payment data
function displayPaymentData(bookingId, payments, options = {}) {
    const summaryDiv = document.getElementById(`payment-summary-${bookingId}`);
    const itemsDiv = document.getElementById(`payment-items-${bookingId}`);
    const chargesTableBody = document.getElementById(`charges-items-table-${bookingId}`);
    const paymentsTableBody = document.getElementById(`payments-table-${bookingId}`);

    if (!payments || payments.length === 0) {
        const noPaymentsDiv = document.getElementById(`no-payments-${bookingId}`);
        if (noPaymentsDiv) noPaymentsDiv.style.display = 'block';
        return;
    }

    // Calculate totals
    let totalPaid = 0;
    let totalAmount = 0;
    let balanceDue = 0;
    
    // Get group-level discount and reservation fee from options
    const groupDiscount = parseFloat(options.groupDiscount || 0) || 0;
    const groupReservationFee = parseFloat(options.groupReservationFee || 0) || 0;

    // Separate charges from payments
    const charges = payments.filter(p => p.type !== 'payment');
    const paymentRecords = payments.filter(p => p.type === 'payment');

    // Clear existing table rows
    if (chargesTableBody) chargesTableBody.innerHTML = '';
    if (paymentsTableBody) paymentsTableBody.innerHTML = '';

    // Sort charges by type and amount
    const sortedCharges = charges.sort((a, b) => {
        // Sort by type: room first, then services, then extensions, then penalty
        const typeOrder = { 'room': 1, 'service': 2, 'extension': 3, 'cancellation_fee': 4 };
        const aOrder = typeOrder[a.type] || 5;
        const bOrder = typeOrder[b.type] || 5;
        
        if (aOrder !== bOrder) {
            return aOrder - bOrder;
        }
        
        // Then sort by amount (highest first) - ensure both amounts are valid numbers
        const aAmount = isNaN(parseFloat(a.amount)) ? 0 : parseFloat(a.amount);
        const bAmount = isNaN(parseFloat(b.amount)) ? 0 : parseFloat(b.amount);
        return bAmount - aAmount;
    });

    // Sort payments by date (most recent first)
    const sortedPayments = paymentRecords.sort((a, b) => {
        if (!a.payment_date && !b.payment_date) return 0;
        if (!a.payment_date) return 1;
        if (!b.payment_date) return -1;
        return new Date(b.payment_date) - new Date(a.payment_date);
    });

    // Process charges - display in charges table
    sortedCharges.forEach((charge, index) => {
        const amount = (isNaN(parseFloat(charge.amount)) ? 0 : parseFloat(charge.amount)) || 0;
        
        // Add to totalAmount if not cancelled
        if (!charge.isCancelled) {
            totalAmount += amount;
        }
        
        // Status text and styling
        let statusText, statusClass;
        if (charge.isCancelled) {
            statusText = 'Cancelled';
            statusClass = 'text-secondary';
        } else if (charge.status === 'paid') {
            statusText = 'Paid';
            statusClass = 'text-success';
        } else if (charge.status === 'partial') {
            statusText = 'Partial';
            statusClass = 'text-warning';
        } else {
            statusText = 'Unpaid';
            statusClass = 'text-danger';
        }

        // Create table row for charges
        const row = document.createElement('tr');
        row.style.backgroundColor = 'white !important';
        row.style.setProperty('background-color', 'white', 'important');
        
        row.innerHTML = `
            <td style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">
                ${charge.item_name || 'Charge Item'}
            </td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: right; color: black; background-color: white !important;">
                ₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
            </td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; background-color: white !important;">
                <span class="${statusClass}">${statusText}</span>
            </td>
            <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black; background-color: white !important;">
                ${charge.remarks || '-'}
            </td>
        `;
        
        if (chargesTableBody) chargesTableBody.appendChild(row);
    });

    // Process payments - display in payments table
    sortedPayments.forEach((payment, index) => {
        const amount = (isNaN(parseFloat(payment.amount)) ? 0 : parseFloat(payment.amount)) || 0;
        const isPaid = payment.status === 'paid';
        const isPartial = payment.status === 'partial';
        
        // Add to totalPaid only for actual room/service payments (not deposit, reservation fee, or discount)
        if ((isPaid || isPartial) && !isNonRoomPaymentType(payment.payment_type)) {
            totalPaid += amount;
        }
        
        // Format payment date (date and time)
        let paymentDateText = '-';
        if (payment.payment_date) {
            try {
                const paymentDate = new Date(payment.payment_date);
                paymentDateText = paymentDate.toLocaleString('en-PH', {
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true
                });
            } catch (error) {
                paymentDateText = payment.payment_date;
            }
        }

        // Status text and styling
        let statusText, statusClass;
        const isSecurityDeposit = (payment.payment_type || '').toLowerCase() === 'security_deposit';
        if (isSecurityDeposit) {
            statusText = 'Held';
            statusClass = 'text-info';
        } else if (isPaid) {
            statusText = 'Paid';
            statusClass = 'text-success';
        } else if (isPartial) {
            statusText = 'Partial';
            statusClass = 'text-warning';
        } else {
            statusText = 'Unpaid';
            statusClass = 'text-danger';
        }

        // Create table row for payments
        const row = document.createElement('tr');
        row.style.backgroundColor = 'white !important';
        row.style.setProperty('background-color', 'white', 'important');

            row.innerHTML = `
                <td style="border: 1px solid #dee2e6; padding: 8px; color: black; background-color: white !important;">
                ${payment.item_name || 'Payment'}
                </td>
                <td style="border: 1px solid #dee2e6; padding: 8px; text-align: right; color: black; background-color: white !important;">
                    ₱${amount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                </td>
                <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; background-color: white !important;">
                    <span class="${statusClass}">${statusText}</span>
                </td>
                <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black; background-color: white !important;">
                    ${payment.payment_method || '-'}
                </td>
                <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black; background-color: white !important;">
                    ${payment.remarks || '-'}
                </td>
                <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black; background-color: white !important;">
                    ${paymentDateText}
                </td>
                <td style="border: 1px solid #dee2e6; padding: 8px; text-align: center; color: black; background-color: white !important;">
                    ${payment.processed_by || '-'}
                </td>
            `;
        
        if (paymentsTableBody) paymentsTableBody.appendChild(row);
    });

    // Calculate balance due (including discount and reservation fee)
    let totalDiscount = 0;
    
    // Use group discount/reservation fee if it's a group booking, otherwise try to get from modal
    if (options && options.isGroup) {
        totalDiscount = (isNaN(groupDiscount) ? 0 : groupDiscount) + (isNaN(groupReservationFee) ? 0 : groupReservationFee);
    } else {
        // Get discount from the modal if available (for individual bookings)
    const discountElement = document.getElementById(`discount-amount-${bookingId}`);
    if (discountElement) {
        const discountText = discountElement.textContent;
        totalDiscount = parseFloat(discountText.replace(/[^\d.]/g, '')) || 0;
        }
    }
    
    // Ensure balanceDue is a valid number
    const calculatedBalance = totalAmount - totalPaid - totalDiscount;
    balanceDue = isNaN(calculatedBalance) ? 0 : Math.max(0, calculatedBalance);


    // Update summary with smaller styling
    const totalAmountElement = document.getElementById(`total-amount-${bookingId}`);
    
    if (totalAmountElement) {
        const displayTotalAmount = isNaN(totalAmount) ? 0 : totalAmount;
        totalAmountElement.textContent = `₱${displayTotalAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
    }

    const totalPaidElement = document.getElementById(`total-paid-${bookingId}`);
    if (totalPaidElement) {
        const displayTotalPaid = isNaN(totalPaid) ? 0 : totalPaid;
        totalPaidElement.textContent = `₱${displayTotalPaid.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
    }

    const totalDiscountElement = document.getElementById(`total-discount-${bookingId}`);
    if (totalDiscountElement) {
        // For group bookings, show the total discount and reservation fee
        const displayDiscount = isNaN(totalDiscount) ? 0 : totalDiscount;
        totalDiscountElement.textContent = `₱${displayDiscount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
    }

    const balanceDueElement = document.getElementById(`balance-due-${bookingId}`);
    if (balanceDueElement) {
        const displayBalance = isNaN(balanceDue) ? 0 : balanceDue;
        balanceDueElement.textContent = `₱${displayBalance.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
    }

    // Show/hide discount section based on discount amount
    const discountSection = document.querySelector(`#payment-summary-${bookingId} .col-md-3:nth-child(3)`);
    if (discountSection) {
        if (totalDiscount > 0) {
            discountSection.style.display = 'block';
            // Adjust column classes when discount is shown (4 columns)
            const summaryRow = document.querySelector(`#payment-summary-${bookingId} .row`);
            if (summaryRow) {
                summaryRow.querySelectorAll('.col-md-3').forEach(col => {
                    col.className = 'col-md-3';
                });
            }
        } else {
            discountSection.style.display = 'none';
            // Adjust column classes when discount is hidden (3 columns)
            const summaryRow = document.querySelector(`#payment-summary-${bookingId} .row`);
            if (summaryRow) {
                summaryRow.querySelectorAll('.col-md-3').forEach(col => {
                    if (!col.style.display || col.style.display !== 'none') {
                        col.className = 'col-md-4';
                    }
                });
            }
        }
    }


    // Show summary and items
    if (summaryDiv) summaryDiv.style.display = 'block';
    if (itemsDiv) itemsDiv.style.display = 'block';
}

// Test function for Payments feature
function testPaymentsFeature(bookingId = '123') {
    console.log('🧪 Testing Payments Feature for Booking ID:', bookingId);
    
    // Test 1: Test API endpoints
    console.log('📡 Testing API endpoints...');
    
    fetch(`/payments/get-payments/${bookingId}`)
        .then(response => {
            console.log('✅ Payments API Status:', response.status);
            return response.json();
        })
        .then(data => {
            console.log('📊 Payments Data:', data);
        })
        .catch(error => {
            console.log('❌ Payments API Error:', error);
        });
    
    fetch(`/payments/breakdown/${bookingId}`)
        .then(response => {
            console.log('✅ Breakdown API Status:', response.status);
            return response.json();
        })
        .then(data => {
            console.log('📊 Breakdown Data:', data);
        })
        .catch(error => {
            console.log('❌ Breakdown API Error:', error);
        });
    
    // Test 2: Test fallback data
    console.log('🔄 Testing fallback data...');
    try {
        const fallbackData = getFallbackPaymentData(bookingId);
        console.log('📊 Fallback Data:', fallbackData);
    } catch (error) {
        console.log('❌ Fallback Data Error:', error);
    }
    
    // Test 3: Test helper functions
    console.log('🔧 Testing helper functions...');
    console.log('Payment Type Names:', {
        'room': getPaymentTypeName('room'),
        'service': getPaymentTypeName('service'),
        'extension': getPaymentTypeName('extension'),
        'unknown': getPaymentTypeName('unknown')
    });
    
    console.log('Payment Icons:', {
        'room': getPaymentIcon('room'),
        'service': getPaymentIcon('service'),
        'extension': getPaymentIcon('extension'),
        'unknown': getPaymentIcon('unknown')
    });
    
    console.log('✅ Payments Feature Test Complete!');
    console.log('💡 To test the modal, click the Payments button in any room modal.');
}

// Make test function available globally
window.testPaymentsFeature = testPaymentsFeature;

// Real working extend modal function
function openExtendModal(roomId, checkoutDate, bookingId, roomNumber) {
  const roomNumberDisplay = roomNumber || 'N/A';
  // Create the extend modal HTML
  const modalHTML = `
    <div class="modal fade" id="extendStayModal_${bookingId}" tabindex="-1" aria-labelledby="extendStayModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content" style="background-color: #ffffff;  border: 2px solid #055160; ">
          <div class="modal-header" style="background-color: #ffffff; border-bottom: 1px solid #dee2e6;">
            <h5 class="modal-title" id="extendStayModalLabel" style="color: #495057;">
              <span class="d-block fw-bold" style="font-size: 1.1rem;">Room ${roomNumberDisplay}</span>
              <span class="d-block mt-1" style="font-size: 1rem; font-weight: 600;">
                <i class="fas fa-calendar-plus me-2"></i>Extend Stay
              </span>
            </h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body" style="background-color: #ffffff; color: #495057;">
            <div class="row mb-3">
              <div class="col-12">
                <div class="alert alert-info">
                  <i class="fas fa-info-circle me-2"></i>
                  <strong>Current Check-out:</strong> ${new Date(checkoutDate).toLocaleDateString('en-US', { 
                    weekday: 'long', 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric' 
                  })}
                </div>
              </div>
            </div>
            
            <div class="row mb-3">
              <div class="col-md-12 mb-3">
                <label for="extensionDays_${bookingId}" class="form-label" style="color: #495057;">
                  <i class="fas fa-calendar-day me-2"></i>Number of Days to Extend
                </label>
                <input type="number" id="extensionDays_${bookingId}" class="form-control" min="1" max="30" placeholder="Enter number of days" onchange="checkRoomAvailability('${roomId}', '${checkoutDate}', this.value, '${bookingId}')" style="background-color: #ffffff; border: 1px solid #ced4da; color: #495057;">
             
              </div>
              <div class="col-md-12">
                <label for="costPerDay_${bookingId}" class="form-label" style="color: #495057;">
                  <i class="fas fa-dollar-sign me-2"></i>Cost Per Day
                </label>
                <input type="number" id="costPerDay_${bookingId}" class="form-control" min="0" step="0.01" placeholder="Enter cost per day" oninput="calculateExtensionCost('${bookingId}')" onchange="calculateExtensionCost('${bookingId}')" style="background-color: #ffffff; border: 1px solid #ced4da; color: #495057;">
          
              </div>
            </div>
            
            <div id="roomSelectionWrapper_${bookingId}" style="display: none;">
              <div class="alert alert-warning">
                <i class="fas fa-exclamation-triangle me-2"></i>
                <strong>Room Change Required:</strong> The current room is not available for the selected extension period.
              </div>
              <div id="availableRoomsGrid_${bookingId}">
                <!-- Available rooms will be populated here -->
              </div>
            </div>
            
            <div id="extensionSummary_${bookingId}" style="display: none;">
              <div class="card" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                <div class="card-body" style="background-color: #ffffff;">
                  <h6 class="card-title" style="color: #495057;">
                    <i class="fas fa-calculator me-2"></i>Extension Summary
                  </h6>
                  <div class="row">
                    <div class="col-6">
                      <small class="text-muted">New Check-out:</small>
                      <div id="newCheckoutDate_${bookingId}" class="fw-bold" style="color: #495057;"></div>
                    </div>
                    <div class="col-6">
                      <small class="text-muted">Total Days:</small>
                      <div id="totalExtensionDays_${bookingId}" class="fw-bold" style="color: #495057;"></div>
                    </div>
                  </div>
                  <div class="row mt-2">
                    <div class="col-6">
                      <small class="text-muted">Cost Per Day:</small>
                      <div id="costPerDayDisplay_${bookingId}" class="fw-bold" style="color: #495057;">₱0.00</div>
                    </div>
                    <div class="col-6">
                      <small class="text-muted">Total Extension Cost:</small>
                      <div id="totalExtensionCost_${bookingId}" class="fw-bold" style="color: #28a745;">₱0.00</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="modal-footer" style="background-color: #ffffff; border-top: 1px solid #dee2e6;">
            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
            <button type="button" class="btn btn-primary" id="confirmExtendButton_${bookingId}" onclick="confirmExtension('${roomId}', '${checkoutDate}', '${bookingId}')" disabled>
              <i class="fas fa-check me-2"></i>Confirm Extension
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
  
  // Remove any existing modal
  const existingModal = document.getElementById(`extendStayModal_${bookingId}`);
  if (existingModal) {
    existingModal.remove();
  }
  
  // Add modal to body
  document.body.insertAdjacentHTML('beforeend', modalHTML);
  
  // Show the modal
  const modalElement = document.getElementById(`extendStayModal_${bookingId}`);
  const modal = new bootstrap.Modal(modalElement);
  raiseStackedModal(modalElement, 1065);
  modal.show();

  // Cost per day starts at the guest's own price a night (Room Info's Room Rate = the bill's price, after a move or a
  // manual price too), not empty: staff change it if the extra nights cost something else
  const rateText = document.getElementById(`room-rate-${bookingId}`)?.textContent || '';
  const firstAmount = /[\d,]+(?:\.\d+)?/.exec(rateText);   // the price only (a badge may follow it)
  const guestRate = firstAmount ? parseFloat(firstAmount[0].replace(/,/g, '')) || 0 : 0;
  const costInput = document.getElementById(`costPerDay_${bookingId}`);
  if (costInput && guestRate > 0 && !costInput.value) {
    costInput.value = guestRate.toFixed(2);
    calculateExtensionCost(bookingId);
  }
  
  // Clean up when modal is hidden
  modalElement.addEventListener('hidden.bs.modal', function() {
    // Check if this was opened from a resize operation (drag and drop)
    if (window.pendingResizeInfo && window.pendingResizeInfo.bookingId === bookingId) {
      // Get the resize info
      const resizeInfo = window.pendingResizeInfo.info;
      
      // Revert the event back to original end date
      if (resizeInfo && typeof resizeInfo.revert === 'function') {
        resizeInfo.revert();
      } else {
        // Fallback: restore from original data
        const calendar = window.calendar;
        if (calendar) {
          const event = calendar.getEventById(bookingId);
          if (event && window.calendarOriginalData) {
            const originalData = window.calendarOriginalData.get(bookingId);
            if (originalData) {
              // Restore original end date
              event.setEnd(originalData.end);
            }
          }
        }
      }
      
      // Clear the pending resize info
      window.pendingResizeInfo = null;
    }
    
    modalElement.remove();
  });
}

// Function to calculate extension cost
function calculateExtensionCost(bookingId) {
  const daysToExtend = document.getElementById(`extensionDays_${bookingId}`).value;
  const costPerDay = document.getElementById(`costPerDay_${bookingId}`).value;
  
  if (daysToExtend && costPerDay) {
    const totalCost = parseFloat(daysToExtend) * parseFloat(costPerDay);
    
    // Update cost per day display
    const costPerDayDisplay = document.getElementById(`costPerDayDisplay_${bookingId}`);
    if (costPerDayDisplay) {
      costPerDayDisplay.textContent = `₱${parseFloat(costPerDay).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    }
    
    // Update total extension cost
    const totalExtensionCost = document.getElementById(`totalExtensionCost_${bookingId}`);
    if (totalExtensionCost) {
      totalExtensionCost.textContent = `₱${totalCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    }
  }
}

// Function to check room availability for extension
function checkRoomAvailability(roomId, checkoutDate, daysToExtend, bookingId) {
  if (!daysToExtend) {
    document.getElementById(`roomSelectionWrapper_${bookingId}`).style.display = 'none';
    document.getElementById(`extensionSummary_${bookingId}`).style.display = 'none';
    document.getElementById(`confirmExtendButton_${bookingId}`).disabled = true;
    return;
  }
  
  // Calculate new checkout date
  const currentCheckout = new Date(checkoutDate);
  const newCheckout = new Date(currentCheckout);
  newCheckout.setDate(currentCheckout.getDate() + parseInt(daysToExtend));
  
  // Update summary
  document.getElementById(`newCheckoutDate_${bookingId}`).textContent = newCheckout.toLocaleDateString('en-US', { 
    weekday: 'long', 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  });
  document.getElementById(`totalExtensionDays_${bookingId}`).textContent = `${daysToExtend} day${daysToExtend > 1 ? 's' : ''}`;
  document.getElementById(`extensionSummary_${bookingId}`).style.display = 'block';
  
  // Calculate extension cost if cost per day is set
  calculateExtensionCost(bookingId);
  
  // Check if current room is available for extension
  fetch(`/dashboard/extend-check-room?roomId=${roomId}&checkoutDate=${checkoutDate}&daysToExtend=${daysToExtend}`)
    .then(response => response.json())
    .then(data => {
      if (data.currentRoomAvailable) {
        // Current room is available
        document.getElementById(`roomSelectionWrapper_${bookingId}`).style.display = 'none';
        document.getElementById(`confirmExtendButton_${bookingId}`).disabled = false;
      } else {
        // Need to change rooms
        document.getElementById(`roomSelectionWrapper_${bookingId}`).style.display = 'block';
        renderAvailableRooms(data.availableRooms, bookingId);
        document.getElementById(`confirmExtendButton_${bookingId}`).disabled = true;
      }
    })
    .catch(error => {
      console.error('Error checking room availability:', error);
      Swal.fire({
        title: 'Error',
        text: 'Failed to check room availability. Please try again.',
        icon: 'error',
        confirmButtonText: 'OK'
      });
    });
}

// Function to render available rooms for extension
function renderAvailableRooms(availableRooms, bookingId) {
  const grid = document.getElementById(`availableRoomsGrid_${bookingId}`);
  grid.innerHTML = '';
  
  if (!availableRooms || availableRooms.length === 0) {
    grid.innerHTML = '<p class="text-center text-muted">No available rooms for extension.</p>';
    return;
  }
  
  // Group rooms by floor
  const roomsByFloor = availableRooms.reduce((acc, room) => {
    const floor = room.ROOM_FLOOR;
    if (!acc[floor]) acc[floor] = [];
    acc[floor].push(room);
    return acc;
  }, {});
  
  // Create rows for each floor
  Object.keys(roomsByFloor).forEach((floor) => {
    const floorContainer = document.createElement("div");
    floorContainer.className = "floor-container mb-3";
    
    const floorRow = document.createElement("div");
    floorRow.className = "floor-row d-flex flex-wrap justify-content-center gap-2";
    
    roomsByFloor[floor].forEach((room) => {
      const roomCard = document.createElement("div");
      
      // Assign color class based on floor
      let colorClass = "";
      switch (parseInt(floor, 10)) {
        case 3: colorClass = "border-success"; break;
        case 4: colorClass = "border-primary"; break;
        case 5: colorClass = "border-danger"; break;
        case 6: colorClass = "border-warning"; break;
        default: colorClass = "border-secondary"; break;
      }
      
      roomCard.className = `room-item ${colorClass} p-2 border rounded text-center`;
      roomCard.style.cssText = "width: 80px; cursor: pointer; transition: all 0.2s ease;";
      roomCard.textContent = room.ROOM_NUMBER;
      roomCard.setAttribute("data-room-id", room.ROOM_ID);
      
      roomCard.addEventListener('click', () => {
        // Remove selection from all rooms
        document.querySelectorAll(`#availableRoomsGrid_${bookingId} .room-item`).forEach(item => {
          item.classList.remove('bg-primary', 'text-white');
        });
        // Highlight selected room
        roomCard.classList.add('bg-primary', 'text-white');
        // Store selected room ID
        window.selectedExtensionRoomId = room.ROOM_ID;
      });
      
      roomCard.addEventListener('mouseenter', function() {
        this.style.transform = 'scale(1.05)';
      });
      
      roomCard.addEventListener('mouseleave', function() {
        this.style.transform = 'scale(1)';
      });
      
      floorRow.appendChild(roomCard);
    });
    
    floorContainer.appendChild(floorRow);
    grid.appendChild(floorContainer);
  });
}

// Function to confirm extension
function confirmExtension(roomId, checkoutDate, bookingId) {
  const daysToExtend = document.getElementById(`extensionDays_${bookingId}`).value;
  const costPerDay = document.getElementById(`costPerDay_${bookingId}`).value;
  
  if (!daysToExtend) {
    Swal.fire({
      title: 'Validation Error',
      text: 'Please select the number of days to extend.',
      icon: 'warning',
      confirmButtonText: 'OK'
    });
    return;
  }
  
  if (!costPerDay || parseFloat(costPerDay) <= 0) {
    Swal.fire({
      title: 'Validation Error',
      text: 'Please enter a valid cost per day.',
      icon: 'warning',
      confirmButtonText: 'OK'
    });
    return;
  }
  
  // Check if room change is required
  const roomSelectionWrapper = document.getElementById(`roomSelectionWrapper_${bookingId}`);
  const isRoomChangeRequired = roomSelectionWrapper.style.display !== 'none';
  
  if (isRoomChangeRequired && !window.selectedExtensionRoomId) {
    Swal.fire({
      title: 'Room Selection Required',
      text: 'Please select a new room for the extension.',
      icon: 'warning',
      confirmButtonText: 'OK'
    });
    return;
  }
  
  // Calculate total cost for confirmation
  const totalCost = parseFloat(daysToExtend) * parseFloat(costPerDay);
  
  // Show confirmation dialog with cost details
  Swal.fire({
    title: 'Confirm Extension',
    html: `Are you sure you want to extend the stay by <strong>${daysToExtend} day${daysToExtend > 1 ? 's' : ''}</strong>?<br><br>
           <strong>Cost per day:</strong> ₱${parseFloat(costPerDay).toLocaleString('en-US', { minimumFractionDigits: 2 })}<br>
           <strong>Total extension cost:</strong> ₱${totalCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: 'Yes, Extend!',
    cancelButtonText: 'Cancel',
    reverseButtons: true
  }).then((result) => {
    if (result.isConfirmed) {
      // Process the extension with cost
      processExtension(
        roomId,
        checkoutDate,
        daysToExtend,
        bookingId,
        window.selectedExtensionRoomId,
        costPerDay
      );
      
      // Clear pending resize info after successful confirmation
      if (window.pendingResizeInfo && window.pendingResizeInfo.bookingId === bookingId) {
        window.pendingResizeInfo = null;
      }
    } else {
      // User cancelled the confirmation - revert the resize
      if (window.pendingResizeInfo && window.pendingResizeInfo.bookingId === bookingId) {
        const resizeInfo = window.pendingResizeInfo.info;
        if (resizeInfo && typeof resizeInfo.revert === 'function') {
          resizeInfo.revert();
        } else {
          // Fallback: restore from original data
          const calendar = window.calendar;
          if (calendar) {
            const event = calendar.getEventById(bookingId);
            if (event && window.pendingResizeInfo.originalEnd) {
              event.setEnd(window.pendingResizeInfo.originalEnd);
            }
          }
        }
        window.pendingResizeInfo = null;
      }
    }
  });
}

// Function to process the extension
function processExtension(roomId, checkoutDate, daysToExtend, bookingId, newRoomId = null, costPerDay = 0) {
  const extensionData = {
    roomId: roomId,
    checkoutDate: checkoutDate,
    daysToExtend: parseInt(daysToExtend),
    bookingId: bookingId,
    newRoomId: newRoomId,
    cost: parseFloat(costPerDay)
  };
  
  fetch('/dashboard/extend-stay', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(extensionData)
  })
  .then(response => response.json())
  .then(result => {
    if (result.success) {
      Swal.fire({
        title: 'Extension Successful!',
        text: `Stay has been extended by ${daysToExtend} day${daysToExtend > 1 ? 's' : ''}.`,
        icon: 'success',
        confirmButtonText: 'OK'
      }).then(() => {
        // Close modal and refresh page
        const modal = bootstrap.Modal.getInstance(document.getElementById(`extendStayModal_${bookingId}`));
        if (modal) modal.hide();
        location.reload();
      });
    } else {
      Swal.fire({
        title: 'Extension Failed',
        text: result.message || 'An error occurred while processing the extension.',
        icon: 'error',
        confirmButtonText: 'OK'
      });
    }
  })
  .catch(error => {
    console.error('Error processing extension:', error);
    Swal.fire({
      title: 'Error',
      text: 'An unexpected error occurred while processing the extension.',
      icon: 'error',
      confirmButtonText: 'OK'
    });
  });
}

// Make functions globally available
window.addService = addService;
window.removeService = removeService;
window.saveServices = saveServices;
window.calculateTotalCost = calculateTotalCost;
window.calculateBalance = calculateBalance;
window.triggerCheckout = triggerCheckout;
window.startCheckoutProcess = startCheckoutProcess;
window.openExtendModal = openExtendModal;
window.checkRoomAvailability = checkRoomAvailability;
window.renderAvailableRooms = renderAvailableRooms;
window.confirmExtension = confirmExtension;
window.processExtension = processExtension;
window.calculateExtensionCost = calculateExtensionCost;
window.openRoomMenuModal = openRoomMenuModal;
window.openCheckoutBacktrackModal = openCheckoutBacktrackModal;
window.toggleCustomCost = toggleCustomCost;
window.viewFullBookingDetails = viewFullBookingDetails;
window.downloadVoucher = downloadVoucher;
window.previewVoucher = previewVoucher;
window.toggleVoucherActions = toggleVoucherActions;
window.toggleActionPopup = toggleActionPopup;
window.closeAllActionPopups = closeAllActionPopups;
window.printVoucher = printVoucher;
window.sendVoucher = sendVoucher;
window.printInvoice = printInvoice;
window.sendInvoice = sendInvoice;
window.confirmSendDocument = confirmSendDocument;
window.closeAllVoucherActionMenus = closeAllVoucherActionMenus;
window.generateInvoice = generateInvoice;

// Initialize transfer modal immediately
function initializeTransferModal() {
    // Add CSS styles for transfer modal z-index and light theme overrides
    if (!document.getElementById('transfer-modal-styles')) {
        const style = document.createElement('style');
        style.id = 'transfer-modal-styles';
        style.textContent = `
            /* Global light theme overrides for all modals */
            .modal .table-hover > tbody > tr:hover > td,
            .modal .table-hover > tbody > tr:hover > th {
                background-color: #f8f9fa !important;
                color: #495057 !important;
            }
            
            .modal .form-control:hover,
            .modal .form-select:hover {
                background-color: #ffffff !important;
                border-color: #80bdff !important;
                color: #495057 !important;
            }
            
            .modal .form-control:focus,
            .modal .form-select:focus {
                background-color: #ffffff !important;
                border-color: #80bdff !important;
                color: #495057 !important;
                box-shadow: 0 0 0 0.2rem rgba(0, 123, 255, 0.25) !important;
            }
            
            .modal .list-group-item:hover {
                background-color: #f8f9fa !important;
                color: #495057 !important;
                border-color: #dee2e6 !important;
            }
            
            .modal .btn:hover:not([style*="opacity: 1"]) {
                opacity: 0.9 !important;
            }
            
            .modal .card-header .btn {
                transition: none !important;
                position: relative;
                z-index: 1;
            }
            
            .modal .card-header .btn:hover {
                opacity: 1 !important;
                filter: brightness(0.95);
                z-index: 2;
            }
            
            .modal .card-header .btn .badge {
                pointer-events: none !important;
                z-index: 3;
            }
            
            .modal .card:hover {
                box-shadow: 0 0.125rem 0.25rem rgba(0, 0, 0, 0.075) !important;
            }
            
            /* Specific overrides for dynamic room modal */
            [id^="dynamicRoomModal_"] .table-hover > tbody > tr:hover > td,
            [id^="dynamicRoomModal_"] .table-hover > tbody > tr:hover > th {
                background-color: #f8f9fa !important;
                color: #495057 !important;
            }
            
            [id^="dynamicRoomModal_"] .form-control:hover,
            [id^="dynamicRoomModal_"] .form-select:hover {
                background-color: #ffffff !important;
                border-color: #80bdff !important;
                color: #495057 !important;
            }
            
            [id^="dynamicRoomModal_"] .form-control:focus,
            [id^="dynamicRoomModal_"] .form-select:focus {
                background-color: #ffffff !important;
                border-color: #80bdff !important;
                color: #495057 !important;
                box-shadow: 0 0 0 0.2rem rgba(0, 123, 255, 0.25) !important;
            }
            
            [id^="dynamicRoomModal_"] .list-group-item:hover {
                background-color: #f8f9fa !important;
                color: #495057 !important;
                border-color: #dee2e6 !important;
            }
            
            [id^="dynamicRoomModal_"] .btn:hover:not([style*="opacity: 1"]) {
                opacity: 0.9 !important;
            }
            
            [id^="dynamicRoomModal_"] .card-header .btn {
                transition: none !important;
                opacity: 1 !important;
                position: relative;
                z-index: 1;
            }
            
            [id^="dynamicRoomModal_"] .card-header .btn:hover {
                opacity: 1 !important;
                filter: brightness(0.95);
                z-index: 2;
            }
            
            [id^="dynamicRoomModal_"] .card-header .btn .badge {
                pointer-events: none !important;
                z-index: 3;
            }
            
            [id^="dynamicRoomModal_"] .card:hover {
                box-shadow: 0 0.125rem 0.25rem rgba(0, 0, 0, 0.075) !important;
            }
            
            /* Transfer modal specific styles */
            #transferAvailableModal {
                z-index: 1060 !important;
            }
            #transferAvailableModal .modal-backdrop {
                z-index: 1055 !important;
            }
            .modal-backdrop + .modal-backdrop {
                z-index: 1056 !important;
            }
            
            /* FIX: Billing modal z-index stacking fix */
            #modal-billing {
                z-index: 1070 !important;
            }
            #modal-billing + .modal-backdrop {
                z-index: 1065 !important;
            }
            
            /* Ensure billing modal appears above checkout modal */
            [id^="checkoutBacktrackModal_"] {
                z-index: 1060 !important;
            }
            [id^="checkoutBacktrackModal_"] + .modal-backdrop {
                z-index: 1055 !important;
            }
            
            /* Override any oval button styling */
            .btn-oval {
                border-radius: 0.375rem !important;
            }
            
            /* Ensure buttons have standard border radius */
            .btn {
                border-radius: 0.375rem !important;
            }
            
            /* Remove any circular/oval shapes */
            .btn-oval::before,
            .btn-oval::after {
                display: none !important;
            }
            
            /* Transfer History Timeline Styles */
            #timeline {
                margin: 20px 0;
                padding: 20px;
                background: #ffffff;
                border-radius: 8px;
                margin-top: 10px;
                border: 1px solid #dee2e6;
            }
            
            #timeline h6 {
                color: #495057;
                margin-bottom: 15px;
                font-weight: bold;
                text-align: center;
            }
            
        
            
            /* Timeline Line Animation */
            @keyframes drawLine {
                from {
                    transform: scaleX(0);
                    transform-origin: left;
                    opacity: 1;
                }
                to {
                    transform: scaleX(1);
                    transform-origin: left;
                    opacity: 1;
                }
            }
            
            /* Timeline Line */
            #timeline ol {
                position: relative;
                display: block;
                width: 100%;
                max-width: 900px;
                margin-top: 50px;
                margin-bottom: 100px;
                height: 4px;
                background: #D3D3D3;
                opacity: 1;
                transform: scaleX(0);
                transform-origin: left;
                animation: drawLine 1.2s ease-out forwards;
            }
            
            #timeline ol::before,
            #timeline ol::after {
                content: "";
                position: absolute;
                top: -8px;
                display: block;
                width: 0;
                height: 0;
                border-radius: 10px;
                border: 10px solid #D3D3D3;
            }
            
            #timeline ol::before {
                left: -5px;
            }
            
            #timeline ol::after {
                right: -10px;
                border: 10px solid transparent;
                border-right: 0;
                border-left: 20px solid #D3D3D3;
                border-radius: 3px;
            }
            
            /* Ensures proper positioning of each list item */
            #timeline li {
                position: relative;
                display: inline-block;
                width: 150px;
                text-align: center;
                vertical-align: top;
                animation: fadeInScale 0.5s ease-out forwards;
                opacity: 0;
            }
            
            #timeline li:nth-child(1) { animation-delay: 0.3s; }
            #timeline li:nth-child(2) { animation-delay: 0.6s; }
            #timeline li:nth-child(3) { animation-delay: 0.9s; }
            #timeline li:nth-child(4) { animation-delay: 1.2s; }
            
            /* Centers the point within each list item */
            #timeline li .point {
                position: relative;
                display: flex;
                align-items: center;
                justify-content: center;
                width: 40px;
                height: 40px;
                border-radius: 50%;
                font-size: 14px;
                font-weight: bold;
                color: white;
                text-align: center;
                margin: 0 auto;
                top: -18px;
            }
            
            /* Past rooms styling - Yellow */
            #timeline li.past .point {
                background: #FFA500;
                border-color: #FFA500;
                color: white;
            }
            
            /* Most recent previous transfer - Dark Blue-Gray */
            #timeline li.previous-transfer .point {
                background: #41516C;
                border-color: #41516C;
                color: white;
            }
            
            /* Current room styling - Reddish-Pink */
            #timeline li.current .point {
                background: #E24A68;
                border-color: #E24A68;
                color: white;
            }
            
            /* Fixing alignment of the date text */
            #timeline li .transfer-date {
                position: absolute;
                bottom: -40px;
                left: 50%;
                transform: translateX(-50%);
                font-size: 12px;
                color: #6c757d;
                text-align: center;
                width: 140px;
                white-space: nowrap;
                margin: 0;
                line-height: 1.2;
            }
            
            /* Timeline Fade-In and Scale */
            @keyframes fadeInScale {
                from {
                    opacity: 0;
                    transform: translateY(-10px) scale(0.95);
                }
                to {
                    opacity: 1;
                    transform: translateY(0) scale(1);
                }
            }

               /* Search input styling for transfer modal */
            #transferAvailableModal #searchRoomInput {
                background-color: #ffffff !important;
                color: #495057 !important;
                border: 1px solid #ced4da !important;
            }

            #transferAvailableModal #searchRoomInput::placeholder {
                color: #6c757d;
            }
            
            /* Transfer Modal Room Grid Styling */
            #transferAvailableModal .rooms-grid {
                padding: 20px 0;
            }
            
            #transferAvailableModal .floor-header {
                margin-bottom: 20px;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
            }
            
            #transferAvailableModal .room-grid {
                margin-bottom: 30px;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
            }
            
            #transferAvailableModal .room-container {
                transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            }
            
            #transferAvailableModal .room-container:hover {
                transform: translateY(-3px) scale(1.05);
                box-shadow: 0 8px 25px rgba(0, 0, 0, 0.25);
            }
            
            #transferAvailableModal .room-button {
                transition: all 0.2s ease;
            }
            
            #transferAvailableModal .room-button:hover {
                color: #007bff !important;
            }
            
            /* Loading and error message styling */
            #transferAvailableModal .text-center.text-muted {
                color: #adb5bd !important;
                font-size: 16px;
                padding: 40px 20px;
            }

            #transferAvailableModal .text-center.text-danger {
                color: #dc3545 !important;
                font-size: 16px;
                padding: 40px 20px;
            }

            /* Bed / view filter bar */
            #transferAvailableModal .transfer-filter-bar {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
                align-items: center;
                justify-content: space-between;
            }
            #transferAvailableModal .transfer-filter-groups {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
            }
            #transferAvailableModal .transfer-filter-group {
                display: inline-flex;
                border: 1px solid #6c757d;
                border-radius: 6px;
                overflow: hidden;
            }
            #transferAvailableModal .transfer-filter-btn {
                background: #343a40;
                color: #cfd4da;
                border: none;
                border-left: 1px solid #6c757d;
                padding: 7px 12px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
            }
            #transferAvailableModal .transfer-filter-group .transfer-filter-btn:first-child {
                border-left: none;
            }
            #transferAvailableModal .transfer-filter-btn:hover {
                background: #3d444b;
                color: #ffffff;
            }
            #transferAvailableModal .transfer-filter-btn.active {
                background: #0d6efd;
                color: #ffffff;
            }
        `;
        document.head.appendChild(style);
    }
    
    let modal = document.getElementById("transferAvailableModal");
    
    // If modal doesn't exist, create it dynamically
    if (!modal) {

        const modalHTML = `
            <div class="modal fade" id="transferAvailableModal" tabindex="-1" aria-labelledby="transferAvailableModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false" style="z-index: 1060;">
                <div class="modal-dialog modal-dialog-centered modal-xl">
                    <div class="modal-content">
                        <div class="modal-header" style="background: linear-gradient(135deg, #2a3135, #1f2528); border-bottom: 1px solid #495057;">
                            <h5 class="modal-title" id="transferAvailableModalLabel" style="color: #fff; font-weight: 600;">
                                <i class="fas fa-exchange-alt me-2"></i>Select Room for Transfer
                            </h5>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>
                        <div class="modal-body" style="background: #2a3135; color: #fff; padding: 25px;">
                            <div class="rooms-grid">
                                <!-- Rooms will be dynamically added here -->
                            </div>
                        </div>
                        <div class="modal-footer" style="background: #2a3135; border-top: 1px solid #495057; padding: 20px;">
                            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal" style="padding: 10px 25px; font-weight: 600;">
                                <i class="fas fa-times me-2"></i>Cancel
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        modal = document.getElementById("transferAvailableModal");
    }
    
    const grid = modal.querySelector(".rooms-grid");

    // Create search + filter container div
    const searchContainer = document.createElement("div");
    searchContainer.className = "search-container transfer-filter-bar";
    searchContainer.style.cssText = "margin-bottom: 20px; padding: 15px; background: #495057; border-radius: 8px; border: 1px solid #6c757d;";

    // Room type (King, Queen, 1 Queen VIP, 2 King VIP... - the types of the rooms found, as in Edit Group) + View (Condo/Mountain)
    const filterGroups = document.createElement("div");
    filterGroups.className = "transfer-filter-groups";
    filterGroups.innerHTML = `
        <div class="transfer-filter-group" data-transfer-filter="type">
            <button type="button" class="transfer-filter-btn active" data-type="all">All Types</button>
        </div>
        <div class="transfer-filter-group" data-transfer-filter="view">
            <button type="button" class="transfer-filter-btn active" data-view="all">All Views</button>
            <button type="button" class="transfer-filter-btn" data-view="1">Condo View</button>
            <button type="button" class="transfer-filter-btn" data-view="2">Mountain View</button>
        </div>
    `;

    // Create and style search input
    const searchInput = document.createElement("input");
    searchInput.id = "searchRoomInput";
    searchInput.className = "form-control form-control-sm";
    searchInput.placeholder = "Search Room #";
    searchInput.style.cssText = "width: 200px; background: #ffffff; color: #495057; border: 1px solid #ced4da; border-radius: 6px; padding: 8px 12px;";

    // how many rooms the filters leave
    const transferCount = document.createElement("span");
    transferCount.className = "transfer-room-count";
    transferCount.style.cssText = "color: #ffffff; font-weight: 600; font-size: 13px; white-space: nowrap; margin-left: auto;";

    searchContainer.appendChild(filterGroups);
    searchContainer.appendChild(transferCount);
    searchContainer.appendChild(searchInput);
    const modalBody = modal.querySelector(".modal-body");
    modalBody.prepend(searchContainer);

    // Active filter state
    let activeTypeFilter = 'all';
    let activeViewFilter = 'all';

    // the type buttons: one per room type of the rooms found, in room-type order ("King Bedroom" shows as "King")
    function renderTransferTypeFilter(rooms) {
        const group = filterGroups.querySelector('[data-transfer-filter="type"]');
        const types = [];
        rooms.slice().sort((a, b) => (a.ROOM_TYPE_ID || 0) - (b.ROOM_TYPE_ID || 0)).forEach((room) => {
            if (room.ROOM_TYPE && types.indexOf(room.ROOM_TYPE) < 0) types.push(room.ROOM_TYPE);
        });
        if (types.indexOf(activeTypeFilter) < 0) activeTypeFilter = 'all';
        group.innerHTML = '';
        ['all'].concat(types).forEach((type) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'transfer-filter-btn' + (type === activeTypeFilter ? ' active' : '');
            b.dataset.type = type;
            b.textContent = type === 'all' ? 'All Types' : type.replace(/\s*bedroom$/i, '');
            group.appendChild(b);
        });
    }

    // Show/hide rooms by search text + type + view (all AND'd together)
    function applyTransferFilters() {
        const searchQuery = searchInput.value.trim().toLowerCase();
        let shown = 0;
        grid.querySelectorAll(".room-container").forEach((roomContainer) => {
            const roomNumber = (roomContainer.querySelector(".room-button")?.textContent || "").toLowerCase();
            const type = roomContainer.dataset.type || "";
            const view = roomContainer.dataset.view || "";
            const matchesSearch = !searchQuery || roomNumber.includes(searchQuery);
            const matchesType = activeTypeFilter === 'all' || type === activeTypeFilter;
            const matchesView = activeViewFilter === 'all' || view === activeViewFilter;
            const show = matchesSearch && matchesType && matchesView;
            roomContainer.style.display = show ? "flex" : "none";
            if (show) shown++;
        });
        transferCount.textContent = grid.querySelector(".room-container") ? `Available: ${shown}` : '';
        // Hide a floor block whose rooms are all filtered out
        grid.querySelectorAll(".room-grid").forEach((floorRow) => {
            const anyVisible = Array.from(floorRow.querySelectorAll(".room-container"))
                .some((rc) => rc.style.display !== "none");
            floorRow.style.display = anyVisible ? "flex" : "none";
            const header = floorRow.previousElementSibling;
            if (header && header.classList.contains("floor-header")) {
                header.style.display = anyVisible ? "" : "none";
            }
        });
    }

    filterGroups.addEventListener("click", (e) => {
        const btn = e.target.closest(".transfer-filter-btn");
        if (!btn) return;
        const group = btn.closest(".transfer-filter-group");
        group.querySelectorAll(".transfer-filter-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        if (group.dataset.transferFilter === "type") {
            activeTypeFilter = btn.dataset.type;
        } else {
            activeViewFilter = btn.dataset.view;
        }
        applyTransferFilters();
    });

    // ✅ Function to manually open the modal
    window.openTransferModal = function (button) {
        const card = button.closest(".card");
        const currentRoom = card.getAttribute("data-idno");
        const checkInDate = card.getAttribute("data-checkin");
        const checkOutDate = card.getAttribute("data-checkout");
        const bookingId = card.getAttribute("data-booking-id");

        // Reset modal content
        grid.innerHTML = '<p class="text-center text-muted">Loading available rooms...</p>';

        // Reset type / view / search filters each time the modal opens
        activeTypeFilter = 'all';
        activeViewFilter = 'all';
        transferCount.textContent = '';
        searchInput.value = '';
        filterGroups.querySelectorAll('.transfer-filter-group').forEach((group) => {
            group.querySelectorAll('.transfer-filter-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
        });

        // Format the checkout date properly for MySQL DATETIME
        let formattedCheckOutDate = checkOutDate;
        if (checkOutDate) {
            try {
                const date = new Date(checkOutDate);
                if (!isNaN(date.getTime())) {
                    // Format as YYYY-MM-DD HH:MM:SS
                    formattedCheckOutDate = date.getFullYear() + '-' + 
                        String(date.getMonth() + 1).padStart(2, '0') + '-' + 
                        String(date.getDate()).padStart(2, '0') + ' ' + 
                        String(date.getHours()).padStart(2, '0') + ':' + 
                        String(date.getMinutes()).padStart(2, '0') + ':' + 
                        String(date.getSeconds()).padStart(2, '0');
                }
            } catch (error) {
                console.error("Error formatting checkout date:", error);
            }
        }

        // Fetch available rooms for transfer
        fetch(`/dashboard/transfer-available-rooms?currentRoom=${currentRoom}&checkOutDate=${encodeURIComponent(formattedCheckOutDate)}&bookingId=${encodeURIComponent(bookingId || '')}`)
            .then((response) => {
                if (!response.ok) {
                    throw new Error(`HTTP error! status: ${response.status}`);
                }
                return response.json();
            })
            .then((data) => {
                // Check if data is an array
                if (!Array.isArray(data)) {
                    console.error("Invalid response format:", data);
                    grid.innerHTML = '<p class="text-center text-danger">Invalid response from server. Please try again.</p>';
                    return;
                }
                
                if (data.length === 0) {
                    grid.innerHTML = '<p class="text-center text-muted">No available rooms for transfer.</p>';
                } else {
                    renderRooms(data, bookingId, currentRoom, checkOutDate);
                }
            })
            .catch((error) => {
                console.error("Error fetching available rooms for transfer:", error);
                grid.innerHTML = '<p class="text-center text-danger">Failed to load rooms. Please try again.</p>';
            });

        // Open modal using Bootstrap's JS API with custom options
        const bootstrapModal = new bootstrap.Modal(modal, {
            backdrop: 'static',
            keyboard: false
        });
        
        // Ensure modal appears on top
        modal.style.zIndex = '1060';
        
        // Handle backdrop properly
        setTimeout(() => {
            const backdrops = document.querySelectorAll('.modal-backdrop');
            if (backdrops.length > 1) {
                // If there are multiple backdrops, ensure the latest one is on top
                backdrops[backdrops.length - 1].style.zIndex = '1055';
            }
        }, 100);
        
        bootstrapModal.show();
    };

    // ✅ Function to group and render rooms
    function renderRooms(rooms, bookingId, currentRoom) {
        grid.innerHTML = ""; // Clear the grid

        // Safety check to ensure rooms is an array
        if (!Array.isArray(rooms)) {
            console.error("renderRooms: rooms is not an array:", rooms);
            grid.innerHTML = '<p class="text-center text-danger">Invalid room data received. Please try again.</p>';
            return;
        }

        // Group rooms by floor
        const groupedRooms = groupRoomsByFloor(rooms);

        // Iterate through each floor and render rooms
        Object.keys(groupedRooms).forEach((floor) => {
            // Create floor header
            const floorHeader = document.createElement("div");
            floorHeader.className = "floor-header mb-3";
            floorHeader.style.cssText = "text-align: center; padding: 10px; background: #495057; border-radius: 8px; border: 1px solid #6c757d;";
            
            let floorColor = "";
            let floorName = "";
            switch(parseInt(floor)) {
                case 3: 
                    floorColor = "#4CAF50"; 
                    floorName = "3rd Floor";
                    break;
                case 4: 
                    floorColor = "#1e1bd6"; 
                    floorName = "4th Floor";
                    break;
                case 5: 
                    floorColor = "#df1818"; 
                    floorName = "5th Floor";
                    break;
                case 6: 
                    floorColor = "#8A2BE2"; 
                    floorName = "6th Floor";
                    break;
                default: 
                    floorColor = "#6c757d"; 
                    floorName = `${floor}th Floor`;
            }
            
            floorHeader.innerHTML = `
                <h6 style="color: #fff; margin: 0; font-weight: 600; display: flex; align-items: center; justify-content: center;">
                    <span style="width: 20px; height: 20px; background: ${floorColor}; border-radius: 50%; margin-right: 10px; display: inline-block;"></span>
                    ${floorName}
                </h6>
            `;
            grid.appendChild(floorHeader);

            const floorRow = document.createElement("div");
            floorRow.className = "room-grid mb-4";
            floorRow.style.cssText = "display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; padding: 12px; background: #343a40; border-radius: 8px; border: 1px solid #495057;";

            groupedRooms[floor].forEach((room) => {
                let roomStyle = ""; 
                let roomBackground = "#ffffff";

                // Apply top border color based on ROOM_FLOOR
                if (room.ROOM_FLOOR == 3) {
                    roomStyle = "border-top: 5px solid #4CAF50;";
                } else if (room.ROOM_FLOOR == 4) {
                    roomStyle = "border-top: 5px solid #1e1bd6;";
                } else if (room.ROOM_FLOOR == 5) {
                    roomStyle = "border-top: 5px solid #df1818;";
                } else if (room.ROOM_FLOOR == 6) {
                    roomStyle = "border-top: 5px solid #8A2BE2;";
                }

                if (room.OCCUPANT_CHECK_OUT_TODAY) {
                    roomBackground = '#CC9999';
                }

                const roomContainer = document.createElement("div");
                roomContainer.className = "room-container";
                // the room type (King Bedroom, 1 Queen VIP...) ; view 1 = Condo, 2 = Mountain
                roomContainer.dataset.type = room.ROOM_TYPE || '';
                roomContainer.dataset.bed = (room.ROOM_BED ?? '').toString();
                roomContainer.dataset.view = (room.ROOM_VIEW ?? '').toString();
                roomContainer.style.cssText = `
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    width: 70px;
                    height: 70px;
                    border: 1px solid #dee2e6; 
                    border-radius: 6px; 
                    background-color: ${roomBackground}; 
                    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12); 
                    margin: 4px; 
                    position: relative; 
                    transition: all 0.3s ease;
                    cursor: pointer;
                    ${roomStyle}
                `;

                const roomButton = document.createElement("button");
                roomButton.className = "room-button";
                roomButton.textContent = `${room.ROOM_NUMBER}`;
                roomButton.style.cssText = "font-size: 14px; font-weight: bold; color: #333333; border: none; background: none; cursor: pointer; text-align: center; width: 100%; height: 100%; padding: 0; border-radius: 6px;";
                
                roomButton.addEventListener("click", () => {
                    handleRoomTransfer(bookingId, currentRoom, room.ROOM_ID, room.ROOM_NUMBER);
                });

                // Add hover effects
                roomContainer.addEventListener('mouseenter', function() {
                    this.style.transform = 'translateY(-3px) scale(1.05)';
                    this.style.boxShadow = '0 4px 15px rgba(0, 0, 0, 0.25)';
                });
                
                roomContainer.addEventListener('mouseleave', function() {
                    this.style.transform = 'translateY(0) scale(1)';
                    this.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.15)';
                });

                roomContainer.appendChild(roomButton);
                floorRow.appendChild(roomContainer);
            });

            grid.appendChild(floorRow);
        });

        // Re-apply any active type/view/search filter to the freshly rendered rooms
        renderTransferTypeFilter(rooms);
        applyTransferFilters();
    }

    // ✅ Function to group rooms by floor
    function groupRoomsByFloor(rooms) {
        // Safety check to ensure rooms is an array
        if (!Array.isArray(rooms)) {
            console.error("groupRoomsByFloor: rooms is not an array:", rooms);
            return {};
        }
        
        return rooms.reduce((acc, room) => {
            if (!acc[room.ROOM_FLOOR]) {
                acc[room.ROOM_FLOOR] = [];
            }
            acc[room.ROOM_FLOOR].push(room);
            return acc;
        }, {});
    }

    // ✅ Function to handle room transfer
    function handleRoomTransfer(bookingId, oldRoomId, newRoomId, newRoomNumber) {
        // const transferDate = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const now = new Date();
        const transferDate = now.getFullYear() + '-' + 
                           String(now.getMonth() + 1).padStart(2, '0') + '-' + 
                           String(now.getDate()).padStart(2, '0') + ' ' + 
                           String(now.getHours()).padStart(2, '0') + ':' + 
                           String(now.getMinutes()).padStart(2, '0') + ':' + 
                           String(now.getSeconds()).padStart(2, '0');
        


        // the price window (public/js/room_transfer_price.js): the new room's price for the nights left, changeable;
        // the difference becomes the guest's balance or change. Falls back to the plain question without it.
        const ask = typeof window.askRoomTransferPrice === 'function'
            ? window.askRoomTransferPrice({ bookingId, newRoomId, transferDate })
            : Swal.fire({
                title: "Confirm Room Transfer",
                html: `Are you sure you want to transfer to Room<b style="font-weight: bold; color: red;"> ${$('<div>').text(newRoomNumber).html()}</b>?`,
                icon: "warning",
                showCancelButton: true,
                confirmButtonText: "Yes, Transfer!",
                cancelButtonText: "Cancel",
                reverseButtons: true
            }).then((r) => ({ confirmed: r.isConfirmed, newRoomPrice: null }));

        ask.then((choice) => {
            if (choice.confirmed) {
                fetch("/dashboard/transfer-room", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        bookingId,
                        oldRoomId,
                        newRoomId,
                        transferDate,
                        newRoomPrice: choice.newRoomPrice,
                    }),
                })
                .then((response) => response.json())
                .then((data) => {
                    if (data.success !== false && data.message) {
                        Swal.fire({
                            title: "Transfer Successful!",
                            text: "The room has been successfully transferred.",
                            icon: "success",
                            confirmButtonText: "OK"
                        }).then(() => {
                            location.reload();
                        });
                    } else {
                        Swal.fire({
                            title: "Cannot transfer",
                            text: data.error || data.message || "The room could not be transferred.",
                            icon: "error",
                            confirmButtonText: "OK"
                        });
                    }
                })
                .catch((error) => {
                    console.error("Error transferring room:", error);
                    Swal.fire({
                        title: "Error",
                        text: "Failed to transfer room. Please try again.",
                        icon: "error",
                        confirmButtonText: "OK"
                    });
                });
            }
        });
    }

    // ✅ Filter rooms by search input (combined with the bed/view filters)
    searchInput.addEventListener("input", applyTransferFilters);
}

// ✅ Initialize Late Checkout Modal (Dynamic Creation)
function initializeLateCheckoutModal() {
    // Add CSS styles for late checkout modal z-index
    if (!document.getElementById('late-checkout-modal-styles')) {
        const style = document.createElement('style');
        style.id = 'late-checkout-modal-styles';
        style.textContent = `
            #lateCheckoutModal {
                z-index: 1060 !important;
            }
            #lateCheckoutModal .modal-backdrop {
                z-index: 1055 !important;
            }
            .modal-backdrop + .modal-backdrop {
                z-index: 1056 !important;
            }
            
            /* Room grid styling for late checkout modal (same as transfer modal) */
            #lateCheckoutModal .rooms-grid {
                display: block;
                padding: 10px;
                
                border-radius: 12px;
            }

            #lateCheckoutModal .room-grid {
                display: flex;
                flex-wrap: wrap;
                justify-content: center;
                gap: 10px;
                padding: 10px;
                margin-bottom: 1rem;
            }

            #lateCheckoutModal .room-container {
                display: flex;
                justify-content: center;
                align-items: center;
                width: 80px;
                height: 80px;
                border: 1px solid #ddd;
                border-radius: 8px;
                background-color: #fff;
                box-shadow: 0 2px 5px rgba(0, 0, 0, 0.1);
                margin: 5px;
                position: relative;
            }

            #lateCheckoutModal .room-container::before {
                content: "";
                position: absolute;
                top: 0;
                left: 0;
                right: 0;
                height: 5px;
                border-top-left-radius: 8px;
                border-top-right-radius: 8px;
                background-color: inherit;
            }

            #lateCheckoutModal .room-button {
                font-size: 16px;
                font-weight: bold;
                color: #333333;
                border: none;
                background: none;
                cursor: pointer;
                text-align: center;
                width: 100%;
                height: 100%;
                padding: 0;
            }

            #lateCheckoutModal .room-button:hover {
                background-color: #f0f8ff;
                border-radius: 8px;
            }

            /* Search input styling for late checkout modal */
            #lateCheckoutModal #searchLateCheckoutRoomInput {
                width: 150px;
                float: right;
                margin-bottom: 10px;
                background-color: #ffffff !important;
                color: #495057 !important;
                border: 1px solid #ced4da !important;
            }

            #lateCheckoutModal #searchLateCheckoutRoomInput::placeholder {
                color: #6c757d;
            }
        `;
        document.head.appendChild(style);
    }
    
    let modal = document.getElementById("lateCheckoutModal");
    
    // If modal doesn't exist, create it dynamically
    if (!modal) {

        const modalHTML = `
            <div class="modal fade" id="lateCheckoutModal" tabindex="-1" aria-labelledby="lateCheckoutModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false" style="z-index: 1060;">
                <div class="modal-dialog modal-dialog-centered modal-lg">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h5 class="modal-title" id="lateCheckoutModalLabel">Late Check-Out</h5>
                            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>
                        <div class="modal-body">
                            <p id="lateCheckoutMessage">Checking availability...</p>
                            <div id="lateCheckoutRoomSelection" style="display: none;">
                                <div id="lateCheckoutRoomSelectContainer" class="rooms-grid">
                                    <!-- Rooms will be dynamically added here -->
                                </div>
                            </div>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
                            <button type="button" class="btn btn-primary" id="confirmLateCheckoutButton">Confirm Late Check-Out</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        modal = document.getElementById("lateCheckoutModal");
    }
    
    const grid = modal.querySelector("#lateCheckoutRoomSelectContainer");

    // Create and style search input
    const searchInput = document.createElement("input");
    searchInput.id = "searchLateCheckoutRoomInput";
    searchInput.className = "form-control form-control-sm mb-3"; // Smaller input size
    searchInput.placeholder = "Search Room #";

    // Add search input directly to modal body
    const modalBody = modal.querySelector(".modal-body");
    modalBody.prepend(searchInput);

    // Add search functionality
    searchInput.addEventListener("input", function() {
        const searchTerm = this.value.toLowerCase();
        const roomContainers = grid.querySelectorAll(".room-container");
        
        roomContainers.forEach(container => {
            const roomNumber = container.querySelector(".room-button").textContent.toLowerCase();
            if (roomNumber.includes(searchTerm)) {
                container.style.display = "flex";
            } else {
                container.style.display = "none";
            }
        });
    });
    
    // Hotel policy: stays of 3+ nights get late check-out for free, no
    // staff decision involved. Reads the "No. of Nights" value the general
    // details modal (createDynamicRoomModal) already renders into
    // #total-days-${bookingId} (from its own daysDiff, computed once
    // regardless of which page the modal was opened from) - NOT a
    // [data-booking-id] room card's data-checkin/data-checkout, since those
    // attributes only exist on the Dashboard's own card grid
    // (views/partials/booking-card.ejs) and are missing on every other page
    // this same "Late C/O" button appears on (Booking, Agency, Calendar,
    // etc.), which made the free-waiver silently never trigger there.
    // Returns null (never waives) if the value can't be read, so the prompt
    // still shows rather than silently guessing free.
    function getLateCheckoutStayNights(bookingId) {
        const el = document.getElementById(`total-days-${bookingId}`);
        if (!el) return null;
        const nights = parseInt(String(el.textContent || '').trim(), 10);
        return Number.isFinite(nights) && nights > 0 ? nights : null;
    }

    // ✅ Function to open late checkout modal
    window.openLateCheckoutModal = async function(roomId, checkoutDate, bookingId) {
        let lateCheckoutFee = 0;
        const nights = getLateCheckoutStayNights(bookingId);
        const isFreeByPolicy = nights !== null && nights >= 3;

        if (!isFreeByPolicy) {
            try {
                if (typeof window.promptLateCheckoutFee === 'function') {
                    lateCheckoutFee = await window.promptLateCheckoutFee({ defaultAmount: 2000 });
                }
            } catch (_) {
                return;
            }
        }
        // 3+ nights: skip the Free/Amount prompt entirely and go straight to
        // fee = 0 - the existing "Apply free late check-out..." confirmation
        // (processLateCheckout) still shows, it just already knows the answer.

        window.globalLateCheckoutRoomId = roomId;
        window.globalLateCheckoutBookingId = bookingId;
        window.globalLateCheckoutFee = lateCheckoutFee;
        window.globalSelectedRoomId = null; // Reset selected room



        document.getElementById("lateCheckoutMessage").textContent = "Checking availability...";
        document.getElementById("lateCheckoutRoomSelection").style.display = "none";
        document.getElementById("lateCheckoutRoomSelectContainer").innerHTML = ""; // Clear previous rooms

        fetch(`/dashboard/late-check-room?roomId=${roomId}&checkoutDate=${checkoutDate}&currentBookingId=${bookingId}`)
            .then(response => response.json())
            .then(data => {
        

                if (!data.needRoomChange) {
                    
                    processLateCheckout(globalLateCheckoutRoomId, null, globalLateCheckoutBookingId);
                    return;
                }

                
                document.getElementById("lateCheckoutMessage").textContent = data.message;
                document.getElementById("lateCheckoutRoomSelection").style.display = "block";

                if (data.availableRooms.length === 0) {
                    document.getElementById("lateCheckoutRoomSelectContainer").innerHTML = '<p class="text-center text-muted">No available rooms</p>';
                } else {
                    // Group rooms by floor
                    const roomsByFloor = data.availableRooms.reduce((acc, room) => {
                        if (!acc[room.ROOM_FLOOR]) acc[room.ROOM_FLOOR] = [];
                        acc[room.ROOM_FLOOR].push(room);
                        return acc;
                    }, {});

                    // Create rows for each floor
                    Object.keys(roomsByFloor).forEach((floor) => {
                        const floorRow = document.createElement("div");
                        floorRow.className = "room-grid mb-4";

                        roomsByFloor[floor].forEach((room) => {
                            let roomStyle = ""; 

                            // Apply top border color based on ROOM_FLOOR
                            if (room.ROOM_FLOOR == 3) {
                                roomStyle = "border-top: 5px solid #4CAF50;";
                            } else if (room.ROOM_FLOOR == 4) {
                                roomStyle = "border-top: 5px solid #1e1bd6;";
                            } else if (room.ROOM_FLOOR == 5) {
                                roomStyle = "border-top: 5px solid #df1818;";
                            } else if (room.ROOM_FLOOR == 6) {
                                roomStyle = "border-top: 5px solid #8A2BE2;";
                            }

                            if (room.OCCUPANT_CHECK_OUT_TODAY) {
                                roomStyle = 'background-color: #CC9999';
                            }

                            const roomContainer = document.createElement("div");
                            roomContainer.className = "room-container";
                            roomContainer.style = roomStyle;

                            const roomButton = document.createElement("button");
                            roomButton.className = "room-button";
                            roomButton.textContent = `${room.ROOM_NUMBER}`;
                            roomButton.addEventListener("click", () => {
                                // Remove selection from all rooms but preserve floor colors
                                document.querySelectorAll(".room-container").forEach((container) => {
                                    // Get the original floor color styling
                                    const computedStyle = window.getComputedStyle(container);
                                    const topBorderColor = computedStyle.borderTopColor;
                                    
                                    // Reset to default border but keep floor color
                                    if (topBorderColor && topBorderColor !== 'rgba(0, 0, 0, 0)') {
                                        // If it has a floor color, preserve it
                                        container.style.border = `1px solid #ddd`;
                                        container.style.borderTop = `5px solid ${topBorderColor}`;
                                    } else {
                                        // If no floor color, just reset to default
                                        container.style.border = "1px solid #ddd";
                                    }
                                });
                                
                                // Highlight selected room with blue border but preserve floor color
                                const selectedTopBorder = window.getComputedStyle(roomContainer).borderTopColor;
                                if (selectedTopBorder && selectedTopBorder !== 'rgba(0, 0, 0, 0)') {
                                    roomContainer.style.border = "6px solid #007bff";
                                    roomContainer.style.borderTop = `10px solid ${selectedTopBorder}`;
                                } else {
                                    roomContainer.style.border = "6px solid #007bff";
                                }
                                
                                window.globalSelectedRoomId = room.ROOM_ID; // Update selected room ID
                            });

                            roomContainer.appendChild(roomButton);
                            floorRow.appendChild(roomContainer);
                        });

                        document.getElementById("lateCheckoutRoomSelectContainer").appendChild(floorRow);
                    });
                }

                // Open modal using Bootstrap's JS API with custom options
                const bootstrapModal = new bootstrap.Modal(modal, {
                    backdrop: 'static',
                    keyboard: false
                });
                
                // Ensure modal appears on top
                modal.style.zIndex = '1060';
                
                // Handle backdrop properly
                setTimeout(() => {
                    const backdrops = document.querySelectorAll('.modal-backdrop');
                    if (backdrops.length > 1) {
                        // If there are multiple backdrops, ensure the latest one is on top
                        backdrops[backdrops.length - 1].style.zIndex = '1055';
                    }
                }, 100);
                
                bootstrapModal.show();
            })
            .catch(error => console.error("🚨 Error checking late check-out:", error));
    };

    // ✅ Function to Process Late Check-Out
    window.processLateCheckout = function(currentRoomId, newRoomId, bookingId, lateCheckoutFee) {
        const fee = Number.isFinite(Number(lateCheckoutFee))
            ? Number(lateCheckoutFee)
            : (Number(window.globalLateCheckoutFee) || 0);

        // 🔥 Show Swal Confirmation Prompt Before Processing
        Swal.fire({
            title: "Are you sure?",
            text: fee > 0
                ? `Apply late check-out with a charge of ₱${fee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}?`
                : "Apply free late check-out with no additional charge?",
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: "Yes, Confirm",
            cancelButtonText: "Cancel",
        }).then((result) => {
            if (result.isConfirmed) {
                fetch("/dashboard/late-checkout", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        currentRoomId: currentRoomId,
                        newRoomId: newRoomId,
                        bookingId: bookingId,
                        lateCheckoutFee: fee,
                    }),
                })
                .then(response => response.json())
                .then(result => {
                    if (result.success) {

                        Swal.fire({
                            icon: "success",
                            title: "Late Check-Out Confirmed",
                            text: "Your Late Check-Out has been successfully processed.",
                        }).then(() => location.reload());
                    } else {

                        Swal.fire({
                            icon: "error",
                            title: "Late Check-Out Failed",
                            text: result.message || "An error occurred while processing Late Check-Out.",
                        });
                    }
                })
                .catch(error => {
                    console.error("🚨 Error processing Late Check-Out:", error);
                    Swal.fire({
                        icon: "error",
                        title: "Error",
                        text: "An unexpected error occurred while processing Late Check-Out.",
                    });
                });
            } else {
                // ❌ User clicked "Cancel" → Do nothing
                
            }
        });
    };

    // ✅ Confirm Button Click Event (Calls processLateCheckout)
    const confirmLateCheckoutButton = document.getElementById("confirmLateCheckoutButton");
    if (confirmLateCheckoutButton) {
        confirmLateCheckoutButton.addEventListener("click", () => {
            const selectedRoomId = window.globalSelectedRoomId;

            if (!selectedRoomId) {
                Swal.fire({
                    icon: "warning",
                    title: "No Room Selected",
                    text: "Please select a room before confirming Late Check-Out.",
                });
                return;
            }

            // ✅ Now this will only run AFTER the user confirms in Swal
            processLateCheckout(window.globalLateCheckoutRoomId, selectedRoomId, window.globalLateCheckoutBookingId);
        });
    }
}

// Try to initialize immediately
initializeTransferModal();
initializeLateCheckoutModal(); // Initialize late checkout modal immediately

// Also initialize when DOM is ready as backup
document.addEventListener("DOMContentLoaded", () => {
    // If not already initialized, try again
    if (typeof window.openTransferModal === 'undefined') {
        initializeTransferModal();
    }
    if (typeof window.openLateCheckoutModal === 'undefined') {
        initializeLateCheckoutModal();
    }
}); 

// Function to open checkout backtrack modal from calendar
function openCheckoutBacktrackModal(bookingId, event) {
    
    
    // Extract event data
    const roomNumber = event.getResources()[0]?.title || 'N/A';
    const guestName = event.title || 'Unknown Guest';
    const checkInDate = event.start;
    // Handle same-day check-in/check-out: if end is null, use start date
    let checkOutDate = event.end;
    if (!checkOutDate || checkOutDate === null) {
        // For same-day bookings, use check-in date as check-out date
        checkOutDate = new Date(checkInDate);
    }
    
    // Calculate days difference
    const displayDaysDiff = countStayNights(checkInDate, checkOutDate);
    
    // Create modal HTML
    const modalHTML = `
       
        <div class="modal fade" id="checkoutBacktrackModal_${bookingId}" tabindex="-1" role="dialog" aria-labelledby="checkoutBacktrackModalLabel" aria-hidden="true" data-keyboard="false" data-bs-backdrop="static" style="z-index: 1060 !important;">
            <div class="modal-dialog modal-lg modal-dialog-centered">
                <div class="modal-content" style="background-color: #ffffff; border: 4px solid #6c757d; border-radius: 8px;">
                    <div class="modal-header" style="background-color: #6c757d; border-bottom: 1px solid #6c757d;">
                        <h5 class="modal-title" id="checkoutBacktrackModalLabel_${bookingId}" style="color: #ffffff;">
                            <i class="fas fa-sign-out-alt me-2"></i>Checkout Backtrack - ${roomNumber}
                        </h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close" style="color: #ffffff;"></button>
                    </div>
                    <div class="modal-body" style="background-color: #ffffff; color: #495057;">
                        <div class="row mb-4">
                            <div class="col-md-12">
                                <div class="card" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                                    <div class="card-body" style="background-color: #ffffff;">
                                        <h6 class="card-title" style="color: #6c757d; border-bottom: 1px solid #dee2e6; padding-bottom: 8px; margin-bottom: 15px;">
                                            <i class="fas fa-user-circle me-2" style="color: #6c757d;"></i>Guest Information
                                        </h6>
                                        <div class="row">
                                            <div class="col-md-6">
                                                <div class="guest-info-item mb-3">
                                                    <div class="d-flex align-items-center">
                                                        <div class="info-icon me-3" style="width: 32px; height: 32px; background-color: #2196F3; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                                                            <i class="fas fa-user" style="color: white; font-size: 14px;"></i>
                                                        </div>
                                                        <div>
                                                            <small style="color: #6c757d; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">Guest Name</small>
                                                            <div style="color: #495057; font-weight: 600; font-size: 16px;">${guestName}</div>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div class="guest-info-item mb-3">
                                                    <div class="d-flex align-items-center">
                                                        <div class="info-icon me-3" style="width: 32px; height: 32px; background-color: #4CAF50; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                                                            <i class="fas fa-bed" style="color: white; font-size: 14px;"></i>
                                                        </div>
                                                        <div>
                                                            <small style="color: #6c757d; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">Room Number</small>
                                                            <div style="color: #495057; font-weight: 600; font-size: 16px;">${roomNumber}</div>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div class="guest-info-item mb-3">
                                                    <div class="d-flex align-items-center">
                                                        <div class="info-icon me-3" style="width: 32px; height: 32px; background-color: #FF9800; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                                                            <i class="fas fa-calendar-alt" style="color: white; font-size: 14px;"></i>
                                                        </div>
                                                        <div>
                                                            <small style="color: #6c757d; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">Duration</small>
                                                            <div style="color: #495057; font-weight: 600; font-size: 16px;">${displayDaysDiff} day${displayDaysDiff !== 1 ? 's' : ''}</div>
                                                        </div>
                                                    </div>
                                                </div>

                                               
                                            </div>
                                            <div class="col-md-6">
                                             <div class="guest-info-item mb-3">
                                                    <div class="d-flex align-items-center">
                                                        <div class="info-icon me-3" style="width: 32px; height: 32px; background-color: #FFC107; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                                                            <i class="fas fa-sign-in-alt" style="color: white; font-size: 14px;"></i>
                                                        </div>
                                                        <div>
                                                            <small style="color: #6c757d; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">Check-in Date</small>
                                                            <div id="backtrack-checkin-${bookingId}" style="color: #495057; font-weight: 600; font-size: 16px;">${checkInDate.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</div>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div class="guest-info-item mb-3">
                                                    <div class="d-flex align-items-center">
                                                        <div class="info-icon me-3" style="width: 32px; height: 32px; background-color: #F44336; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                                                            <i class="fas fa-sign-out-alt" style="color: white; font-size: 14px;"></i>
                                                        </div>
                                                        <div>
                                                            <small style="color: #6c757d; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">Check-out Date</small>
                                                            <div id="backtrack-checkout-${bookingId}" style="color: #495057; font-weight: 600; font-size: 16px;">${checkOutDate.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</div>
                                                        </div>
                                                    </div>
                                                </div>
                                            
                                                <div class="guest-info-item">
                                                    <div class="d-flex align-items-center">
                                                        <div class="info-icon me-3" style="width: 32px; height: 32px; background-color: #9C27B0; border-radius: 50%; display: flex; align-items: center; justify-content: center;">
                                                            <i class="fas fa-check-circle" style="color: white; font-size: 14px;"></i>
                                                        </div>
                                                        <div>
                                                            <small style="color: #6c757d; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">Status</small>
                                                            <div style="color: #495057; font-weight: 600; font-size: 16px;">Successfully checked out</div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        
                        <div class="row">
                            <div class="col-12">
                                <div class="card" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                                    <div class="card-body" style="background-color: #ffffff;">
                                        <h6 class="card-title" style="color: #6c757d; border-bottom: 1px solid #dee2e6; padding-bottom: 8px; margin-bottom: 15px;">Checkout Summary</h6>
                                        <div class="table-responsive">
                                            <table class="table table-borderless" style="color: #6c757d; background-color: transparent !important; border: none !important; font-size: 1rem; font-weight: 500;">
                                                <tbody style="background-color: transparent !important;">
                                                    <tr style="background-color: transparent !important; border: none !important;">
                                                        <td style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">Room Cost:</td>
                                                        <td class="text-end" style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">₱<span id="room-cost-${bookingId}">Loading...</span></td>
                                                    </tr>
                                                    <tr style="background-color: transparent !important; border: none !important;">
                                                        <td style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">Extra Services:</td>
                                                        <td class="text-end" style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">₱<span id="services-cost-${bookingId}">Loading...</span></td>
                                                    </tr>
                                                    <tr style="background-color: transparent !important; border: none !important;">
                                                        <td style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">Extended Stay:</td>
                                                        <td class="text-end" style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">₱<span id="extension-cost-${bookingId}">Loading...</span></td>
                                                    </tr>
                                                    <tr style="background-color: transparent !important; border: none !important;">
                                                        <td style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">Late Checkout:</td>
                                                        <td class="text-end" style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">₱<span id="late-checkout-${bookingId}">Loading...</span></td>
                                                    </tr>
                                                    <tr class="border-top" style="border-color: #dee2e6 !important; background-color: transparent !important;">
                                                        <td style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">Total Amount:</td>
                                                        <td class="text-end" style="background-color: transparent !important; border: none !important; color: #6c757d; font-size: 1rem; font-weight: 500;">₱<span id="total-amount-${bookingId}">Loading...</span></td>
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer" style="background-color: #6c757d; border-top: 1px solid #6c757d;">
                        <button type="button" class="btn btn-secondary" id="generalInfoBtn_${bookingId}">
                            <i class="fas fa-info-circle me-2"></i>General Info
                        </button>

                        <button type="button" class="btn btn-secondary" id="billingBtn_${bookingId}" data-booking-id="${bookingId}" onclick="window.showBilling('${bookingId}')">
                            <i class="fas fa-credit-card me-2"></i>Billing
                        </button>

                        <button type="button" class="btn btn-secondary" onclick="viewFullBookingDetails('${bookingId}')" >
                            <i class="fas fa-file-alt me-2"></i>View Details
                        </button>

                        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal" >
                            <i class="fas fa-times me-2"></i>Close
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;
    
    // Remove existing modal if any (dispose first so backdrop is not orphaned)
    const existingModal = document.getElementById(`checkoutBacktrackModal_${bookingId}`);
    if (existingModal) {
        if (typeof window.disposeBootstrapModal === 'function') {
            window.disposeBootstrapModal(existingModal);
        } else {
            const existingInstance = bootstrap.Modal.getInstance(existingModal);
            if (existingInstance) existingInstance.dispose();
        }
        existingModal.remove();
    }

    if (typeof window.cleanupModalOverlays === 'function') {
        window.cleanupModalOverlays();
    }
    
    // Add modal to body
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    // Show modal
    const checkoutModalEl = document.getElementById(`checkoutBacktrackModal_${bookingId}`);
    if (typeof window.showBootstrapModal === 'function') {
      window.showBootstrapModal(checkoutModalEl, { backdrop: 'static', keyboard: true });
    } else {
      const modal = new bootstrap.Modal(checkoutModalEl, { backdrop: 'static', keyboard: true });
      modal.show();
    }

    checkoutModalEl.addEventListener('hidden.bs.modal', () => {
      if (typeof window.cleanupModalOverlays === 'function') {
        window.cleanupModalOverlays();
      }
    }, { once: true });

    if (typeof window.attachCalendarGlowOnBootstrapModal === 'function') {
      window.attachCalendarGlowOnBootstrapModal(checkoutModalEl, bookingId);
    }
    
    // Add event listeners for footer buttons
    setTimeout(() => {
        const billingBtn = document.getElementById(`billingBtn_${bookingId}`);
        if (billingBtn) {
            billingBtn.addEventListener('click', function() {
                if (typeof window.showBilling === 'function') {
                    window.showBilling(bookingId);
                } else {
                    console.error('Billing handler not loaded. Please refresh the page.');
                }
            });
        }

        const generalInfoBtn = document.getElementById(`generalInfoBtn_${bookingId}`);
        if (generalInfoBtn) {
            generalInfoBtn.addEventListener('click', () => {
                if (typeof window.suppressCalendarScheduleBarGlow === 'function') {
                    window.suppressCalendarScheduleBarGlow(bookingId);
                }

                // Hide checkout backtrack modal while viewing general info
                const checkoutModalEl = document.getElementById(`checkoutBacktrackModal_${bookingId}`);
                if (checkoutModalEl) {
                    bootstrap.Modal.getOrCreateInstance(checkoutModalEl).hide();
                }

                // When General Info closes, bring the checkout modal back
                const attachRestoreListener = () => {
                    const dynamicModal = document.getElementById(`dynamicRoomModal_${bookingId}`);
                    if (dynamicModal) {
                        const restoreCheckout = () => {
                            if (typeof window.suppressCalendarScheduleBarGlow === 'function') {
                                window.suppressCalendarScheduleBarGlow(bookingId);
                            }
                            const checkoutEl = document.getElementById(`checkoutBacktrackModal_${bookingId}`);
                            if (checkoutEl) {
                                const checkoutInstance = bootstrap.Modal.getOrCreateInstance(checkoutEl);
                                if (typeof window.attachCalendarGlowOnBootstrapModal === 'function') {
                                    window.attachCalendarGlowOnBootstrapModal(checkoutEl, bookingId);
                                }
                                checkoutInstance.show();
                            }
                        };
                        dynamicModal.addEventListener('hidden.bs.modal', restoreCheckout, { once: true });
                        return true;
                    }
                    return false;
                };

                // Try immediately, then once more shortly after in case modal is still rendering
                if (!attachRestoreListener()) {
                    setTimeout(attachRestoreListener, 200);
                }

                // Mirror calendar modal behavior: open the room menu modal for general info
                if (typeof openRoomMenuModal === 'function') {
                    openRoomMenuModal(bookingId, event);
                } else {
                    console.error('openRoomMenuModal function not found');
                }
            });
        }
    }, 100);
    
    // Load checkout data
    loadCheckoutData(bookingId);
}

// Function to load checkout data
function loadCheckoutData(bookingId) {
    
    
    // Load booking details - use correct endpoint
    fetch(`/booking/booking_details/${bookingId}`)
        .then(response => {
    
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response.json();
        })
        .then(data => {

            // Append the actual check-in / check-out time to the date lines
            const ciEl = document.getElementById(`backtrack-checkin-${bookingId}`);
            const coEl = document.getElementById(`backtrack-checkout-${bookingId}`);
            const ciTime = formatActualTimeOnly(data.ACTUAL_CHECK_IN_DT);
            const coTime = formatActualTimeOnly(data.ACTUAL_CHECK_OUT_DT);
            if (ciEl && ciTime && ciEl.textContent.indexOf('·') === -1) ciEl.textContent += ` · ${ciTime}`;
            if (coEl && coTime && coEl.textContent.indexOf('·') === -1) coEl.textContent += ` · ${coTime}`;

            // Base room cost only — extensions are shown on a separate line
            const roomCostElement = document.getElementById(`room-cost-${bookingId}`);
            if (roomCostElement) {
                const roomCost = parseFloat(data.ROOM_COST || data.room_cost || 0) || 0;
                roomCostElement.textContent = roomCost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            }
            
            // Load services cost
            loadServicesCost(bookingId);
        })
        .catch(error => {
            console.error('Error loading checkout data:', error);
            // Set default values on error
            const roomCostElement = document.getElementById(`room-cost-${bookingId}`);
            if (roomCostElement) {
                roomCostElement.textContent = '0.00';
            }
            loadServicesCost(bookingId);
        });
}

function isCheckoutExtensionService(service) {
    return service.SERVICE_ID === -999
        || service.SERVICE_NAME === 'Extended Stay'
        || service.SERVICE_NAME === 'Extended Day';
}

function isCheckoutLateCheckoutService(service) {
    return service.SERVICE_ID === 72;
}

function formatCheckoutAmount(amount) {
    return (parseFloat(amount) || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

// Function to load services cost
function loadServicesCost(bookingId) {
    fetch(`/booking/get-booking-services/${bookingId}`)
        .then(response => response.json())
        .then(response => {
            const services = response.data || response;

            let totalServicesCost = 0;
            let totalExtensionCost = 0;
            let totalLateCheckoutCost = 0;

            if (Array.isArray(services) && services.length > 0) {
                services.forEach(service => {
                    const cost = parseFloat(service.TOTAL_COST) || 0;
                    const quantity = parseInt(service.QTY, 10) || 0;
                    if (isNaN(cost) || isNaN(quantity)) return;

                    if (isCheckoutExtensionService(service)) {
                        totalExtensionCost += cost * quantity;
                    } else if (isCheckoutLateCheckoutService(service)) {
                        totalLateCheckoutCost += cost;
                    } else {
                        totalServicesCost += cost;
                    }
                });
            }

            const servicesCostElement = document.getElementById(`services-cost-${bookingId}`);
            if (servicesCostElement) {
                servicesCostElement.textContent = formatCheckoutAmount(totalServicesCost);
            }

            const extensionCostElement = document.getElementById(`extension-cost-${bookingId}`);
            if (extensionCostElement) {
                extensionCostElement.textContent = formatCheckoutAmount(totalExtensionCost);
            }

            const lateCheckoutElement = document.getElementById(`late-checkout-${bookingId}`);
            if (lateCheckoutElement) {
                lateCheckoutElement.textContent = formatCheckoutAmount(totalLateCheckoutCost);
            }

            updateCheckoutTotal(bookingId);
        })
        .catch(error => {
            console.error('Error loading services cost:', error);
            const servicesCostElement = document.getElementById(`services-cost-${bookingId}`);
            if (servicesCostElement) servicesCostElement.textContent = '0.00';

            const extensionCostElement = document.getElementById(`extension-cost-${bookingId}`);
            if (extensionCostElement) extensionCostElement.textContent = '0.00';

            const lateCheckoutElement = document.getElementById(`late-checkout-${bookingId}`);
            if (lateCheckoutElement) lateCheckoutElement.textContent = '0.00';

            updateCheckoutTotal(bookingId);
        });
}

// Function to update checkout total
function updateCheckoutTotal(bookingId) {
    // Get room cost with proper parsing
    const roomCostElement = document.getElementById(`room-cost-${bookingId}`);
    const roomCostText = roomCostElement?.textContent || '0.00';
    const roomCost = parseFloat(roomCostText.replace(/[₱,]/g, '')) || 0;
    
    // Get services cost with proper parsing
    const servicesCostElement = document.getElementById(`services-cost-${bookingId}`);
    const servicesCostText = servicesCostElement?.textContent || '0.00';
    const servicesCost = parseFloat(servicesCostText.replace(/[₱,]/g, '')) || 0;
    
    const extensionCostElement = document.getElementById(`extension-cost-${bookingId}`);
    const extensionCostText = extensionCostElement?.textContent || '0.00';
    const extensionCost = parseFloat(extensionCostText.replace(/[₱,]/g, '')) || 0;

    const lateCheckoutElement = document.getElementById(`late-checkout-${bookingId}`);
    const lateCheckoutText = lateCheckoutElement?.textContent || '0.00';
    const lateCheckout = parseFloat(lateCheckoutText.replace(/[₱,]/g, '')) || 0;
    
    const totalAmount = roomCost + servicesCost + extensionCost + lateCheckout;
    
    // Update total display
    const totalElement = document.getElementById(`total-amount-${bookingId}`);
    if (totalElement) {
        if (!isNaN(totalAmount) && totalAmount >= 0) {
            totalElement.textContent = totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        } else {
            totalElement.textContent = '0.00';
        }
    }
}

// Function to load billing data
function loadBillingData(bookingId) {
    
    // Use the same endpoint as the working showBilling function
    fetch(`/booking/get-billing/${bookingId}?_=${Date.now()}`)
        .then(response => response.json())
        .then(data => {
            
            // Update customer name
            const customerNameElement = document.getElementById('customerName');
            if (customerNameElement && data.customerName) {
                customerNameElement.textContent = data.customerName;
            } else {
                customerNameElement.textContent = 'Guest';
            }
            
            // Update confirmation number
            const confNumberElement = document.getElementById('confNumber');
            if (confNumberElement && data.confNumber) {
                confNumberElement.textContent = data.confNumber;
            }
            
            // Update invoice date
            const invoiceDateElement = document.getElementById('invoiceDate');
            if (invoiceDateElement && data.invoiceDate) {
                invoiceDateElement.textContent = data.invoiceDate;
            }
            
            // Update room number in modal header
            const billingRoomNumberElement = document.getElementById('billingRoomNumber');
            if (billingRoomNumberElement && data.roomNumber) {
                billingRoomNumberElement.textContent = data.roomNumber;
            }

            const billingReceiptRoomNoElement = document.getElementById('billingReceiptRoomNo');
            if (billingReceiptRoomNoElement) {
                billingReceiptRoomNoElement.textContent = data.roomNumber ? `Room ${data.roomNumber}` : '';
            }
            
            // Populate billing table with items
            const tableBody = document.querySelector('#modal-billing table tbody');
            if (tableBody && data.items && Array.isArray(data.items)) {
                tableBody.innerHTML = '';
                data.items.forEach((item, index) => {
                    // Check if service is Upgrade (by description or serviceId)
                    const isUpgrade = (item.description || '').toLowerCase() === 'upgrade' ||
                                     item.serviceId === 71 ||
                                     item.SERVICE_ID === 71;
                    
                    // For Upgrade services, display "-" instead of basePrice and qty
                    const displayBasePrice = isUpgrade ? '-' : `₱${parseFloat(item.basePrice || 0).toFixed(2)}`;
                    const displayQty = isUpgrade ? '-' : (item.qty || '-');
                    
                    const row = document.createElement('tr');
                    row.innerHTML = `
                        <td class="text-center">${index + 1}</td>
                        <td class="text-center">${new Date(item.date).toLocaleDateString()}</td>
                        <td class="text-center">${item.description}</td>
                        <td class="text-center">${displayBasePrice}</td>
                        <td class="text-center">${displayQty}</td>
                        <td class="text-right">₱${parseFloat(item.subTotal).toFixed(2)}</td>
                    `;
                    tableBody.appendChild(row);
                });
            }
            
            // Calculate and update totals with Reservation Fee and Discount
            if (data.items && Array.isArray(data.items)) {
                let totalPaid = 0;
                let totalUnpaid = 0;
                
                data.items.forEach(item => {
                    const amount = parseFloat(item.subTotal) || 0;
                    if (item.status === 'paid') {
                        totalPaid += amount;
                    } else {
                        totalUnpaid += amount;
                    }
                });
                
                // Calculate total amount including reservation fee and discount
                const subTotal = data.items.reduce((sum, item) => sum + item.subTotal, 0);
                const reservationFee = parseFloat(data.reservationFee) || 0;
                const discountAmount = parseFloat(data.discountAmount) || 0;
                const totalAmount = subTotal - reservationFee - discountAmount;
                
                // Calculate final balance including reservation fee and discount
                const finalBalance = totalAmount - totalPaid;
                
                // Update total paid
                const totalPaidElement = document.getElementById('totalPaid');
                if (totalPaidElement) {
                    totalPaidElement.textContent = `₱${totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
                }
                
                // Update balance
                const balanceElement = document.getElementById('balanceAmount');
                if (balanceElement) {
                    balanceElement.textContent = `₱${finalBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
                }
                
                // Update total payment
                const totalPaymentElement = document.getElementById('totalPayment');
                if (totalPaymentElement) {
                    totalPaymentElement.textContent = `₱${totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
                }
                
                // Show/hide paid image overlay based on payment status (including reservation fee consideration)
                const allItemsPaid = data.items.every(item => item.status === 'paid');
                const allPaid = allItemsPaid && (finalBalance <= 0);
                const paidImageOverlay = document.getElementById('paidImageOverlay');
                if (paidImageOverlay) {
                    if (allPaid && totalPaid > 0) {
                        paidImageOverlay.style.display = 'block';
                        paidImageOverlay.classList.add('show-paid-status');
                    } else {
                        paidImageOverlay.style.display = 'none';
                        paidImageOverlay.classList.remove('show-paid-status');
                    }
                }
                
                // Update button state
                const proceedButton = document.getElementById('proceedToPaymentButton');
                if (proceedButton) {
                    if (allPaid && totalPaid > 0) {
                        proceedButton.disabled = true;
                        proceedButton.textContent = 'Payment Completed';
                        proceedButton.classList.remove('btn-payment');
                        proceedButton.classList.add('btn-success');
                    } else {
                        proceedButton.disabled = false;
                        proceedButton.textContent = 'Proceed to Payment';
                        proceedButton.classList.remove('btn-success');
                        proceedButton.classList.add('btn-payment');
                    }
                }
            }
            
            // Log all available fields for debugging
            
            // Handle Reservation Fee Display
            if (data.reservationFee && parseFloat(data.reservationFee) > 0) {
                const reservationFeeRow = document.getElementById('reservationFeeRow');
                const reservationFeeElement = document.getElementById('billingReservationFee');
                if (reservationFeeRow && reservationFeeElement) {
                    reservationFeeRow.style.display = 'block';
                    reservationFeeElement.textContent = `₱${parseFloat(data.reservationFee).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
                    // Align the amount to the right like Paid and Balance
                    reservationFeeElement.style.textAlign = 'right';
                }
            } else {
                const reservationFeeRow = document.getElementById('reservationFeeRow');
                if (reservationFeeRow) {
                    reservationFeeRow.style.display = 'none';
                }
            }
            
            // Handle Discount Display
            if (data.discountAmount && parseFloat(data.discountAmount) > 0) {
                const discountRow = document.getElementById('discountRow');
                const discountElement = document.getElementById('billingDiscountAmount');
                if (discountRow && discountElement) {
                    discountRow.style.display = 'block';
                    discountElement.textContent = `₱${parseFloat(data.discountAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
                    // Align the amount to the right like Paid and Balance
                    discountElement.style.textAlign = 'right';
                }
            } else {
                const discountRow = document.getElementById('discountRow');
                if (discountRow) {
                    discountRow.style.display = 'none';
                }
            }
        })
        .catch(error => {
            console.error('Error loading billing data:', error);
            // Set default values if API fails
            const customerNameElement = document.getElementById('customerName');
            if (customerNameElement) customerNameElement.textContent = 'Guest';
        });
}

// Function to load billing services
function loadBillingServices(bookingId) {
    
    fetch(`/booking/get-booking-services/${bookingId}`)
        .then(response => response.json())
        .then(response => {
            // Handle new response format: { success: true, data: [...] }
            const services = response.data || response;
            
            // Find the billing table tbody in the modal
            const tableBody = document.querySelector('#modal-billing table tbody');
            if (!tableBody) {
                console.error('Billing table tbody not found');
                return;
            }
            
            tableBody.innerHTML = '';
            
            if (Array.isArray(services) && services.length > 0) {
                services.forEach((service, index) => {
                    const cost = parseFloat(service.TOTAL_COST) || 0;
                    const quantity = parseInt(service.QTY) || 0;
                    const totalCost = cost * quantity;
                    
                    const row = document.createElement('tr');
                    row.innerHTML = `
                        <td class="text-center">${index + 1}</td>
                        <td class="text-center">${new Date().toLocaleDateString()}</td>
                        <td class="text-center">${service.SERVICE_NAME || 'Room Service'}</td>
                        <td class="text-center">₱${cost.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                        <td class="text-center">${quantity}</td>
                        <td class="text-right">₱${totalCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                    `;
                    tableBody.appendChild(row);
                });
            } else {
                // If no services, add a default room row
                const tableBody = document.querySelector('#modal-billing table tbody');
                if (tableBody) {
                    tableBody.innerHTML = `
                        <tr>
                            <td class="text-center">1</td>
                            <td class="text-center">${new Date().toLocaleDateString()}</td>
                            <td class="text-center">Room Accommodation</td>
                            <td class="text-center">₱0.00</td>
                            <td class="text-center">1</td>
                            <td class="text-right">₱0.00</td>
                        </tr>
                    `;
                }
            }
            
            // Update payment status
            updateBillingPaymentStatus(bookingId);
        })
        .catch(error => {
            console.error('Error loading billing services:', error);
            // Add default row if services fail to load
            const tableBody = document.querySelector('#modal-billing table tbody');
            if (tableBody) {
                tableBody.innerHTML = `
                    <tr>
                        <td class="text-center">1</td>
                        <td class="text-center">${new Date().toLocaleDateString()}</td>
                        <td class="text-center">Room Accommodation</td>
                        <td class="text-center">₱0.00</td>
                        <td class="text-center">1</td>
                        <td class="text-right">₱0.00</td>
                    </tr>
                `;
            }
            updateBillingPaymentStatus(bookingId);
        });
}

// Function to update billing payment status
function updateBillingPaymentStatus(bookingId) {
    
    fetch(`/booking/unpaid_balance/${bookingId}`)
        .then(response => response.json())
        .then(data => {
            
            const totalPaid = data.total_paid || 0;
            const totalUnpaid = data.total_unpaid_balance || 0;
            
            // Update paid amount
            const totalPaidElement = document.getElementById('totalPaid');
            if (totalPaidElement) {
                totalPaidElement.textContent = `₱${totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
            }
            
            // Update balance
            const balanceElement = document.getElementById('balanceAmount');
            if (balanceElement) {
                balanceElement.textContent = `₱${totalUnpaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
            }
            
            // Show/hide paid image overlay
            const paidImageOverlay = document.getElementById('paidImageOverlay');
            if (paidImageOverlay) {
                if (totalUnpaid <= 0 && totalPaid > 0) {
                    paidImageOverlay.style.display = 'block';
                    paidImageOverlay.classList.add('show-paid-status');
                } else {
                    paidImageOverlay.style.display = 'none';
                    paidImageOverlay.classList.remove('show-paid-status');
                }
            } else {
                console.error('Paid image overlay element not found');
            }
            
            // Update button state
            const proceedButton = document.getElementById('proceedToPaymentButton');
            if (proceedButton) {
                if (totalUnpaid <= 0 && totalPaid > 0) {
                    proceedButton.disabled = true;
                    proceedButton.textContent = 'Payment Completed';
                    proceedButton.classList.remove('btn-payment');
                    proceedButton.classList.add('btn-success');
                } else {
                    proceedButton.disabled = false;
                    proceedButton.textContent = 'Proceed to Payment';
                    proceedButton.classList.remove('btn-success');
                    proceedButton.classList.add('btn-payment');
                }
            }
        })
        .catch(error => {
            console.error('Error updating payment status:', error);
            // Set default values if API fails
            const totalPaidElement = document.getElementById('totalPaid');
            const balanceElement = document.getElementById('balanceAmount');
            const totalPaymentElement = document.getElementById('totalPayment');
            
            if (totalPaidElement) totalPaidElement.textContent = '₱0.00';
            if (balanceElement) balanceElement.textContent = '₱0.00';
            if (totalPaymentElement) {
                const totalCost = parseFloat(totalPaymentElement.textContent.replace('₱', '').replace(',', '')) || 0;
                totalPaymentElement.textContent = `₱${totalCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
            }
        });
}

function previewVoucher(bookingId) {
    if (!bookingId) return;
    window.open(`/booking/voucher/${bookingId}`, '_blank');
}

function closeAllActionPopups() {
    document.querySelectorAll('.voucher-action-menu').forEach(function (menu) {
        menu.classList.remove('show');
        menu.style.display = 'none';
        menu.hidden = true;
    });
}

function toggleActionPopup(menuId, event) {
    if (event) {
        event.stopPropagation();
    }

    const menu = document.getElementById(menuId);
    if (!menu) return;

    const willShow = !menu.classList.contains('show');
    closeAllActionPopups();
    if (willShow) {
        menu.classList.add('show');
        menu.style.display = 'flex';
        menu.hidden = false;
    }
}

function confirmSendDocument(documentLabel, contact) {
    const hasContact = contact && contact !== '-' && contact !== 'N/A';
    return Swal.fire({
        title: 'Send ' + documentLabel,
        html: hasContact
            ? 'Send ' + documentLabel.toLowerCase() + ' to <strong>' + contact + '</strong>?'
            : 'No contact number on file for this guest.',
        icon: hasContact ? 'question' : 'warning',
        showCancelButton: true,
        confirmButtonText: hasContact ? 'Send' : 'OK',
        cancelButtonText: 'Cancel'
    }).then(function (result) {
        if (!result.isConfirmed || !hasContact) return false;
        Swal.fire('Sent', documentLabel + ' send request has been queued.', 'success');
        return true;
    });
}

function closeAllVoucherActionMenus() {
    closeAllActionPopups();
}

function toggleVoucherActions(bookingId, event) {
    toggleActionPopup('voucherActionMenu_' + bookingId, event);
}

function printVoucher(bookingId) {
    closeAllActionPopups();
    previewVoucher(bookingId);
}

function sendVoucher(bookingId) {
    closeAllActionPopups();
    if (!bookingId) return;

    const contactEl = document.getElementById(`guest-contact-${bookingId}`);
    const contact = contactEl ? contactEl.textContent.trim() : '';
    confirmSendDocument('Voucher', contact);
}

function printInvoice(bookingId) {
    closeAllActionPopups();
    generateInvoice(bookingId);
}

function sendInvoice(bookingId) {
    closeAllActionPopups();
    if (!bookingId) return;

    const contactEl = document.getElementById(`guest-contact-${bookingId}`);
    const contact = contactEl ? contactEl.textContent.trim() : '';
    confirmSendDocument('Invoice', contact);
}

if (!window._actionPopupListenerAttached) {
    window._actionPopupListenerAttached = true;
    document.addEventListener('click', closeAllActionPopups);
}

(function ensureVoucherActionMenuCss() {
    if (document.getElementById('voucher-action-menu-css')) return;
    const style = document.createElement('style');
    style.id = 'voucher-action-menu-css';
    style.textContent = `
      .voucher-action-wrap {
        position: relative;
        display: inline-block;
        overflow: visible;
      }
      .voucher-action-menu {
        position: absolute;
        bottom: calc(100% + 8px);
        left: 50%;
        transform: translateX(-50%);
        display: none !important;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        background: #ffffff;
        border: 1px solid #dee2e6;
        border-radius: 8px;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
        z-index: 20;
        min-width: 96px;
      }
      .voucher-action-menu.show {
        display: flex !important;
      }
      .voucher-action-menu::after {
        content: '';
        position: absolute;
        top: 100%;
        left: 50%;
        transform: translateX(-50%);
        border: 6px solid transparent;
        border-top-color: #ffffff;
      }
      .voucher-action-btn {
        white-space: nowrap;
        font-size: 12px;
        font-weight: 600;
        width: 100%;
      }
    `;
    document.head.appendChild(style);
})();

function generateInvoice(bookingId) {
    if (!bookingId) return;
    window.open(`/booking/generate-invoice/${bookingId}`, '_blank');
}

function downloadVoucher(bookingId) {
    if (!bookingId) return;

    const form = document.createElement('form');
    form.method = 'POST';
    form.action = '/booking/generate-voucher?download=1';
    form.target = '_self';

    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = 'bookingId';
    input.value = bookingId;
    form.appendChild(input);

    document.body.appendChild(form);
    form.submit();
    form.remove();
}

// Function to view full booking details (redirect to booking page)
function viewFullBookingDetails(bookingId) {
    // First check if booking is an agency booking
    fetch(`/booking/booking_details/${bookingId}`)
        .then(function(res){
            return res && res.ok ? res.json() : null;
        })
        .then(function(bookingData){
            // Check if it's an agency booking
            if (bookingData && bookingData.BOOKING_CHANNEL === 'agency') {
                // Navigate to agency booking page if it's an agency booking
                window.open(`/booking/agency?highlight=${bookingId}`, '_blank');
                return;
            }
            
            // If not agency, check if it's a group booking
            fetch(`/payments/group-breakdown/${bookingId}`)
                .then(function(res){
                    return res && res.ok ? res.json() : null;
                })
                .then(function(resp){
                    var isGroup = !!(resp && (resp.success || resp.isGroup) && resp.isGroup);
                    var groupId = isGroup ? (resp.groupId || resp.GROUP_ID || resp.group_id) : null;
                    
                    // If it's a group booking, show as individual booking in single booking page
                    // This will use individual calculation for TOTAL_PAYMENT and BALANCE
                    // The highlight parameter will trigger useIndividualCalculation flag in backend
                    if (isGroup && groupId && String(groupId) !== '0') {
                        // Option 1: View as single booking with individual amounts
                        window.open(`/booking?highlight=${bookingId}`, '_blank');
                        // Option 2: If you want to view group booking page instead, uncomment below:
                        // window.open(`/booking/group?highlight=${groupId}`, '_blank');
                        return;
                    }
                    // For non-group bookings, view as single booking
                    window.open(`/booking?highlight=${bookingId}`, '_blank');
                })
                .catch(function(){
                    // On error, still try to view as single booking
                    window.open(`/booking?highlight=${bookingId}`, '_blank');
                });
        })
        .catch(function(error){
            console.error('Error checking booking channel:', error);
            // On error, check for group booking as fallback
            fetch(`/payments/group-breakdown/${bookingId}`)
                .then(function(res){
                    return res && res.ok ? res.json() : null;
                })
                .then(function(resp){
                    var isGroup = !!(resp && (resp.success || resp.isGroup) && resp.isGroup);
                    var groupId = isGroup ? (resp.groupId || resp.GROUP_ID || resp.group_id) : null;
                    
                    if (isGroup && groupId && String(groupId) !== '0') {
                        window.open(`/booking?highlight=${bookingId}`, '_blank');
                        return;
                    }
                    window.open(`/booking?highlight=${bookingId}`, '_blank');
                })
                .catch(function(){
                    // Final fallback: try to view as single booking
                    window.open(`/booking?highlight=${bookingId}`, '_blank');
                });
        });
}

// Function to load existing services from database for the dynamic modal
function loadExistingServicesForModal(bookingId) {
    refreshGroupRemoveButton(bookingId);
    fillGroupTag(bookingId);
    fetch(`/booking/get-booking-services/${bookingId}`)
        .then(response => response.json())
        .then(response => {
            // Handle new response format: { success: true, data: [...] }
            const services = response.data || response;
            // Clear the existing services map for this booking
            addedServicesMap[bookingId] = [];
            
            // Add existing services to the map
            if (Array.isArray(services) && services.length > 0) {
                services.forEach(service => {
                    // Calculate unit cost from total cost and quantity
                    const totalCost = parseFloat(service.TOTAL_COST) || 0;
                    const quantity = parseInt(service.QTY) || 1;
                    
                    // For custom services, use SERVICE_COST from query if available
                    // For Extended Stay (SERVICE_ID = -999), TOTAL_COST is already cost per unit (cost per day)
                    // For other regular services, calculate from TOTAL_COST / QTY
                    let unitCost = 0;
                    if (service.SERVICE_ID === -1 && service.SERVICE_COST) {
                        // Custom service - use SERVICE_COST from query (already calculated)
                        unitCost = parseFloat(service.SERVICE_COST) || 0;
                    } else if (service.SERVICE_ID === -999) {
                        // Extended Stay: TOTAL_COST is already cost per unit (cost per day)
                        unitCost = totalCost;
                    } else {
                        // Regular service - calculate unit cost
                        unitCost = quantity > 0 ? totalCost / quantity : 0;
                    }
                    
                    // REGULAR SERVICES: merge identical rows (same id/status/cost)
                    if (service.SERVICE_ID !== -1) {
                        const existingService = addedServicesMap[bookingId].find(s =>
                            s.SERVICE_ID === service.SERVICE_ID && 
                            s.STATUS === service.STATUS &&
                            Math.abs(s.SERVICE_COST - unitCost) < 0.01
                        );
                        
                        if (existingService) {
                            existingService.QUANTITY += quantity;
                            existingService.ALREADY_SAVED = true;
                            return;
                        }
                    }

                    // CUSTOM SERVICES: bawat row sa DB ay hiwalay na entry
                    addedServicesMap[bookingId].push({
                        SERVICE_ID: service.SERVICE_ID,
                        SERVICE_NAME: service.SERVICE_NAME || 'Unknown Service',
                        SERVICE_COST: unitCost,
                        QUANTITY: quantity,
                        STATUS: service.STATUS || 'unpaid',
                        IS_CUSTOM: service.SERVICE_ID === -1,
                        BS_ID: service.BS_ID,
                        PAID_BY: service.PAID_BY, PAID_DT: service.PAID_DT, PAID_METHOD: service.PAID_METHOD, PAID_REMARKS: service.PAID_REMARKS, PAID_AMOUNT: service.PAID_AMOUNT, TRANSFER: service.TRANSFER || null,
                        ALREADY_SAVED: true // Mark as already saved since it came from database
                    });
                });
            }
            
            // Update the services list display
            updateAddedServicesList(bookingId);
            
            // Recalculate totals
            calculateTotalCost(bookingId);
            calculateBalance(bookingId, bookingId);
        })
        .catch(error => {
            console.error('Error loading existing services for modal:', error);
        });
}

// ==================== REMARKS/NOTES FUNCTIONALITY ====================

// Global variable to store remarks data
let remarksData = {};

// Function to open remarks modal
function openRemarksModal(bookingId) {
    // Create and show the remarks modal
    createRemarksModal(bookingId);
}

// Open remarks modal with Memo category preset
function openRemarksModalWithMemo(bookingId) {
    createRemarksModal(bookingId);
    // After modal is created, preset category to 'Memo'
    setTimeout(() => {
        const categorySel = document.getElementById(`remarkCategory_${bookingId}`);
        if (categorySel) {
            categorySel.value = 'Memo';
        }
        const txt = document.getElementById(`remarkText_${bookingId}`);
        if (txt) txt.focus();
    }, 200);
}

// Shortcut to open remarks modal focused for Complaint/Request entry
function openComplaintRequestModal(bookingId) {
    createRemarksModal(bookingId);
    // After the modal is inserted into DOM, preset category to 'complaint' and focus textarea
    setTimeout(() => {
        const categorySel = document.getElementById(`remarkCategory_${bookingId}`);
        if (categorySel) {
            // Prefer 'complaint' if available, else fallback to 'request' if present
            const hasComplaint = Array.from(categorySel.options).some(o => o.value.toLowerCase() === 'complaint');
            const target = hasComplaint ? 'complaint' : (Array.from(categorySel.options).some(o => o.value.toLowerCase() === 'request') ? 'request' : '');
            if (target) categorySel.value = target;
        }
        const txt = document.getElementById(`remarkText_${bookingId}`);
        if (txt) txt.focus();
    }, 200);
}

// Function to create remarks modal
function createRemarksModal(bookingId) {
    // Remove existing remarks modal if any (dispose first so backdrop is not orphaned)
    const existingModal = document.getElementById(`remarksModal_${bookingId}`);
    if (existingModal) {
        if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
            const existingInstance = bootstrap.Modal.getInstance(existingModal);
            if (existingInstance) {
                existingInstance.dispose();
            }
        }
        existingModal.remove();
        hardClearOrphanedModalBackdrops();
    }

    // Create modal HTML
    const modalHTML = `
    <div class="modal fade" id="remarksModal_${bookingId}" tabindex="-1" aria-labelledby="remarksModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
        <div class="modal-dialog modal-dialog-centered" style="max-width: 700px;">
            <div class="modal-content" style="background-color: #ffffff; border: 4px solid transparent; border-image: linear-gradient(135deg, #ffffff 0%, #ffffff 100%); border-image-slice: 1;">
                
                <!-- Modal Header -->
                <div class="modal-header py-2" style="background: linear-gradient(135deg, #ffffff 0%, #ffffff 100%); border-bottom: 1px solid #eeeeee;">
                    <h6 class="modal-title mb-0" style="color: #495057;">
                        <i class="fas fa-sticky-note me-2"></i><strong>Remarks</strong>
                    </h6>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                
                <!-- Modal Body -->
                <div class="modal-body p-3" style="background-color: #ffffff; color: #495057;">
                    <!-- Add New Remark Form -->
                    <div class="card shadow-sm mb-4" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                        <div class="card-header py-2" style="background-color: #f8f9fa; border-bottom: 1px solid #dee2e6;">
                            <h6 class="mb-0 text-primary">
                                <i class="fas fa-plus-circle me-1"></i>Add New Remark
                            </h6>
                        </div>
                        <div class="card-body p-3">
                            <form id="addRemarkForm_${bookingId}">
                                <div class="row">
                                    <div class="col-md-12 mb-3">
                                        <label for="remarkCategory_${bookingId}" class="form-label">Category</label>
                                        <select class="form-select" id="remarkCategory_${bookingId}" required>
                                            <option value="">Select Category</option>
                                            <option value="Booking">Booking</option>
                                            <option value="Billing">Billing</option>
                                            <option value="Payment">Payment</option>
                                            <option value="Long Term">Long Term</option>
                                            <option value="Memo">Memo</option>
                                            <option value="Discount">Discount</option>
                                            <option value="Service">Service</option>
                                            
                                
                                        </select>
                                    </div>
                                </div>
                                <div class="mb-3">
                                    <label for="remarkText_${bookingId}" class="form-label">Remark/Note</label>
                                    <textarea class="form-control" id="remarkText_${bookingId}" rows="3" placeholder="Enter your remark or note here..." required></textarea>
                                </div>
                                <div class="d-flex justify-content-end">
                                    <button type="button" class="btn btn-secondary me-2" onclick="clearRemarkForm('${bookingId}')">
                                        <i class="fas fa-eraser me-1"></i>Clear
                                    </button>
                                    <button type="submit" class="btn btn-primary">
                                        <i class="fas fa-save me-1"></i>Add Remark
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                    
                    <!-- Remarks Table -->
                    <div class="card shadow-sm" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                        <div class="card-header py-2" style="background-color: #f8f9fa; border-bottom: 1px solid #dee2e6;">
                            <h6 class="mb-0 text-success">
                                <i class="fas fa-list me-1"></i>Existing Remarks
                            </h6>
                        </div>
                        <div class="card-body p-0">
                            <div class="table-responsive">
                                <table class="table table-hover mb-0" id="remarksTable_${bookingId}" data-remarks="1">
                                    <thead style="background-color: #6c757d; color: white;">
                                        <tr>
                                            <th style="width: 45%; color: white;">Remark</th>
                                            <th style="width: 15%; color: white;">Category</th>
                                            <th style="width: 15%; color: white;">User</th>
                                            <th style="width: 15%; color: white;">Date</th>
                                            <th style="width: 10%; color: white;">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody id="remarksTableBody_${bookingId}">
                                        <!-- Remarks will be populated here -->
                                    </tbody>
                                </table>
                            </div>
                            <div id="noRemarksMessage_${bookingId}" class="text-center py-4 text-muted" style="display: none;">
                                <i class="fas fa-sticky-note fa-2x mb-2"></i>
                                <p class="mb-0">No remarks added yet.</p>
                            </div>
                        </div>
                    </div>
                </div>
                
                <!-- Modal Footer -->
                <div class="modal-footer py-2" style="background: linear-gradient(135deg, #ffffff 0%, #ffffff 100%); border-top: 1px solid #495057;">
                    <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
                </div>
            </div>
        </div>
    </div>
    `;

    // Add modal to body
    document.body.insertAdjacentHTML('beforeend', modalHTML);

    // Show the modal
    const remarksModalEl = document.getElementById(`remarksModal_${bookingId}`);
    const nested = isNestedUnderRoomOrEditModal();

    // Booking / list pages: do NOT use nested stack CSS (it leaves a high-z backdrop that
    // covers Voucher Details). Room menu: keep nested stacking above the room modal,
    // but do NOT add a second backdrop (double fade = pitch black).
    if (nested) {
        remarksModalEl.removeAttribute('data-bs-backdrop');
        remarksModalEl.removeAttribute('data-bs-keyboard');
        const modal = bootstrap.Modal.getOrCreateInstance(remarksModalEl, {
            backdrop: false,
            keyboard: true
        });
        attachNestedModalCleanup(remarksModalEl, 1070);
        modal.show();
    } else {
        remarksModalEl.removeAttribute('data-bs-backdrop');
        remarksModalEl.removeAttribute('data-bs-keyboard');
        remarksModalEl.style.zIndex = '1055';
        hardClearOrphanedModalBackdrops();
        const modal = bootstrap.Modal.getOrCreateInstance(remarksModalEl, {
            backdrop: true,
            keyboard: true
        });
        remarksModalEl.addEventListener('hidden.bs.modal', function onRemarksHidden() {
            remarksModalEl.removeEventListener('hidden.bs.modal', onRemarksHidden);
            const instance = bootstrap.Modal.getInstance(remarksModalEl);
            if (instance) instance.dispose();
            remarksModalEl.remove();
            hardClearOrphanedModalBackdrops();
            if (typeof window.cleanupBookingModalOverlay === 'function') {
                window.cleanupBookingModalOverlay();
            }
        });
        modal.show();
    }

    // Load existing remarks
    loadRemarks(bookingId);

    // Set up form submission
    document.getElementById(`addRemarkForm_${bookingId}`).addEventListener('submit', function(e) {
        e.preventDefault();
        addRemark(bookingId);
    });
}

// Function to add a new remark
async function addRemark(bookingId) {
    const category = document.getElementById(`remarkCategory_${bookingId}`).value;
    const remarkText = document.getElementById(`remarkText_${bookingId}`).value;

    if (!category || !remarkText) {
        toastError('Error', 'Please fill in all fields');
        return;
    }

    try {
        // Show loading state
        const submitBtn = document.querySelector(`#addRemarkForm_${bookingId} button[type="submit"]`);
        const originalText = submitBtn.innerHTML;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-1"></i>Adding...';
        submitBtn.disabled = true;

        // Send to backend
        const response = await fetch('/booking/remarks', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                bookingId: bookingId,
                category: category,
                remarkText: remarkText
            })
        });

        const result = await response.json();

        if (result.success) {
            // Clear form
            clearRemarkForm(bookingId);
            
            // Reload remarks
            await loadRemarks(bookingId);
            
            // Update button color to reflect new remarks
            await updateRemarksButtonColor(bookingId);
            
            // Update S and M indicator colors on booking card
            if (typeof updateMemoIndicator === 'function') {
                await updateMemoIndicator(bookingId);
            }
            
            toastSuccess('Success', 'Remark added successfully!');
        } else {
            toastError('Error', result.message || 'Failed to add remark');
        }

    } catch (error) {
        console.error('Error adding remark:', error);
        toastError('Error', 'Failed to add remark. Please try again.');
    } finally {
        // Restore button state
        const submitBtn = document.querySelector(`#addRemarkForm_${bookingId} button[type="submit"]`);
        submitBtn.innerHTML = '<i class="fas fa-save me-1"></i>Add Remark';
        submitBtn.disabled = false;
    }
}

// Function to clear remark form
function clearRemarkForm(bookingId) {
    document.getElementById(`remarkCategory_${bookingId}`).value = '';
    document.getElementById(`remarkText_${bookingId}`).value = '';
}

// Function to load existing remarks
async function loadRemarks(bookingId) {
    try {
        const response = await fetch(`/booking/remarks/booking/${bookingId}`);
        const result = await response.json();

        if (result.success) {
            remarksData[bookingId] = result.remarks;
            updateRemarksTable(bookingId);
        } else {
            console.error('Failed to load remarks:', result.message);
            remarksData[bookingId] = [];
            updateRemarksTable(bookingId);
        }
    } catch (error) {
        console.error('Error loading remarks:', error);
        remarksData[bookingId] = [];
        updateRemarksTable(bookingId);
    }
}

// Function to update remarks table
function updateRemarksTable(bookingId) {
    const tbody = document.getElementById(`remarksTableBody_${bookingId}`);
    const noRemarksMessage = document.getElementById(`noRemarksMessage_${bookingId}`);
    
    if (!tbody) return;

    // Clear existing content
    tbody.innerHTML = '';

    const remarks = remarksData[bookingId] || [];

    if (remarks.length === 0) {
        noRemarksMessage.style.display = 'block';
        return;
    }

    noRemarksMessage.style.display = 'none';

    // Add each remark to table
    remarks.forEach(remark => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td class="rm-td">
                <div style="max-width: 300px; word-wrap: break-word;">
                    ${remark.REMARK_TEXT}
                </div>
            </td>
            <td class="rm-td">
                ${remark.CATEGORY}
            </td>
            <td class="rm-td">${remark.EDITDED_BY_NAME || remark.EDITDED_BY || remark.ENCODED_BY_NAME || remark.ENCODED_BY}</td>
            <td class="rm-td">
                <small class="rm-small">
                    ${new Date(remark.EDITDED_DT || remark.ENCODED_DT).toLocaleDateString()}<br>
                    ${new Date(remark.EDITDED_DT || remark.ENCODED_DT).toLocaleTimeString()}
                </small>
            </td>
            <td class="rm-td">
                <i class="fas fa-edit text-primary me-2" onclick="editRemark('${bookingId}', ${remark.IDNo})" title="Edit Remark" style="cursor: pointer; font-size: 16px;"></i>
                <i class="fas fa-trash text-danger" onclick="deleteRemark('${bookingId}', ${remark.IDNo})" title="Delete Remark" style="cursor: pointer; font-size: 16px;"></i>
            </td>
        `;
        tbody.appendChild(row);
    });
}

// Function to delete a remark
async function deleteRemark(bookingId, remarkId) {
    if (!confirm('Are you sure you want to delete this remark?')) {
        return;
    }

    try {
        const response = await fetch(`/booking/remarks/${remarkId}`, {
            method: 'DELETE'
        });

        const result = await response.json();

        if (result.success) {
            // Remove from local data
            if (remarksData[bookingId]) {
                remarksData[bookingId] = remarksData[bookingId].filter(remark => remark.IDNo !== remarkId);
            }
            
            // Update table
            updateRemarksTable(bookingId);

            await updateRemarksButtonColor(bookingId);
            
            // Update S and M indicator colors on booking card
            if (typeof updateMemoIndicator === 'function') {
                await updateMemoIndicator(bookingId);
            }
            
            toastSuccess('Success', 'Remark deleted successfully!');
        } else {
            toastError('Error', result.message || 'Failed to delete remark');
        }

    } catch (error) {
        console.error('Error deleting remark:', error);
        toastError('Error', 'Failed to delete remark. Please try again.');
    }
}

// Function to edit a remark
function editRemark(bookingId, remarkId) {
    // Find the remark in the data
    const remark = remarksData[bookingId]?.find(r => r.IDNo === remarkId);
    if (!remark) {
        toastError('Error', 'Remark not found');
        return;
    }

    // Create edit modal
    const editModalHTML = `
    <div class="modal fade" id="editRemarkModal_${remarkId}" tabindex="-1" aria-labelledby="editRemarkModalLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
        <div class="modal-dialog modal-dialog-centered" style="max-width: 500px;">
            <div class="modal-content">
                <div class="modal-header">
                    <h5 class="modal-title" id="editRemarkModalLabel">
                        <i class="fas fa-edit me-2"></i>Edit Remark
                    </h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body">
                    <form id="editRemarkForm_${remarkId}">
                        <div class="mb-3">
                            <label for="editRemarkText_${remarkId}" class="form-label">Remark/Note</label>
                            <textarea class="form-control" id="editRemarkText_${remarkId}" rows="4" required>${remark.REMARK_TEXT}</textarea>
                        </div>
                    </form>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
                    <button type="button" class="btn btn-primary" onclick="updateRemark('${bookingId}', ${remarkId})">Update Remark</button>
                </div>
            </div>
        </div>
    </div>
    `;

    // Remove existing edit modal if any
    const existingModal = document.getElementById(`editRemarkModal_${remarkId}`);
    if (existingModal) {
        existingModal.remove();
    }

    // Add modal to body
    document.body.insertAdjacentHTML('beforeend', editModalHTML);

    // Show the modal
    const editRemarkModalEl = document.getElementById(`editRemarkModal_${remarkId}`);
    const modal = bootstrap.Modal.getOrCreateInstance(editRemarkModalEl);
    attachNestedModalCleanup(editRemarkModalEl, 1080);
    modal.show();
}

// Function to update a remark
async function updateRemark(bookingId, remarkId) {
    const remarkText = document.getElementById(`editRemarkText_${remarkId}`).value;

    if (!remarkText.trim()) {
        toastError('Error', 'Please enter a remark');
        return;
    }

    try {
        // Show loading state
        const updateBtn = document.querySelector(`#editRemarkModal_${remarkId} .btn-primary`);
        const originalText = updateBtn.innerHTML;
        updateBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-1"></i>Updating...';
        updateBtn.disabled = true;

        // Send to backend
        const response = await fetch(`/booking/remarks/${remarkId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                remarkText: remarkText
            })
        });

        const result = await response.json();

        if (result.success) {
            // Close edit modal
            const editModal = bootstrap.Modal.getInstance(document.getElementById(`editRemarkModal_${remarkId}`));
            editModal.hide();
            
            // Reload remarks
            await loadRemarks(bookingId);
            await updateRemarksButtonColor(bookingId);
            
            // Update S and M indicator colors on booking card
            if (typeof updateMemoIndicator === 'function') {
                await updateMemoIndicator(bookingId);
            }
            
            toastSuccess('Success', 'Remark updated successfully!');
        } else {
            toastError('Error', result.message || 'Failed to update remark');
        }

    } catch (error) {
        console.error('Error updating remark:', error);
        toastError('Error', 'Failed to update remark. Please try again.');
    } finally {
        // Restore button state
        const updateBtn = document.querySelector(`#editRemarkModal_${remarkId} .btn-primary`);
        updateBtn.innerHTML = 'Update Remark';
        updateBtn.disabled = false;
    }
}

// Make functions globally accessible
window.openRemarksModal = openRemarksModal;
window.openRemarksModalWithMemo = openRemarksModalWithMemo;
window.openComplaintRequestModal = openComplaintRequestModal;
window.openComplaintModal = openComplaintModal;
window.openRequestModal = openRequestModal;
window.loadAllBookingCardComplaintCounts = loadAllBookingCardComplaintCounts;
window.addRemark = addRemark;
window.clearRemarkForm = clearRemarkForm;
window.deleteRemark = deleteRemark;
window.editRemark = editRemark;
window.updateRemark = updateRemark;


// ==================== COMPLAINT / REQUEST MODAL ====================
// This UI is dedicated to Complaints and Requests only, built on top of the
// existing remarks endpoints. Status is encoded in the remark text prefix:
// "[OPEN] " for received (red) and "[DONE] " for completed (green).

function openComplaintRequestModal(bookingId) {
    createComplaintRequestModal(bookingId);
}

// Open Complaint/Request modal with Complaint type preset
function openComplaintModal(bookingId) {
    createComplaintRequestModal(bookingId);
    // After modal is created, preset type to 'complaint'
    setTimeout(() => {
        const typeSelect = document.getElementById(`crType_${bookingId}`);
        if (typeSelect) {
            typeSelect.value = 'complaint';
        }
    }, 100);
}

// Open Complaint/Request modal with Request type preset
function openRequestModal(bookingId) {
    createComplaintRequestModal(bookingId);
    // After modal is created, preset type to 'request'
    setTimeout(() => {
        const typeSelect = document.getElementById(`crType_${bookingId}`);
        if (typeSelect) {
            typeSelect.value = 'request';
        }
    }, 100);
}

function createComplaintRequestModal(bookingId) {
    const existing = document.getElementById(`complaintRequestModal_${bookingId}`);
    if (existing) {
        if (typeof bootstrap !== 'undefined' && bootstrap.Modal) {
            const existingInstance = bootstrap.Modal.getInstance(existing);
            if (existingInstance) existingInstance.dispose();
        }
        existing.remove();
        hardClearOrphanedModalBackdrops();
    }

    const html = `
    <div class="modal fade" id="complaintRequestModal_${bookingId}" tabindex="-1" aria-labelledby="complaintRequestLabel" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
        <div class="modal-dialog modal-dialog-centered" style="max-width: 700px;">
            <div class="modal-content" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                <div class="modal-header py-2" style="background:#ffffff; border-bottom:1px solid #eeeeee;">
                    <h6 class="modal-title mb-0" id="complaintRequestLabel" style="color:#495057;">
                        <i class="fas fa-clipboard-list me-2"></i><strong>Complaints / Requests</strong>
                    </h6>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body p-3" style="background-color:#ffffff; color:#495057;">
                    <div class="card shadow-sm mb-3" style="background:#ffffff; border:1px solid #dee2e6;">
                        <div class="card-header py-2" style="background:#f8f9fa; border-bottom:1px solid #dee2e6;">
                            <h6 class="mb-0 text-primary"><i class="fas fa-plus-circle me-1"></i>Create Complaint/Request</h6>
                        </div>
                        <div class="card-body p-3">
                            <form id="crForm_${bookingId}">
                                <div class="row g-2">
                                    <div class="col-md-12">
                                        <label class="form-label">Type</label>
                                        <select class="form-select" id="crType_${bookingId}" required>
                                            <option value="" selected disabled>Select</option>
                                            <option value="complaint">Complaint</option>
                                            <option value="request">Request</option>
                                        </select>
                                    </div>
                                    <!-- Status removed; new entries default to OPEN (not complete) -->
                                    <div class="col-md-12">
                                        <label class="form-label">Details</label>
                                        <textarea class="form-control" id="crDetails_${bookingId}" rows="3" placeholder="Enter customer complaint/request details" required></textarea>
                                    </div>
                                </div>
                                <div class="d-flex justify-content-end mt-2">
                                    <button type="button" class="btn btn-secondary me-2" onclick="document.getElementById('crForm_${bookingId}').reset()"><i class="fas fa-eraser me-1"></i>Clear</button>
                                    <button type="submit" class="btn btn-primary"><i class="fas fa-save me-1"></i>Save</button>
                                </div>
                            </form>
                        </div>
                    </div>

                    <div class="card shadow-sm" style="background-color: #ffffff; border: 1px solid #dee2e6;">
                        <div class="card-header py-2" style="background-color: #f8f9fa; border-bottom: 1px solid #dee2e6;">
                            <h6 class="mb-0 text-success">
                                <i class="fas fa-list me-1"></i>Entries
                            </h6>
                        </div>
                        <div class="card-body p-0">
                            <div class="table-responsive">
                                <table class="table table-hover mb-0" id="crTable_${bookingId}" style="background-color: white;">
                                    <thead style="background-color: #6c757d; color: white;">
                                        <tr>
                                            <th style="color: white;">Details</th>
                                            <th style="color: white;">Type</th>
                                            <th style="color: white;">Status</th>
                                            <th style="color: white;">User</th>
                                            <th style="color: white;">Date/Time</th>
                                            <th style="color: white;">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody id="crTableBody_${bookingId}" style="background-color: white; color: black;"></tbody>
                                </table>
                            </div>
                            <div id="crEmpty_${bookingId}" class="text-center py-4 text-muted" style="display: none;">
                                <i class="fas fa-clipboard-list fa-2x mb-2"></i>
                                <p class="mb-0">No complaints/requests yet.</p>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="modal-footer py-2" style="background:#ffffff; border-top:1px solid #eeeeee;">
                    <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
                </div>
            </div>
        </div>
    </div>`;

    document.body.insertAdjacentHTML('beforeend', html);
    const complaintModalEl = document.getElementById(`complaintRequestModal_${bookingId}`);
    const nested = isNestedUnderRoomOrEditModal();

    complaintModalEl.removeAttribute('data-bs-backdrop');
    complaintModalEl.removeAttribute('data-bs-keyboard');

    if (nested) {
        // Parent room modal already dims the page — skip second backdrop
        const modal = bootstrap.Modal.getOrCreateInstance(complaintModalEl, {
            backdrop: false,
            keyboard: true
        });
        attachNestedModalCleanup(complaintModalEl, 1070);
        modal.show();
    } else {
        complaintModalEl.style.zIndex = '1055';
        hardClearOrphanedModalBackdrops();
        const modal = bootstrap.Modal.getOrCreateInstance(complaintModalEl, {
            backdrop: true,
            keyboard: true
        });
        complaintModalEl.addEventListener('hidden.bs.modal', function onCrHidden() {
            complaintModalEl.removeEventListener('hidden.bs.modal', onCrHidden);
            const instance = bootstrap.Modal.getInstance(complaintModalEl);
            if (instance) instance.dispose();
            complaintModalEl.remove();
            hardClearOrphanedModalBackdrops();
        });
        modal.show();
    }

    document.getElementById(`crForm_${bookingId}`).addEventListener('submit', function(e){
        e.preventDefault();
        addComplaintRequest(bookingId);
    });

    loadComplaintRequests(bookingId);
}

async function loadComplaintRequests(bookingId) {
    try {
        const res = await fetch(`/booking/complaint-request/${bookingId}`);
        const data = await res.json();
        const rows = Array.isArray(data?.data) ? data.data : [];
        // Update badge count for open items (STATUS = 0)
        try {
            const openCount = rows.filter(r => Number(r.STATUS) === 0).length;
            const badgeEl = document.getElementById(`crCount_${bookingId}`);
            if (badgeEl) {
                if (openCount > 0) {
                    badgeEl.textContent = String(openCount);
                    badgeEl.style.display = 'flex';
                } else {
                    badgeEl.style.display = 'none';
                }
            }
            
            // Update C and R badge counts on booking cards
            const complaintCount = rows.filter(r => Number(r.STATUS) === 0 && String(r.TYPE).toLowerCase() === 'complaint').length;
            const requestCount = rows.filter(r => Number(r.STATUS) === 0 && String(r.TYPE).toLowerCase() === 'request').length;
            
            const complaintBadgeEl = document.getElementById(`crComplaintCount_${bookingId}`);
            if (complaintBadgeEl) {
                if (complaintCount > 0) {
                    complaintBadgeEl.textContent = String(complaintCount);
                    complaintBadgeEl.style.display = 'flex';
            const indicator = complaintBadgeEl.closest('.remarks-indicator');
            if (indicator) indicator.classList.add('has-count');
                } else {
                    complaintBadgeEl.style.display = 'none';
            const indicator = complaintBadgeEl.closest('.remarks-indicator');
            if (indicator) indicator.classList.remove('has-count');
                }
            }
            
            const requestBadgeEl = document.getElementById(`crRequestCount_${bookingId}`);
            if (requestBadgeEl) {
                if (requestCount > 0) {
                    requestBadgeEl.textContent = String(requestCount);
                    requestBadgeEl.style.display = 'flex';
            const indicator = requestBadgeEl.closest('.remarks-indicator');
            if (indicator) indicator.classList.add('has-count');
                } else {
                    requestBadgeEl.style.display = 'none';
            const indicator = requestBadgeEl.closest('.remarks-indicator');
            if (indicator) indicator.classList.remove('has-count');
                }
            }
        } catch(_){}
        renderComplaintRequests(bookingId, rows);
    } catch (e) {
        console.error('Failed to load complaints/requests:', e);
        renderComplaintRequests(bookingId, []);
    }
}

// Load complaint/request counts for ALL booking cards across ALL tabs
// This function processes cards in all tabs (checked-in, occupied, checkout, etc.)
// to ensure colors are ready when user switches between tabs
async function loadAllBookingCardComplaintCounts() {
    try {
        // Get ALL booking cards on the page (from all tabs, not just active tab)
        // This ensures colors are initialized for all tabs, not just the currently visible one
        const bookingCards = document.querySelectorAll('.card[data-booking-id]');
        const bookingIds = Array.from(bookingCards).map(card => card.getAttribute('data-booking-id')).filter(Boolean);
        
        if (bookingIds.length === 0) {
            return;
        }
        
        // Load counts for each booking
        const crPromises = bookingIds.map(bookingId => loadComplaintRequests(bookingId));
        await Promise.all(crPromises);

        // After CR, update Memo indicator coloring based on remarks category
        // This updates S (Special) and M (Memo) indicator colors
        const memoPromises = bookingIds.map(bookingId => updateMemoIndicator(bookingId));
        await Promise.all(memoPromises);
    } catch (e) {
        console.error('Failed to load booking card complaint counts:', e);
    }
}

// Check remarks and colorize Memo indicator if there is at least one 'Memo' category
async function updateMemoIndicator(bookingId) {
    try {
        const res = await fetch(`/booking/remarks/booking/${bookingId}`);
        const json = await res.json();
        const remarks = (json && json.success && Array.isArray(json.remarks)) ? json.remarks : [];
        const hasMemo = remarks.some(r => String(r.CATEGORY).toLowerCase() === 'memo');
        const hasNonMemoRemark = remarks.some(r => String(r.CATEGORY).toLowerCase() !== 'memo');

        const card = document.querySelector(`.card[data-booking-id="${bookingId}"]`);
        if (!card) return;
        const memoEl = card.querySelector('.remarks-indicator.remarks-memo');
        if (memoEl) {
            if (hasMemo) memoEl.classList.add('has-count'); else memoEl.classList.remove('has-count');
        }

        // S: colorize if there is any non-Memo remark
        const specialEl = card.querySelector('.remarks-indicator.remarks-special');
        if (specialEl) {
            if (hasNonMemoRemark) specialEl.classList.add('has-count'); else specialEl.classList.remove('has-count');
        }
    } catch (_) { /* no-op */ }
}

function parseCRStatusAndText(text) {
    const t = text || '';
    if (t.startsWith('[OPEN] ')) return { status: 'OPEN', details: t.substring(7) };
    if (t.startsWith('[DONE] ')) return { status: 'DONE', details: t.substring(7) };
    return { status: 'OPEN', details: t };
}

function buildCRText(status, details) {
    const prefix = status === 'DONE' ? '[DONE] ' : '[OPEN] ';
    return prefix + (details || '').trim();
}

function renderComplaintRequests(bookingId, rows) {
    const tbody = document.getElementById(`crTableBody_${bookingId}`);
    const empty = document.getElementById(`crEmpty_${bookingId}`);
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!rows.length) {
        empty.style.display = 'block';
        return;
    }
    empty.style.display = 'none';

    // Local helper to format to MM/DD/YY HH:MM (24h)
    const formatMMDDYY_HHMM = (dateObj) => {
        if (!(dateObj instanceof Date) || isNaN(dateObj)) return '';
        const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
        const dd = String(dateObj.getDate()).padStart(2, '0');
        const yy = String(dateObj.getFullYear()).slice(-2);
        const hh = String(dateObj.getHours()).padStart(2, '0');
        const mi = String(dateObj.getMinutes()).padStart(2, '0');
        return `${mm}/${dd}/${yy} ${hh}:${mi}`;
    };

    rows.forEach(r => {
        const status = Number(r.STATUS) || 0; // 0 not complete, 1 complete
        const badge = status === 1
            ? '<span class="badge" style="background-color:#198754 !important; color:#ffffff !important; font-weight:600; padding:4px 4px; border-radius:12px; text-transform:none !important;">Completed</span>'
            : '<span class="badge" style="background-color:#dc3545 !important; color:#ffffff !important; font-weight:600; padding:4px 4px; border-radius:12px; text-transform:none !important;">Not Complete</span>';
        const when = formatMMDDYY_HHMM(new Date(r.EDITDED_DT || r.ENCODED_DT));
        const type = (String(r.TYPE).toLowerCase() === 'complaint') ? 'Complaint' : 'Request';
        const toggleTo = status === 1 ? 0 : 1;
        const toggleLabel = status === 1 ? 'Mark Not Complete' : 'Mark Completed';

        const tr = document.createElement('tr');
        tr.style.backgroundColor = 'white';
        tr.style.color = 'black';
        const markAction = status === 1
            ? `<i class=\"fas fa-undo-alt text-warning\" title=\"Mark Not Complete\" style=\"cursor:pointer;\" onclick=\"toggleComplaintRequestStatus(${r.IDNo}, 0, '${bookingId}')\"></i>`
            : `<i class=\"fas fa-check-circle text-success\" title=\"Mark Completed\" style=\"cursor:pointer;\" onclick=\"toggleComplaintRequestStatus(${r.IDNo}, 1, '${bookingId}')\"></i>`;
        tr.innerHTML = `
            <td style="background-color: white; color: #6c757d; max-width:380px; word-wrap:break-word;">${r.DETAILS}</td>
            <td class="rm-td">${type}</td>
            <td style="background-color: white;">${badge}</td>
            <td class="rm-td">${(r.EDITDED_BY_NAME || r.EDITDED_BY) ? (r.EDITDED_BY_NAME || r.EDITDED_BY) : (r.ENCODED_BY_NAME || r.ENCODED_BY || '')}</td>
            <td class="rm-td">${when}</td>
            <td style="background-color: white;">
                <i class=\"fas fa-edit text-primary me-2\" title=\"Edit\" style=\"cursor:pointer;\" onclick=\"editComplaintRequest(${r.IDNo}, '${bookingId}', '${String(r.TYPE).toLowerCase()}', \`${(r.DETAILS || '').replace(/`/g, '\\`').replace(/\\/g, '\\\\')}\`)\"></i>
                ${markAction}
                &nbsp;&nbsp;
                <i class=\"fas fa-trash text-danger\" title=\"Delete\" style=\"cursor:pointer;\" onclick=\"deleteComplaintRequest(${r.IDNo}, '${bookingId}')\"></i>
            </td>`;
        tbody.appendChild(tr);
    });
}

async function addComplaintRequest(bookingId) {
    const type = document.getElementById(`crType_${bookingId}`).value;
    const details = (document.getElementById(`crDetails_${bookingId}`).value || '').trim();
    if (!type || !details) { toastError('Error', 'Please fill all fields'); return; }
    try {
        const resp = await fetch('/booking/complaint-request', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bookingId: bookingId, type: type, details: details })
        });
        const result = await resp.json();
        if (!result.success) throw new Error(result.message || 'Failed');
        document.getElementById(`crForm_${bookingId}`).reset();
        await loadComplaintRequests(bookingId);
        toastSuccess('Saved', 'Entry added');
        // also refresh remarks button color if present
        if (typeof updateRemarksButtonColor === 'function') { try { await updateRemarksButtonColor(bookingId); } catch(_){} }
        // Update S and M indicator colors on booking card
        if (typeof updateMemoIndicator === 'function') { try { await updateMemoIndicator(bookingId); } catch(_){} }
    } catch (e) {
        console.error('Add complaint/request failed:', e);
        toastError('Error', 'Could not save');
    }
}

async function toggleComplaintRequestStatus(remarkId, toStatus, bookingId) {
    try {
        // Confirm action
        if (typeof Swal !== 'undefined') {
            const verb = Number(toStatus) === 1 ? 'mark as completed' : 'mark as not complete';
            const res = await Swal.fire({
                title: 'Are you sure?',
                text: `Do you want to ${verb}?`,
                icon: 'question',
                showCancelButton: true,
                confirmButtonText: 'Yes',
                cancelButtonText: 'Cancel'
            });
            if (!res.isConfirmed) return;
        } else if (!confirm('Continue with this change?')) {
            return;
        }

        const upd = await fetch(`/booking/complaint-request/${remarkId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: Number(toStatus) })
        });
        const ok = await upd.json();
        if (!ok.success) throw new Error(ok.message || 'Failed');
        await loadComplaintRequests(bookingId);
        toastSuccess('Updated', 'Status updated');
        // Update S and M indicator colors on booking card
        if (typeof updateMemoIndicator === 'function') { try { await updateMemoIndicator(bookingId); } catch(_){} }
    } catch (e) {
        console.error('Toggle status failed:', e);
        toastError('Error', 'Could not update status');
    }
}

async function deleteComplaintRequest(remarkId, bookingId) {
    try {
        // Confirm deletion
        if (typeof Swal !== 'undefined') {
            const res = await Swal.fire({
                title: 'Delete this entry?',
                text: 'This action cannot be undone.',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#d33',
                confirmButtonText: 'Delete',
                cancelButtonText: 'Cancel'
            });
            if (!res.isConfirmed) return;
        } else if (!confirm('Delete this entry?')) {
            return;
        }

        const resp = await fetch(`/booking/complaint-request/${remarkId}`, { method: 'DELETE' });
        const out = await resp.json();
        if (!out.success) throw new Error(out.message || 'Failed');
        await loadComplaintRequests(bookingId);
        toastSuccess('Deleted', 'Entry deleted');
        // Update S and M indicator colors on booking card
        if (typeof updateMemoIndicator === 'function') { try { await updateMemoIndicator(bookingId); } catch(_){} }
    } catch (e) {
        console.error('Delete complaint/request failed:', e);
        toastError('Error', 'Could not delete');
    }
}

// Edit complaint/request modal and update
function editComplaintRequest(id, bookingId, type, details) {
    const modalId = `editComplaintRequestModal_${id}`;
    const existing = document.getElementById(modalId);
    if (existing) existing.remove();
    const html = `
    <div class="modal fade" id="${modalId}" tabindex="-1" aria-hidden="true" data-bs-backdrop="static" data-bs-keyboard="false">
        <div class="modal-dialog modal-dialog-centered" style="max-width: 500px;">
            <div class="modal-content" style="background-color:#ffffff; color:#000; border:1px solid #dee2e6;">
                <div class="modal-header" style="background-color:#ffffff; border-bottom:1px solid #dee2e6;">
                    <style>
                        /* Force black text inside inputs for this modal */
                        #${modalId} .form-control, #${modalId} .form-select { color:#000 !important; }
                        #${modalId} ::placeholder { color:#000 !important; opacity:0.6; }
                    </style>
                    <h5 class="modal-title" style="color:#000;"><i class="fas fa-edit me-2"></i>Edit Complaint/Request</h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <div class="modal-body" style="background-color:#ffffff;">
                    <div class="mb-3">
                        <label class="form-label" style="color:#000;">Type</label>
                        <select class="form-select" id="crEditType_${id}" style="background-color:#ffffff; color:#000; border:1px solid #ced4da;">
                            <option value="complaint">Complaint</option>
                            <option value="request">Request</option>
                        </select>
                    </div>
                    <div class="mb-3">
                        <label class="form-label" style="color:#000;">Details</label>
                        <textarea class="form-control" id="crEditDetails_${id}" rows="4" style="background-color:#ffffff; color:#000; border:1px solid #ced4da;"></textarea>
                    </div>
                </div>
                <div class="modal-footer" style="background-color:#ffffff; border-top:1px solid #dee2e6;">
                    <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
                    <button type="button" class="btn btn-primary" onclick="updateComplaintRequest(${id}, '${bookingId}')">Update</button>
                </div>
            </div>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', html);
    const editCrModalEl = document.getElementById(modalId);
    const modal = new bootstrap.Modal(editCrModalEl);
    const t = String(type || 'complaint').toLowerCase();
    document.getElementById(`crEditType_${id}`).value = (t === 'request' ? 'request' : 'complaint');
    document.getElementById(`crEditDetails_${id}`).value = details || '';
    raiseStackedModal(editCrModalEl, 1070);
    modal.show();
}

async function updateComplaintRequest(id, bookingId) {
    const type = document.getElementById(`crEditType_${id}`).value;
    const details = document.getElementById(`crEditDetails_${id}`).value.trim();
    if (!type || !details) { toastError('Error', 'Please fill all fields'); return; }
    try {
        const resp = await fetch(`/booking/complaint-request/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type, details })
        });
        const out = await resp.json();
        if (!out.success) throw new Error(out.message || 'Failed');
        const modalEl = document.getElementById(`editComplaintRequestModal_${id}`);
        if (modalEl) bootstrap.Modal.getInstance(modalEl).hide();
        await loadComplaintRequests(bookingId);
        toastSuccess('Updated', 'Complaint/Request updated');
        // Update S and M indicator colors on booking card
        if (typeof updateMemoIndicator === 'function') { try { await updateMemoIndicator(bookingId); } catch(_){} }
    } catch (e) {
        console.error('Error updating complaint/request:', e);
        toastError('Error', 'Could not update');
    }
}

window.editComplaintRequest = editComplaintRequest;
window.updateComplaintRequest = updateComplaintRequest;


// Function to load services



// Print menu of the Booking details action bar: Voucher / Quotation (the billing receipt is the Receipt button of the Guest Bill card)
(function initBdPrintMenu() {
    if (window.toggleBdPrintMenu) return;
    function closeMenu() {
        const m = document.getElementById('bd-print-menu');
        if (m) m.remove();
    }
    window.closeBdPrintMenu = closeMenu;
    window.toggleBdPrintMenu = function (bookingId, ev) {
        if (ev) { ev.stopPropagation(); ev.preventDefault(); }
        const existing = document.getElementById('bd-print-menu');
        if (existing) { existing.remove(); return; }
        const btn = ev && ev.currentTarget;
        if (!btn) return;
        const r = btn.getBoundingClientRect();
        const menu = document.createElement('div');
        menu.id = 'bd-print-menu';
        menu.style.cssText = 'position:fixed;z-index:200000;min-width:190px;background:#fff;border:1px solid #ced4da;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:4px;font-size:13px;';
        const items = [
            ['fa-file-pdf', 'Voucher', () => window.printVoucher(bookingId)],
            ['fa-file-invoice', 'Quotation', () => window.open('/booking/quotation?bookingId=' + encodeURIComponent(bookingId), '_blank')]
        ];
        items.forEach(([icon, label, fn]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%;padding:8px 12px;border:0;background:transparent;color:#343a40;text-align:left;border-radius:6px;cursor:pointer;';
            b.innerHTML = '<i class="fas ' + icon + '" style="width:14px;color:#6c757d"></i><span>' + label + '</span>';
            b.onmouseenter = () => { b.style.background = '#f1f3f5'; };
            b.onmouseleave = () => { b.style.background = 'transparent'; };
            b.onclick = (e) => { e.stopPropagation(); closeMenu(); fn(); };
            menu.appendChild(b);
        });
        document.body.appendChild(menu);
        const w = menu.offsetWidth;
        menu.style.top = (r.bottom + 4) + 'px';
        menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
        setTimeout(() => {
            document.addEventListener('click', closeMenu, { once: true });
        }, 0);
    };
})();

// Check in from the booking details window.
window.bdCheckIn = async function (bookingId, roomNumber, event, group) {
    const btn = document.getElementById(`bd-checkin-${bookingId}`);
    const fail = (title, html) => {
        if (window.Swal) Swal.fire({ icon: "error", title, html, confirmButtonColor: "#dc3545", confirmButtonText: "OK", allowOutsideClick: false, heightAuto: false });
        else alert(String(html).replace(/<[^>]+>/g, ""));
    };
    if (btn) btn.disabled = true;
    try {
        const res = await fetch("/dashboard/booking/check_room_occupied", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ BookingID: bookingId })
        });
        const r = await res.json();
        if (r && r.success && r.isCleaning) {
            fail("Cannot check in", `Room ${roomNumber} is under cleaning. Mark it clean first (Cleaning Rooms button on the calendar), then check the guest in.`);
            if (btn) btn.disabled = false;
            return;
        }
        if (r && r.success && r.isOccupied) {
            fail("Cannot check in", `Room ${roomNumber} is still occupied.${r.data ? ` Currently checked in: <b>${r.data.CustomerName || "another guest"}</b>.` : ""}`);
            if (btn) btn.disabled = false;
            return;
        }
    } catch (e) {
        fail("Error", "Could not check the room status. Please try again.");
        if (btn) btn.disabled = false;
        return;
    }
    if (group && !group.isMain) {
        // Group room (not the main booking): no deposit here - it is held on the main booking. Just check the room in.
        const ok = await window.bdCheckInPlain(bookingId);
        if (ok) window.bdCheckInDone(bookingId, `Room ${roomNumber} checked in.`);
        else if (btn) btn.disabled = false;
        return;
    }
    if (typeof SecurityDepositCheckIn === "undefined") {
        fail("Error", "The check-in module is not loaded. Please refresh the page.");
        if (btn) btn.disabled = false;
        return;
    }
    SecurityDepositCheckIn.open({
        bookingId,
        roomNumber,
        onSuccess: (response) => {
            const dep = response && response.data && response.data.securityDeposit
                ? ` Security deposit: ₱${parseFloat(response.data.securityDeposit).toLocaleString("en-US", { minimumFractionDigits: 2 })} recorded.` : "";
            try { if (typeof PMSCore !== "undefined") PMSCore.showSuccess("Check-In Successful!", `The guest has been checked in.${dep}`); } catch (e) { /* no-op */ }
            const m = document.getElementById(`dynamicRoomModal_${bookingId}`);
            try { if (m && window.bootstrap) { const inst = bootstrap.Modal.getInstance(m); if (inst) inst.hide(); } } catch (e) { /* no-op */ }
            try { if (typeof scheduleCalendarRefresh === "function") scheduleCalendarRefresh(); else if (typeof refreshCalendarBookings === "function") refreshCalendarBookings(); } catch (e) { /* no-op */ }
            try {
                if (typeof dashboardSocket !== "undefined" && dashboardSocket) {
                    dashboardSocket.emit("dashboard-updated", { action: "calendar-checkin", message: `Booking ${bookingId} checked in`, data: response && response.data });
                }
            } catch (e) { /* no-op */ }
        },
        onCancel: () => { if (btn) btn.disabled = false; }
    });
    // The deposit window is part of the page, the booking details window is added later: put it above every open modal.
    const liftDeposit = () => {
        const dm = document.getElementById("securityDepositModal");
        if (!dm) return;
        if (dm.parentElement !== document.body) document.body.appendChild(dm);
        let maxZ = 1055;
        document.querySelectorAll(".modal.show").forEach((m) => {
            if (m === dm) return;
            const z = parseInt(window.getComputedStyle(m).zIndex, 10);
            if (Number.isFinite(z)) maxZ = Math.max(maxZ, z);
        });
        dm.style.setProperty("z-index", String(maxZ + 20), "important");
        const bds = document.querySelectorAll(".modal-backdrop");
        if (bds.length) { const b = bds[bds.length - 1]; b.style.setProperty("z-index", String(maxZ + 15), "important"); b.style.setProperty("opacity", ".35", "important"); }
    };
    const dmEl = document.getElementById("securityDepositModal");
    if (dmEl) { dmEl.addEventListener("show.bs.modal", () => { if (dmEl.parentElement !== document.body) document.body.appendChild(dmEl); }, { once: true }); dmEl.addEventListener("shown.bs.modal", liftDeposit, { once: true }); }
    setTimeout(liftDeposit, 60);
};
// Shared finish for the check-in buttons: toast, close the details window, refresh the calendar, tell other screens.
window.bdCheckInDone = function (bookingId, message, data) {
    try { if (typeof PMSCore !== "undefined") PMSCore.showSuccess("Check-In Successful!", message); } catch (e) { /* no-op */ }
    const m = document.getElementById(`dynamicRoomModal_${bookingId}`);
    try { if (m && window.bootstrap) { const inst = bootstrap.Modal.getInstance(m); if (inst) inst.hide(); } } catch (e) { /* no-op */ }
    try { if (typeof scheduleCalendarRefresh === "function") scheduleCalendarRefresh(); else if (typeof refreshCalendarBookings === "function") refreshCalendarBookings(); } catch (e) { /* no-op */ }
    try { if (typeof dashboardSocket !== "undefined" && dashboardSocket) dashboardSocket.emit("dashboard-updated", { action: "calendar-checkin", message: `Booking ${bookingId} checked in`, data }); } catch (e) { /* no-op */ }
};

// Check a booking in with no deposit and no early fee (the other rooms of a group: the deposit is on the main booking).
window.bdCheckInPlain = async function (id) {
    try {
        const res = await fetch("/dashboard/booking/check-in-with-deposit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ BookingID: id }) });
        const r = await res.json();
        if (!r || !r.success) {
            if (window.Swal) Swal.fire({ icon: "error", title: "Check-in failed", text: (r && r.message) || "Could not check the room in.", heightAuto: false });
            return false;
        }
        return true;
    } catch (e) {
        if (window.Swal) Swal.fire({ icon: "error", title: "Error", text: "Could not check the room in.", heightAuto: false });
        return false;
    }
};

// Check in the whole group: every room must be ready first; the deposit (and early fee) is asked once, on the main booking.
window.bdCheckInGroup = async function (bookingId, g) {
    const pend = (g.rooms || []).filter((x) => String(x.status || "").toLowerCase() === "pending");
    const bad = [];
    for (const x of pend) {
        try {
            const res = await fetch("/dashboard/booking/check_room_occupied", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ BookingID: x.id }) });
            const r = await res.json();
            if (r && r.success && r.isCleaning) bad.push(`Room ${x.roomNo} is under cleaning`);
            else if (r && r.success && r.isOccupied) bad.push(`Room ${x.roomNo} is still occupied`);
        } catch (e) { bad.push(`Room ${x.roomNo}: could not check its status`); }
    }
    if (bad.length) {
        if (window.Swal) Swal.fire({ icon: "error", title: "Cannot check in the whole group", html: bad.join("<br>") + "<br><br>Fix these rooms first, or check in the ready rooms one by one.", heightAuto: false });
        return;
    }
    const doRest = async (skipId) => {
        let failed = 0;
        for (const x of pend) { if (String(x.id) === String(skipId)) continue; if (!(await window.bdCheckInPlain(x.id))) failed++; }
        return failed;
    };
    const mainPending = pend.find((x) => String(x.id) === String(g.mainBookingId));
    if (!mainPending) {
        const failed = await doRest(null);
        if (!failed) window.bdCheckInDone(bookingId, `${pend.length} room(s) checked in.`);
        return;
    }
    if (typeof SecurityDepositCheckIn === "undefined") {
        if (window.Swal) Swal.fire({ icon: "error", title: "Error", text: "The check-in module is not loaded. Please refresh the page.", heightAuto: false });
        return;
    }
    SecurityDepositCheckIn.open({
        bookingId: g.mainBookingId,
        roomNumber: g.mainRoomNo,
        onSuccess: async (response) => {
            const failed = await doRest(g.mainBookingId);
            if (failed && window.Swal) Swal.fire({ icon: "warning", title: "Some rooms were not checked in", text: `${failed} room(s) failed - check them in one by one.`, heightAuto: false });
            window.bdCheckInDone(bookingId, `The whole group (${pend.length} rooms) is checked in.`, response && response.data);
        }
    });
    setTimeout(() => { const dm = document.getElementById("securityDepositModal"); if (dm) dm.style.setProperty("z-index", "1200", "important"); const b = document.querySelectorAll(".modal-backdrop"); if (b.length) b[b.length - 1].style.setProperty("z-index", "1195", "important"); }, 60);
};

// Edit the reservation from the booking details window: close the details first so the edit form is not stacked under it.
window.bdEditBooking = function (bookingId) {
    const m = document.getElementById(`dynamicRoomModal_${bookingId}`);
    try { if (m && window.bootstrap) { const inst = bootstrap.Modal.getInstance(m); if (inst) inst.hide(); } } catch (e) { /* no-op */ }
    const editOne = () => {
        if (typeof window.editBookingFromCalendar === "function") window.editBookingFromCalendar(bookingId);
        else if (typeof window.editBooking === "function") window.editBooking(bookingId);
    };
    // A booking of a group opens the edit form of the WHOLE group (all its rooms, like the reservation); a single booking opens its own form.
    fetch(`/payments/group-breakdown/${bookingId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
            if (d && d.isGroup && d.groupId && Array.isArray(d.bookings) && d.bookings.length > 1) {
                if (typeof window.editGroupBooking === "function" && document.getElementById("modal-edit-group-booking")) {
                    setTimeout(() => window.editGroupBooking(d.groupId), 250);          // the pop-up, over the page that is open
                } else {
                    window.location.href = `/booking/group?editGroup=${encodeURIComponent(d.groupId)}`;   // a page without the pop-up
                }
            } else {
                setTimeout(editOne, 250);
            }
        })
        .catch(() => setTimeout(editOne, 250));
};

// ---- Reduce stay: shorten a pending / checked-in booking; the staff says whether the removed nights are refunded ----
async function openReduceStayDialog(bookingKey, options = {}) {
    const idInput = document.getElementById(`bookingID-${bookingKey}`);
    const bookingId = idInput && idInput.value ? idInput.value : bookingKey;
    const peso = (n) => '₱' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const day = (s) => new Date(s + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const preview = async (checkOut) => {
        const query = new URLSearchParams({ bookingId: bookingId, checkOut: checkOut || '', _: Date.now() });
        const data = await (await fetch(`/calendar/reduce-stay/preview?${query}`)).json();
        if (!data.success) throw new Error(data.message || 'The stay cannot be shortened.');
        return data.plan;
    };

    let plan;
    try {
        // a date dragged on the calendar is used when it is allowed, otherwise one night less
        plan = await preview(options.newCheckOut).catch((e) => (options.newCheckOut ? preview() : Promise.reject(e)));
    } catch (error) {
        return Swal.fire({ icon: 'warning', title: 'Reduce stay', text: error.message });
    }

    // what each choice is called, for the card and for the button
    const wording = (p) => (p.refundable > 0
        ? {
            refund: { title: `Refund ${peso(p.refundable)}`, note: `The guest gets money back (cash). New total: ${peso(p.newTotal)}.`, button: `Reduce stay and refund ${peso(p.refundable)}` },
            keep: { title: 'No refund', note: `Nothing is returned. The guest still pays ${peso(p.total)}.`, button: 'Reduce stay, no refund' }
        }
        : {
            refund: { title: 'Lower the bill', note: `New total: ${peso(p.newTotal)}. Balance to pay: ${peso(Math.max(0, p.newTotal - p.paid))}.`, button: `Reduce stay, new total ${peso(p.newTotal)}` },
            keep: { title: 'Keep the same bill', note: `The guest still pays ${peso(p.total)}.`, button: 'Reduce stay, same bill' }
        });
    let chosen = '';   // stays picked when the date is changed

    const details = (p) => {
        const row = (name, value, strong) => `<tr><td>${name}</td><td class="${strong ? 'rs-strong' : ''}">${value}</td></tr>`;
        const words = wording(p);
        const choice = (value) => `<label class="rs-choice${chosen === value ? ' rs-on' : ''}">
              <input type="radio" name="reduceStayMode" value="${value}"${chosen === value ? ' checked' : ''}>
              <span class="rs-mark" aria-hidden="true">✓</span>
              <span class="rs-text"><b>${words[value].title}</b><small>${words[value].note}</small></span>
              <span class="rs-tag">YOUR CHOICE</span></label>`;
        return `<table class="rs-table">
              ${row('Nights', `${p.nights} → ${p.newNights} <small>(${p.removedNights} removed)</small>`, true)}
              ${(p.removedList || []).length
                  ? p.removedList.map((n) => row(`${new Date(n.date + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} <small>${n.extended ? 'extended night' : n.weekend ? 'weekend night' : 'weekday night'}</small>`,
                      // the nights of a price that Room Rates cannot split are shown at the saved price
                      '− ' + peso(n.amount))).join('')
                  : row('Room' + (p.extensionAmount ? ' and extension' : ''), '− ' + peso(p.roomAmount + p.extensionAmount))}
              ${p.exactRates === false ? `<tr><td colspan="2" class="rs-note">This booking's price does not match the Room Rates (for example an edited price), so its saved price of ${peso(p.rate)} per night is used.</td></tr>` : ''}
              ${p.servicesAmount ? row('Extra bed / breakfast', '− ' + peso(p.servicesAmount)) : ''}
              ${p.discountDrop ? row('Senior / PWD discount on those nights', '+ ' + peso(p.discountDrop)) : ''}
              ${row('Current total' + (p.isGroup && p.billBookingId !== p.bookingId ? ' (group bill)' : ''), peso(p.total))}
              ${row('Paid', peso(p.paid))}
            </table>
            <div class="rs-question">Choose one:</div>
            ${choice('refund')}${choice('keep')}`;
    };
    // the button names the choice and works only after one is made
    const showChoice = () => {
        document.querySelectorAll('.rs-choice').forEach((card) => card.classList.toggle('rs-on', card.querySelector('input').value === chosen));
        const button = Swal.getConfirmButton();
        button.disabled = !plan || !chosen;
        button.textContent = plan && chosen ? wording(plan)[chosen].button : 'Choose an option first';
    };
    const styles = `<style>
        .rs-guest { font-size:.9rem; margin-bottom:8px; }
        .rs-guest small { opacity:.7; }
        .rs-label { display:block; text-align:left; font-size:.85rem; font-weight:600; }
        .rs-table { width:100%; font-size:.88rem; margin-top:10px; }
        .rs-table td:first-child { text-align:left; }
        .rs-table td:last-child { text-align:right; }
        .rs-strong { font-weight:700; }
        .rs-table .rs-note { text-align:left; font-size:.76rem; opacity:.75; }
        .rs-table small { opacity:.7; }
        .rs-question { text-align:left; font-weight:700; font-size:.9rem; margin-top:12px; }
        .rs-choice { display:flex; gap:10px; align-items:center; text-align:left; border:2px solid rgba(128,128,128,.4); border-radius:8px; padding:10px 12px; margin:8px 0 0; cursor:pointer; position:relative; }
        .rs-choice input { position:absolute; opacity:0; width:1px; height:1px; }
        .rs-mark { flex:none; width:24px; height:24px; border-radius:50%; border:2px solid rgba(128,128,128,.7); display:flex; align-items:center; justify-content:center; font-size:14px; font-weight:700; line-height:1; }
        .rs-mark { text-indent:-999px; overflow:hidden; }
        .rs-text { flex:1; font-size:.92rem; }
        .rs-text b, .rs-text small { display:block; }
        .rs-text small { opacity:.75; font-size:.8rem; }
        .rs-tag { visibility:hidden; flex:none; font-size:.68rem; font-weight:700; border-radius:10px; padding:3px 8px; background:#f96332; }
        .rs-choice.rs-on { border-color:#f96332; box-shadow:0 0 0 2px rgba(249,99,50,.35); background:rgba(249,99,50,.14); }
        .rs-choice.rs-on .rs-mark { background:#f96332; border-color:#f96332; text-indent:0; }
        .rs-choice.rs-on .rs-mark, .rs-choice.rs-on .rs-tag { -webkit-text-fill-color:#fff; }
        .rs-choice.rs-on .rs-tag { visibility:visible; }
        .rs-choice:focus-within { outline:2px solid #f96332; outline-offset:2px; }
        .swal2-confirm:disabled { opacity:.45; cursor:not-allowed; }
    </style>`;

    const focus = typeof suspendBsFocusTrap === 'function' ? suspendBsFocusTrap() : null;
    const answer = await Swal.fire({
        title: 'Reduce stay',
        width: 520,
        html: `${styles}<div class="rs-guest">${plan.room ? 'Room ' + esc(plan.room) + ' · ' : ''}${esc(plan.guest || '')}<br>
                 <small>${day(plan.checkIn)} to ${day(plan.checkOut)}${plan.isGroup ? ' · only this room is changed' : ''}</small></div>
               <label class="rs-label" for="reduceStayDate">New check-out date</label>
               <input type="date" id="reduceStayDate" class="form-control" value="${plan.newCheckOut}" min="${plan.minCheckOut}" max="${plan.maxCheckOut}">
               <div id="reduceStayDetails">${details(plan)}</div>`,
        showCancelButton: true,
        confirmButtonText: 'Reduce stay',
        cancelButtonText: 'Cancel',
        showLoaderOnConfirm: true,
        allowOutsideClick: () => !Swal.isLoading(),
        didOpen: () => {
            const input = document.getElementById('reduceStayDate');
            showChoice();
            document.getElementById('reduceStayDetails').addEventListener('change', (event) => {
                if (event.target.name !== 'reduceStayMode') return;
                chosen = event.target.value;
                Swal.resetValidationMessage();
                showChoice();
            });
            input.addEventListener('change', async () => {
                const box = document.getElementById('reduceStayDetails');
                Swal.resetValidationMessage();
                try {
                    const next = await preview(input.value);
                    if (next.newCheckOut !== input.value) return;   // a newer date was picked meanwhile
                    plan = next;
                    box.innerHTML = details(plan);
                    showChoice();
                } catch (error) {
                    box.innerHTML = '';
                    plan = null;
                    showChoice();
                    Swal.showValidationMessage(error.message);
                }
            });
        },
        preConfirm: async () => {
            const picked = document.querySelector('input[name="reduceStayMode"]:checked');
            const date = document.getElementById('reduceStayDate').value;
            if (!plan || plan.newCheckOut !== date) return Swal.showValidationMessage('Pick a check-out date inside the allowed range.');
            if (!picked) return Swal.showValidationMessage('Choose: refund or no refund.');
            try {
                const response = await fetch('/calendar/reduce-stay', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ bookingId: bookingId, checkOut: date, mode: picked.value })
                });
                const data = await response.json();
                if (!data.success) throw new Error(data.message || 'The stay was not changed.');
                return data.result;
            } catch (error) {
                return Swal.showValidationMessage(error.message);
            }
        }
    });
    if (focus && typeof restoreCheckoutModalFocus === 'function') restoreCheckoutModalFocus(focus);
    if (!answer.isConfirmed || !answer.value) return;
    const done = answer.value;
    await Swal.fire({
        icon: 'success',
        title: 'Stay reduced',
        text: `New check-out: ${day(done.newCheckOut)}.` + (done.mode === 'keep' ? ' The total stays the same (no refund).'
            : done.refunded > 0 ? ` Return ${peso(done.refunded)} to the guest.` : ` New total: ${peso(done.newTotal)}.`)
    });
    location.reload();
}
window.openReduceStayDialog = openReduceStayDialog;
