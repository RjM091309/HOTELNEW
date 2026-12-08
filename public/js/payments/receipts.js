let receiptsTable;
const bookedGuestResults = { add: [], edit: [] };
let bookedGuestSearchTimer = null;
const receiptDatePickers = {};

const PAYMENT_METHOD_LABELS = {
  cash: 'Cash',
  credit: 'Credit',
  credit_card: 'Credit',
  marker: 'Credit',
  bank_transfer: 'Credit',
  check: 'Others',
  other: 'Others'
};

$(document).ready(function () {
  initializeReceiptsTable();
  setupReceiptHandlers();
});

function formatReceiptDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatReceiptDateInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function getMethodLabel(method, other) {
  const key = (method || '').toLowerCase();
  if (key === 'other') return other || 'Other';
  return PAYMENT_METHOD_LABELS[key] || method || '';
}

function toggleOtherMethod(prefix) {
  const method = $('#' + prefix + 'PaymentMethod').val();
  const wrap = $('#' + prefix + 'PaymentMethodOtherWrap');
  if (method === 'other') {
    wrap.show();
  } else {
    wrap.hide();
    $('#' + prefix + 'PaymentMethodOther').val('');
  }
}

function hideGuestSearchResults(prefix) {
  $('#' + prefix + 'ReceivedFromResults').hide().empty();
}

// guest names / confirmation numbers come from bookings: escaped before they go into the result list's HTML
function escapeReceiptHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function formatGuestResultMeta(guest) {
  const parts = [];
  if (guest.ROOM_NUMBER) parts.push('Room ' + guest.ROOM_NUMBER);
  if (guest.CONFIRMATION_NUMBER) parts.push('Conf. ' + guest.CONFIRMATION_NUMBER);
  if (guest.CHECK_IN_DATE) parts.push(formatReceiptDate(guest.CHECK_IN_DATE));
  return parts.join(' · ');
}

function searchBookedGuests(prefix) {
  const query = $('#' + prefix + 'ReceivedFrom').val().trim();

  fetch('/payments/receipts/api/booked-guests?q=' + encodeURIComponent(query), {
    credentials: 'same-origin'
  })
    .then(function (res) { return res.json(); })
    .then(function (response) {
      const resultsDiv = $('#' + prefix + 'ReceivedFromResults');
      bookedGuestResults[prefix] = response.success && response.data ? response.data : [];

      if (!bookedGuestResults[prefix].length) {
        resultsDiv.hide().empty();
        return;
      }

      const html = bookedGuestResults[prefix].map(function (guest, index) {
        const meta = formatGuestResultMeta(guest);
        return `
          <div class="guest-result-item" data-prefix="${prefix}" data-index="${index}">
            <div>${escapeReceiptHtml(guest.GUEST_NAME)}</div>
            ${meta ? `<div class="guest-result-meta">${escapeReceiptHtml(meta)}</div>` : ''}
          </div>
        `;
      }).join('');

      resultsDiv.html(html).show();
    })
    .catch(function () {
      hideGuestSearchResults(prefix);
    });
}

function selectBookedGuest(prefix, index) {
  const guest = bookedGuestResults[prefix][index];
  if (!guest) return;

  $('#' + prefix + 'ReceivedFrom').val(guest.GUEST_NAME || '');
  if (guest.ROOM_NUMBER) {
    $('#' + prefix + 'RoomNo').val(guest.ROOM_NUMBER);
  }
  hideGuestSearchResults(prefix);
}

function setupGuestSearch(prefix) {
  const input = $('#' + prefix + 'ReceivedFrom');
  const resultsDiv = $('#' + prefix + 'ReceivedFromResults');

  input.on('input focus', function () {
    clearTimeout(bookedGuestSearchTimer);
    bookedGuestSearchTimer = setTimeout(function () {
      searchBookedGuests(prefix);
    }, 200);
  });

  input.on('blur', function () {
    setTimeout(function () {
      hideGuestSearchResults(prefix);
    }, 200);
  });

  resultsDiv.on('mousedown', '.guest-result-item', function (e) {
    e.preventDefault();
    const itemPrefix = $(this).data('prefix');
    const index = Number($(this).data('index'));
    selectBookedGuest(itemPrefix, index);
  });
}

function initializeReceiptsTable() {
  if ($.fn.DataTable.isDataTable('#receiptsTable')) {
    $('#receiptsTable').DataTable().destroy();
  }

  receiptsTable = $('#receiptsTable').DataTable({
    columnDefs: [
      {
        targets: 0,
        className: 'receipt-select-col text-center',
        orderable: false,
        searchable: false,
        width: '40px'
      },
      { targets: 4, className: 'text-right' },
      { targets: 7, className: 'text-center', orderable: false, searchable: false, width: '18%' }
    ],
    order: [[3, 'desc']],
    pageLength: 10,
    lengthMenu: [[10, 25, 50, 100], [10, 25, 50, 100]],
    searching: true,
    ordering: true,
    autoWidth: false,
    responsive: true,
    language: { search: 'Search:' },
    initComplete: function () {
      $('#receiptsTable thead th.receipt-select-col')
        .removeClass('sorting sorting_asc sorting_desc sorting_asc_disabled sorting_desc_disabled')
        .addClass('sorting_disabled');
    }
  });

  $('#receiptsTable').on('draw.dt', function () {
    $('#receiptsTable thead th.receipt-select-col')
      .removeClass('sorting sorting_asc sorting_desc sorting_asc_disabled sorting_desc_disabled')
      .addClass('sorting_disabled');
    updatePrintSelectedButtonVisibility();
  });

  reloadReceiptsData();
}

function setupReceiptDatePickers() {
  if (typeof flatpickr === 'undefined') return;

  ['addReceiptDate', 'editReceiptDate'].forEach(function (id) {
    const el = document.getElementById(id);
    if (!el || el._flatpickr) return;

    receiptDatePickers[id] = flatpickr(el, {
      dateFormat: 'Y-m-d',
      altInput: true,
      altFormat: 'F j, Y',
      allowInput: false,
      clickOpens: true,
      disableMobile: true,
      position: 'auto',
      static: false,
      appendTo: document.body,
      locale: { firstDayOfWeek: 1 },
      onReady: function (_selectedDates, _dateStr, instance) {
        instance.calendarContainer.classList.add('receipt-date-calendar');
        if (instance.altInput) {
          instance.altInput.classList.add('form-control');
          instance.altInput.setAttribute('readonly', 'readonly');
        }
      }
    });
  });

  $('.receipt-date-wrap').on('click', function (e) {
    const input = this.querySelector('.receipt-date-input');
    if (!input || !input._flatpickr) return;
    if (e.target === input || (input._flatpickr.altInput && e.target === input._flatpickr.altInput)) return;
    input._flatpickr.open();
  });
}

function setReceiptPickerDate(id, value) {
  const picker = receiptDatePickers[id];
  if (!picker) return;
  if (value) {
    picker.setDate(value, false);
  } else {
    picker.clear();
  }
}

// ---- E-signature: staff upload an image of the signature; it is shrunk in the browser and stored with the receipt ----
function setReceiptSignature(prefix, dataUrl) {
  $('#' + prefix + 'Signature').val(dataUrl || '');
  const $p = $('#' + prefix + 'SigPreview');
  if (dataUrl) {
    $p.empty().append($('<img>').attr('src', dataUrl).css({ maxHeight: '70px', maxWidth: '100%', background: '#fff', padding: '4px', borderRadius: '4px' }));
  } else {
    $p.html('<span class="text-muted">No signature - the receipt prints a blank line for handwritten signing.</span>');
  }
  $('#' + prefix + 'SigClear').toggle(!!dataUrl);
  $('#' + prefix + 'SigFile').val('');
}

function handleReceiptSignatureFile(prefix, file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    Swal.fire('Invalid file', 'Please upload a PNG, JPG or WEBP image of the signature.', 'warning');
    return;
  }
  const reader = new FileReader();
  reader.onload = function () {
    const img = new Image();
    img.onload = function () {
      const maxW = 400, maxH = 160;
      const scale = Math.min(1, maxW / img.width, maxH / img.height);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); // PNG keeps a transparent background transparent
      setReceiptSignature(prefix, c.toDataURL('image/png'));
    };
    img.onerror = function () { Swal.fire('Invalid file', 'That image could not be read.', 'error'); };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function setupReceiptHandlers() {
  ['add', 'edit'].forEach(function (prefix) {
    $('#' + prefix + 'SigFile').on('change', function () { handleReceiptSignatureFile(prefix, this.files && this.files[0]); });
    $('#' + prefix + 'SigClear').on('click', function () { setReceiptSignature(prefix, ''); });
  });
  setupGuestSearch('add');
  setupGuestSearch('edit');
  setupReceiptDatePickers();

  $('#addReceiptBtn').on('click', function () {
    $('#addReceiptForm')[0].reset();
    setReceiptPickerDate('addReceiptDate', formatReceiptDateInput(new Date()));
    if (window.defaultReceiptReceivedBy) {
      $('#addReceivedBy').val(window.defaultReceiptReceivedBy);
    }
    toggleOtherMethod('add');
    hideGuestSearchResults('add');
    setReceiptSignature('add', ''); // a fresh receipt starts without a signature
    $('#addReceiptModal').modal('show');
  });

  $('#addPaymentMethod, #editPaymentMethod').on('change', function () {
    const prefix = this.id.startsWith('add') ? 'add' : 'edit';
    toggleOtherMethod(prefix);
  });

  $('#addReceiptForm').on('submit', function (e) {
    e.preventDefault();
    createReceipt();
  });

  $('#editReceiptForm').on('submit', function (e) {
    e.preventDefault();
    updateReceipt();
  });

  $('#printSelectedReceiptsBtn').on('click', function () {
    printSelectedReceipts();
  });

  $('#receiptSelectAll').on('change', function () {
    const checked = this.checked;
    $('#receiptsTable tbody .receipt-row-check').prop('checked', checked);
    updatePrintSelectedButtonVisibility();
  });

  $('#receiptsTable').on('change', '.receipt-row-check', function () {
    syncReceiptSelectAllState();
    updatePrintSelectedButtonVisibility();
  });
}

function syncReceiptSelectAllState() {
  const $checks = $('#receiptsTable tbody .receipt-row-check');
  const $selectAll = $('#receiptSelectAll');
  if (!$checks.length) {
    $selectAll.prop('checked', false).prop('indeterminate', false);
    return;
  }

  const checkedCount = $checks.filter(':checked').length;
  $selectAll.prop('checked', checkedCount === $checks.length);
  $selectAll.prop('indeterminate', checkedCount > 0 && checkedCount < $checks.length);
}

function getSelectedReceiptIds() {
  return $('#receiptsTable tbody .receipt-row-check:checked')
    .map(function () { return this.value; })
    .get();
}

function updatePrintSelectedButtonVisibility() {
  const $btn = $('#printSelectedReceiptsBtn');
  if (!$btn.length) return;
  const hasSelection = getSelectedReceiptIds().length > 0;
  $btn.toggle(hasSelection);
}

function printSelectedReceipts() {
  const ids = getSelectedReceiptIds();
  if (!ids.length) {
    Swal.fire('No selection', 'Please select at least one receipt to print.', 'info');
    return;
  }

  if (typeof printMultiplePaymentReceipts === 'function') {
    printMultiplePaymentReceipts(ids);
  } else {
    window.open('/payments/receipts/print/bulk?ids=' + encodeURIComponent(ids.join(',')) + '&embed=1', '_blank');
  }
}

function reloadReceiptsData() {
  $.ajax({
    url: '/payments/receipts/api',
    method: 'GET',
    dataType: 'json',
    success: function (response) {
      receiptsTable.clear();

      if (!response.success || !response.data || response.data.length === 0) {
        $('#receiptSelectAll').prop('checked', false).prop('indeterminate', false);
        receiptsTable.draw();
        updatePrintSelectedButtonVisibility();
        return;
      }

      response.data.forEach(function (receipt) {
        const actions = `
          <button type="button" class="btn btn-tbl-edit btn-xs" onclick="printReceiptRecord('${receipt.IDNo}')" title="Print">
            <i class="fa fa-print"></i>
          </button>
          <button type="button" class="btn btn-tbl-edit btn-xs" onclick="openEditReceiptModal('${receipt.IDNo}')" title="Edit">
            <i class="fa fa-pencil"></i>
          </button>
          <button type="button" class="btn btn-tbl-delete btn-xs" onclick="deleteReceipt('${receipt.IDNo}')" title="Delete">
            <i class="fa fa-trash"></i>
          </button>
        `;

        const checkbox = `<input type="checkbox" class="receipt-row-check" value="${receipt.IDNo}" aria-label="Select receipt">`;

        receiptsTable.row.add([
          checkbox,
          escapeReceiptHtml(receipt.RECEIVED_FROM),
          escapeReceiptHtml(receipt.ROOM_NO),
          escapeReceiptHtml(formatReceiptDate(receipt.RECEIPT_DATE)),
          escapeReceiptHtml(formatMoney(receipt.AMOUNT_PAID)),
          escapeReceiptHtml(getMethodLabel(receipt.PAYMENT_METHOD, receipt.PAYMENT_METHOD_OTHER)),
          escapeReceiptHtml(receipt.RECEIVED_BY),
          actions
        ]);
      });

      $('#receiptSelectAll').prop('checked', false).prop('indeterminate', false);
      receiptsTable.draw();
      updatePrintSelectedButtonVisibility();
    },
    error: function () {
      Swal.fire('Error', 'Failed to load receipts', 'error');
    }
  });
}

function mapReceiptMethodForForm(method) {
  const key = (method || 'cash').toLowerCase();
  if (['cash', 'credit', 'other'].includes(key)) return key;
  if (['credit_card', 'marker', 'bank_transfer'].includes(key)) return 'credit';
  return 'other';
}

function buildReceiptPayload(prefix) {
  return {
    roomNo: $('#' + prefix + 'RoomNo').val(),
    receiptDate: $('#' + prefix + 'ReceiptDate').val(),
    receivedFrom: $('#' + prefix + 'ReceivedFrom').val(),
    amountPaid: $('#' + prefix + 'AmountPaid').val(),
    paymentMethod: $('#' + prefix + 'PaymentMethod').val(),
    paymentMethodOther: $('#' + prefix + 'PaymentMethodOther').val(),
    purpose: $('#' + prefix + 'Purpose').val(),
    receivedBy: $('#' + prefix + 'ReceivedBy').val(),
    signature: $('#' + prefix + 'Signature').val() || ''
  };
}

function createReceipt() {
  $.ajax({
    url: '/payments/receipts/api/create',
    method: 'POST',
    data: buildReceiptPayload('add'),
    success: function (response) {
      if (response.success) {
        $('#addReceiptModal').modal('hide');
        Swal.fire('Saved!', response.message, 'success');
        reloadReceiptsData();
      } else {
        Swal.fire('Error', response.message || 'Failed to save receipt', 'error');
      }
    },
    error: function (xhr) {
      Swal.fire('Error', xhr.responseJSON?.message || 'Failed to save receipt', 'error');
    }
  });
}

function openEditReceiptModal(id) {
  $.ajax({
    url: '/payments/receipts/api/' + id,
    method: 'GET',
    dataType: 'json',
    success: function (response) {
      if (!response.success || !response.data) {
        Swal.fire('Error', response.message || 'Receipt not found', 'error');
        return;
      }

      const receipt = response.data;
      const method = mapReceiptMethodForForm(receipt.PAYMENT_METHOD);
      $('#editReceiptId').val(receipt.IDNo);
      $('#editRoomNo').val(receipt.ROOM_NO || '');
      setReceiptPickerDate('editReceiptDate', formatReceiptDateInput(receipt.RECEIPT_DATE));
      $('#editReceivedFrom').val(receipt.RECEIVED_FROM || '');
      $('#editAmountPaid').val(receipt.AMOUNT_PAID || '');
      $('#editPaymentMethod').val(method);
      $('#editPaymentMethodOther').val(receipt.PAYMENT_METHOD_OTHER || '');
      $('#editReceivedBy').val(receipt.RECEIVED_BY || '');
      $('#editPurpose').val(receipt.PURPOSE || '');
      toggleOtherMethod('edit');
      hideGuestSearchResults('edit');
      setReceiptSignature('edit', receipt.SIGNATURE || '');
      $('#editReceiptModal').modal('show');
    },
    error: function () {
      Swal.fire('Error', 'Failed to load receipt details', 'error');
    }
  });
}

function updateReceipt() {
  const payload = buildReceiptPayload('edit');
  payload.id = $('#editReceiptId').val();

  $.ajax({
    url: '/payments/receipts/api/update',
    method: 'POST',
    data: payload,
    success: function (response) {
      if (response.success) {
        $('#editReceiptModal').modal('hide');
        Swal.fire('Updated!', response.message, 'success');
        reloadReceiptsData();
      } else {
        Swal.fire('Error', response.message || 'Failed to update receipt', 'error');
      }
    },
    error: function (xhr) {
      Swal.fire('Error', xhr.responseJSON?.message || 'Failed to update receipt', 'error');
    }
  });
}

function deleteReceipt(id) {
  Swal.fire({
    title: 'Delete receipt?',
    text: 'This receipt record will be removed.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    cancelButtonColor: '#6c757d',
    confirmButtonText: 'Yes, delete'
  }).then(function (result) {
    if (!result.isConfirmed) return;

    $.ajax({
      url: '/payments/receipts/api/' + id,
      method: 'DELETE',
      success: function (response) {
        if (response.success) {
          Swal.fire('Deleted!', response.message, 'success');
          reloadReceiptsData();
        } else {
          Swal.fire('Error', response.message || 'Failed to delete receipt', 'error');
        }
      },
      error: function (xhr) {
        Swal.fire('Error', xhr.responseJSON?.message || 'Failed to delete receipt', 'error');
      }
    });
  });
}

function printReceiptRecord(id) {
  const url = '/payments/receipts/print/' + id + '?embed=1';
  if (typeof printPaymentReceipt === 'function') {
    printPaymentReceipt(url);
  } else {
    window.open(url, '_blank');
  }
}

window.openEditReceiptModal = openEditReceiptModal;
window.deleteReceipt = deleteReceipt;
window.printReceiptRecord = printReceiptRecord;
