/* Create receipt: a receipt laid out like the printed petty cash pad (Paid to / No., Address / Date, Particulars | Amount, Total,
   Approved by / Received Payment by). Every text on it can be typed over in place; the Amount column adds up into the Total.
   "Preview / Save as PDF" makes the PDF on the server (/booking/receipt-pdf, the same as the Quotation) and opens it in the
   preview card (Download PDF / Print). The Date is picked on the system's calendar (flatpickr), never the browser's own date box.
   Nothing is saved: it is a printable form.

     PettyVoucher.open({ hotel: 'CLARK CENTRAL HOTEL' })                                                                          */
(function () {
  if (window.PettyVoucher) return;

  var ROWS = 6;
  var STYLE_ID = 'pcvStyles';

  // The receipt's own look: the same rules on the screen and in the PDF (the PDF page loads nothing else).
  var SHEET_CSS =
    '.pcv-sheet{width:780px;box-sizing:border-box;margin:0 auto;padding:34px 40px 30px;background:#fff;color:#1f2328;font-family:Arial,Helvetica,sans-serif;}' +
    '.pcv-hotel{text-align:center;font-size:12px;font-weight:700;letter-spacing:2px;color:#555;margin:0 0 4px;min-height:14px;}' +
    '.pcv-title{text-align:center;font-size:28px;font-weight:700;letter-spacing:.5px;margin:0 0 22px;}' +
    '.pcv-top{display:grid;grid-template-columns:1fr 250px;column-gap:40px;row-gap:12px;margin-bottom:10px;}' +
    '.pcv-field{display:flex;align-items:flex-end;gap:6px;font-size:15px;font-weight:700;}' +
    '.pcv-field > span:first-child{flex:none;}' +
    '.pcv-line{flex:1;min-width:0;border-bottom:1.5px solid #1f2328;font-weight:400;padding:0 4px 1px;min-height:19px;line-height:19px;}' +
    '.pcv-table{width:100%;border-collapse:collapse;margin-top:6px;}' +
    '.pcv-table th{font-size:15px;font-weight:700;padding:5px 6px;border-top:1.5px solid #1f2328;border-bottom:1.5px solid #1f2328;}' +
    '.pcv-table th.pcv-part{letter-spacing:9px;text-align:center;}' +
    '.pcv-table th.pcv-amt,.pcv-table td.pcv-amt{width:200px;border-left:1.5px solid #1f2328;text-align:right;}' +
    '.pcv-table th.pcv-amt{text-align:center;}' +
    '.pcv-table td{font-size:14px;padding:6px 8px;height:22px;vertical-align:top;}' +
    '.pcv-table tbody tr:last-child td{padding-bottom:18px;}' +
    '.pcv-table tfoot td{border-top:1.5px solid #1f2328;border-bottom:1.5px solid #1f2328;font-size:15px;font-weight:700;padding:5px 8px;}' +
    '.pcv-table tfoot td.pcv-total-label{text-align:right;}' +
    '.pcv-sign{display:flex;justify-content:space-between;gap:60px;margin-top:16px;}' +
    '.pcv-sign > div{flex:0 0 280px;font-size:15px;font-weight:700;}' +
    '.pcv-sign .pcv-name{margin-top:26px;border-bottom:1.5px solid #1f2328;min-height:20px;line-height:20px;font-weight:400;text-align:center;padding-bottom:1px;}' +
    '.pcv-sheet h1,.pcv-sheet p,.pcv-sheet th,.pcv-sheet td,.pcv-sheet span,.pcv-sheet div{font-family:inherit;}' +   /* the page's own fonts stay off the receipt: what you see is what prints */
    '.pcv-x{display:none;}';

  // Only on the screen: the editing hints, the row buttons and the window around the sheet.
  var EDIT_CSS =
    '#pcvOverlay{position:fixed;inset:0;z-index:1999990;background:rgba(2,6,16,.62);display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;overflow:auto;font-family:Poppins,Arial,sans-serif;}' +
    '#pcvOverlay .pcv-win{background:#1a2234;color:#e8ecef;border:1px solid rgba(255,255,255,.12);border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,.6);width:min(860px,100%);max-height:calc(100vh - 48px);display:flex;flex-direction:column;overflow:hidden;}' +
    '#pcvOverlay .pcv-bar{flex:none;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.1);}' +
    '#pcvOverlay .pcv-bar b{font-size:15px;}#pcvOverlay .pcv-bar small{display:block;color:#aab4c4;font-size:12px;font-weight:400;}' +
    '#pcvOverlay .pcv-foot{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 16px;border-top:1px solid rgba(255,255,255,.1);}' +
    '#pcvOverlay .pcv-foot > div{display:flex;gap:10px;flex-wrap:wrap;}' +
    '#pcvOverlay .pcv-foot > div:last-child{margin-left:auto;}' +
    '#pcvOverlay .pcv-btn{padding:8px 16px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#e8ecef;font-size:13px;white-space:nowrap;cursor:pointer;}' +
    '#pcvOverlay .pcv-btn:hover{background:rgba(255,255,255,.08);}' +
    '#pcvOverlay .pcv-btn.primary{border:0;background:#28a745;color:#fff;font-weight:600;}' +
    '#pcvOverlay .pcv-btn.primary:hover{background:#23913c;}' +
    '#pcvOverlay .pcv-stage{flex:1 1 auto;min-height:0;overflow:auto;padding:20px;background:#0e1422;}' +
    '#pcvOverlay .pcv-sheet{box-shadow:0 6px 24px rgba(0,0,0,.35);border-radius:4px;}' +
    '#pcvOverlay [contenteditable="true"]{outline:none;border-radius:2px;cursor:text;}' +
    '#pcvOverlay [contenteditable="true"]:hover{background:rgba(67,97,238,.07);}' +
    '#pcvOverlay [contenteditable="true"]:focus{background:rgba(67,97,238,.12);box-shadow:0 0 0 1px rgba(67,97,238,.45);}' +
    '#pcvOverlay .pcv-table tbody tr{position:relative;}' +
    '#pcvOverlay .pcv-x{display:inline-block;position:absolute;right:-26px;top:3px;width:20px;height:22px;border:0;background:none;color:#1f2328;font-size:20px;font-weight:900;line-height:20px;padding:0;cursor:pointer;opacity:0;transition:opacity .12s,color .12s;}' +
    '#pcvOverlay .pcv-x:hover{color:#c62828;}' +
    '#pcvOverlay .pcv-table tbody tr:hover .pcv-x,#pcvOverlay .pcv-x:focus{opacity:1;}' +
    '@media (hover:none){#pcvOverlay .pcv-x{opacity:.6;}}' +   /* tablets and phones have no hover: the minus always shows */
    '#pcvOverlay .pcv-date{cursor:pointer;outline:none;border-radius:2px;}' +
    '#pcvOverlay .pcv-date:hover{background:rgba(67,97,238,.07);}' +
    '#pcvOverlay .pcv-date:focus,#pcvOverlay .pcv-date.is-open{background:rgba(67,97,238,.12);box-shadow:0 0 0 1px rgba(67,97,238,.45);}' +
    '.flatpickr-calendar.pcv-cal{z-index:2000000 !important;}' +
    // pop-ups opened from the receipt (Reset question) must sit above it
    '.swal2-container.pcv-swal{z-index:2000010 !important;}' +
    // the site's dark mode paints every calendar's month list dark; this calendar is white like the receipt, so its month list is too
    'html .flatpickr-calendar.pcv-cal .flatpickr-monthDropdown-months{background-color:transparent !important;color:inherit !important;}' +
    'html .flatpickr-calendar.pcv-cal .flatpickr-monthDropdown-months:hover{background-color:rgba(0,0,0,.05) !important;}' +
    'html .flatpickr-calendar.pcv-cal .flatpickr-monthDropdown-month{background-color:#fff !important;color:#1f2328 !important;}' +
    'html .flatpickr-calendar.pcv-cal .flatpickr-monthDropdown-month:checked{background-color:#e8edfd !important;color:#1f2328 !important;}';

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function today() { return new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); }
  // "1,250.50", "PHP 300", "₱ 75" -> a number; text without a number -> null
  function amountOf(text) {
    var t = String(text || '').replace(/[^\d.\-]/g, '');
    if (!t || !/\d/.test(t)) return null;
    var n = parseFloat(t);
    return Number.isFinite(n) ? n : null;
  }
  function money(n) { return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function rowHtml() {
    return '<tr><td contenteditable="true" class="pcv-p"></td><td contenteditable="true" class="pcv-amt"></td>' +
      '<td style="width:0;padding:0;border:0"><button type="button" class="pcv-x" title="Remove this line">&minus;</button></td></tr>';
  }

  function sheetHtml(o) {
    var rows = ''; for (var i = 0; i < ROWS; i++) rows += rowHtml();
    return '<div class="pcv-sheet" id="pcvSheet">' +
      '<p class="pcv-hotel" contenteditable="true">' + esc(o.hotel || '') + '</p>' +
      '<h1 class="pcv-title" contenteditable="true">RECEIPT</h1>' +
      '<div class="pcv-top">' +
        '<div class="pcv-field"><span>Paid to</span><span class="pcv-line" contenteditable="true"></span></div>' +
        '<div class="pcv-field"><span>No.</span><span class="pcv-line" contenteditable="true"></span></div>' +
        '<div class="pcv-field"><span>Address</span><span class="pcv-line" contenteditable="true"></span></div>' +
        '<div class="pcv-field"><span>Date</span><span class="pcv-line pcv-date" tabindex="0" role="button" title="Pick the date"><span class="pcv-date-text">' + esc(today()) + '</span></span></div>' +
      '</div>' +
      '<table class="pcv-table">' +
        '<thead><tr><th class="pcv-part">PARTICULARS</th><th class="pcv-amt">AMOUNT</th><th style="width:0;padding:0;border:0"></th></tr></thead>' +
        '<tbody id="pcvRows">' + rows + '</tbody>' +
        '<tfoot><tr><td class="pcv-total-label">TOTAL</td><td class="pcv-amt" id="pcvTotal" contenteditable="true"></td><td style="width:0;padding:0;border:0"></td></tr></tfoot>' +
      '</table>' +
      '<div class="pcv-sign">' +
        '<div>Approved by:<div class="pcv-name" contenteditable="true"></div></div>' +
        '<div>Received Payment by:<div class="pcv-name" contenteditable="true"></div></div>' +
      '</div>' +
    '</div>';
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = SHEET_CSS + EDIT_CSS;
    document.head.appendChild(s);
  }

  function open(o) {
    o = o || {};
    ensureStyles();
    var old = document.getElementById('pcvOverlay'); if (old) old.remove();
    var ov = document.createElement('div');
    ov.id = 'pcvOverlay';
    ov.innerHTML =
      '<div class="pcv-win" role="dialog" aria-label="Create receipt">' +
        '<div class="pcv-bar"><b>Create receipt</b><small>Click any text to change it. The amounts add up into the Total. Prints on A4: hotel copy and guest copy.</small></div>' +
        '<div class="pcv-stage">' + sheetHtml(o) + '</div>' +
        '<div class="pcv-foot">' +
          '<div>' +
            '<button type="button" class="pcv-btn" data-pcv="add"><i class="fa fa-plus"></i> Add line</button>' +
            '<button type="button" class="pcv-btn" data-pcv="reset"><i class="fa fa-undo"></i> Reset</button>' +
          '</div>' +
          '<div>' +
            '<button type="button" class="pcv-btn primary" data-pcv="pdf"><i class="fa fa-eye"></i> Preview / Save as PDF</button>' +
            '<button type="button" class="pcv-btn" data-pcv="close">Close</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<input type="text" id="pcvDateIn" tabindex="-1" aria-hidden="true" style="position:absolute;left:0;top:0;width:0;height:0;opacity:0;border:0;padding:0;">';
    document.body.appendChild(ov);

    var totalTyped = false;   // the Total follows the amounts until someone types their own
    var dirty = false;        // something was typed: closing asks first, so a stray click does not lose the receipt
    // a yes/no question above the receipt (SweetAlert lifted over it; the browser's own box if SweetAlert is missing)
    function ask(title, text, yes, then) {
      if (window.Swal && typeof window.Swal.fire === 'function') {
        window.Swal.fire({ title: title, text: text, icon: 'warning', showCancelButton: true, confirmButtonText: yes, cancelButtonText: 'Cancel', confirmButtonColor: '#dc3545', customClass: { container: 'pcv-swal' } })
          .then(function (r) { if (r && r.isConfirmed) then(); });
      } else if (window.confirm(title + ' ' + text)) then();
    }
    function requestClose() {
      if (!dirty) return close();
      ask('Close the receipt?', 'What you typed on it is not kept.', 'Yes, close', close);
    }
    function rowsEl() { return ov.querySelector('#pcvRows'); }
    function recalc() {
      if (totalTyped) return;
      var sum = 0, any = false;
      ov.querySelectorAll('#pcvRows td.pcv-amt').forEach(function (td) { var n = amountOf(td.textContent); if (n !== null) { sum += n; any = true; } });
      ov.querySelector('#pcvTotal').textContent = any ? money(sum) : '';
    }
    // The Date: the system's calendar (flatpickr) opens under the line; disableMobile keeps phones off the native date box too.
    var fp = null;
    function setupDate() {
      if (fp) { fp.destroy(); fp = null; }
      var line = ov.querySelector('.pcv-date');
      if (typeof window.flatpickr !== 'function') {   // no calendar on this page: the date is typed instead
        line.querySelector('.pcv-date-text').setAttribute('contenteditable', 'true');
        return;
      }
      fp = window.flatpickr(ov.querySelector('#pcvDateIn'), {
        defaultDate: line.querySelector('.pcv-date-text').textContent,
        dateFormat: 'F j, Y',
        disableMobile: true,
        positionElement: line,
        onReady: function (_d, _s, inst) { inst.calendarContainer.classList.add('pcv-cal'); },
        onOpen: function () { line.classList.add('is-open'); },
        onClose: function () { line.classList.remove('is-open'); },
        onChange: function (_d, str) { if (str) { line.querySelector('.pcv-date-text').textContent = str; dirty = true; } }
      });
    }
    function close() { document.removeEventListener('keydown', onKey, true); if (fp) { fp.destroy(); fp = null; } ov.remove(); }
    function onKey(e) {
      if (e.key === 'Escape' && fp && fp.isOpen) { e.stopPropagation(); fp.close(); return; }
      if ((e.key === 'Enter' || e.key === ' ') && fp && e.target.classList && e.target.classList.contains('pcv-date')) { e.preventDefault(); fp.open(); return; }
      if (e.key === 'Escape' && !document.getElementById('pdfPreviewOverlay') && !document.querySelector('.swal2-container.pcv-swal')) { e.stopPropagation(); requestClose(); }
    }
    document.addEventListener('keydown', onKey, true);
    setupDate();
    ov.addEventListener('scroll', function () { if (fp && fp.isOpen) fp.close(); }, true);   // the sheet scrolls inside the window: the calendar would drift

    ov.addEventListener('input', function (e) {
      dirty = true;
      if (e.target.id === 'pcvTotal') { totalTyped = e.target.textContent.trim() !== ''; if (!totalTyped) recalc(); return; }
      if (e.target.classList && e.target.classList.contains('pcv-amt')) recalc();
    });
    // an amount reads as money once it is left: "1250" -> "1,250.00"
    ov.addEventListener('focusout', function (e) {
      var td = e.target;
      if (!td.classList || !td.classList.contains('pcv-amt')) return;
      var n = amountOf(td.textContent);
      if (n !== null) td.textContent = money(n);
    });
    // pasted text stays plain (no colors or fonts from another page)
    ov.addEventListener('paste', function (e) {
      if (!e.target.closest || !e.target.closest('[contenteditable="true"]')) return;
      e.preventDefault();
      var text = (e.clipboardData || window.clipboardData).getData('text/plain');
      document.execCommand('insertText', false, text);
    });
    ov.addEventListener('click', function (e) {
      if (e.target === ov) return requestClose();
      if (fp && e.target.closest('.pcv-date')) { fp.open(); return; }
      var x = e.target.closest('.pcv-x');
      if (x) { dirty = true; var tr = x.closest('tr'); if (rowsEl().children.length > 1) tr.remove(); else tr.querySelectorAll('[contenteditable]').forEach(function (c) { c.textContent = ''; }); recalc(); return; }
      var btn = e.target.closest('[data-pcv]');
      if (!btn) return;
      var what = btn.getAttribute('data-pcv');
      if (what === 'close') return requestClose();
      if (what === 'add') { rowsEl().insertAdjacentHTML('beforeend', rowHtml()); rowsEl().lastElementChild.querySelector('.pcv-p').focus(); return; }
      if (what === 'reset') {
        ask('Start over?', 'Everything typed on the receipt is cleared.', 'Yes, reset', function () {
          ov.querySelector('.pcv-stage').innerHTML = sheetHtml(o); totalTyped = false; dirty = false; setupDate();
        });
        return;
      }
      if (what === 'pdf') pdf();
    });

    // The PDF: one A4 portrait page with the receipt twice, HOTEL COPY on top and GUEST COPY below, a dashed cut line between.
    // Each copy is half the page; if the receipt is taller than its half (many lines) it is shrunk to fit. The size is measured
    // in a hidden frame that holds only the PDF page itself, so the Dashboard's own styles cannot change the result.
    var PAGE_CSS =
      '@page{size:A4 portrait;margin:0;}html,body{margin:0;padding:0;background:#fff;}' +
      SHEET_CSS +
      '.pcv-copy{position:relative;box-sizing:border-box;height:148mm;padding:11mm 14mm 6mm;overflow:hidden;}' +
      '.pcv-copy .pcv-sheet{width:100%;margin:0;padding:0;}' +
      '.pcv-tag{position:absolute;top:6mm;right:14mm;font:700 9px/1 Arial,Helvetica,sans-serif;letter-spacing:2px;color:#555;border:1px solid #888;border-radius:3px;padding:3px 7px;}' +
      '.pcv-cutline{position:relative;height:0;border-top:1.3px dashed #555;}' +
      '.pcv-dense .pcv-table td{padding:3px 8px;height:auto;}.pcv-dense .pcv-table tbody tr:last-child td{padding-bottom:8px;}' +
      '.pcv-cut{position:absolute;top:-11px;left:8mm;padding:0 4px;background:#fff;line-height:0;}';
    // scissors drawn as lines (no font needed), sitting on the dashed cut line
    var SCISSORS = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#555" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>';

    function pageHtml(sheetHtml, zoom) {
      var copy = function (tag) { return '<div class="pcv-copy"><span class="pcv-tag">' + tag + '</span>' + sheetHtml + '</div>'; };
      return '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Receipt</title><style>' + PAGE_CSS +
        (zoom < 1 ? '.pcv-copy .pcv-sheet{zoom:' + zoom.toFixed(3) + ';}' : '') +
        '</style></head><body>' + copy('HOTEL COPY') + '<div class="pcv-cutline"><span class="pcv-cut">' + SCISSORS + '</span></div>' + copy('GUEST COPY') + '</body></html>';
    }

    // how much the receipt must shrink to fit its half page (1 = it fits)
    function fitZoom(sheetHtml) {
      return new Promise(function (resolve) {
        var f = document.createElement('iframe');
        f.setAttribute('aria-hidden', 'true');
        f.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;visibility:hidden;';
        f.onload = function () {
          var z = 1;
          try {
            var d = f.contentDocument, box = d.querySelector('.pcv-copy'), st = f.contentWindow.getComputedStyle(box);
            var room = box.clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom);
            var tall = d.querySelector('.pcv-copy .pcv-sheet').getBoundingClientRect().height;
            if (tall > room) z = (room / tall) * 0.97;   // a little to spare: the PDF server's fonts can run slightly larger
          } catch (e) { z = 0.85; }
          f.remove();
          resolve(z);
        };
        f.srcdoc = pageHtml(sheetHtml, 1);
        document.body.appendChild(f);
      });
    }

    function pdf() {
      var sheet = ov.querySelector('#pcvSheet').cloneNode(true);
      sheet.querySelectorAll('[contenteditable]').forEach(function (el) { el.removeAttribute('contenteditable'); });
      sheet.querySelectorAll('.pcv-x').forEach(function (el) { el.remove(); });
      // lines added but left blank are dropped (from the bottom up), keeping the pad's usual 6, so the writing stays full size
      var trs = Array.prototype.slice.call(sheet.querySelectorAll('tbody tr'));
      for (var i = trs.length - 1; i >= 0 && sheet.querySelectorAll('tbody tr').length > ROWS; i--) {
        if (!trs[i].textContent.trim()) trs[i].remove();
      }
      if (sheet.querySelectorAll('tbody tr').length > ROWS) sheet.classList.add('pcv-dense');   // many lines: tighter rows before any shrinking
      sheet.querySelectorAll('[tabindex],[role],[title],[id]').forEach(function (el) { ['tabindex', 'role', 'title', 'id'].forEach(function (a) { el.removeAttribute(a); }); });
      sheet.removeAttribute('id');
      var sheetHtml = sheet.outerHTML;
      var no = (ov.querySelectorAll('.pcv-top .pcv-line')[1] || {}).textContent || '';
      var name = 'Receipt' + (no.trim() ? ' ' + no.trim() : '');
      window.PdfPreview.open(function () {
        return fitZoom(sheetHtml).then(function (z) {
          return fetch('/booking/receipt-pdf?name=' + encodeURIComponent(name), { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'text/plain' }, body: pageHtml(sheetHtml, z) });
        });
      }, 'Receipt');
    }

    ov.querySelector('.pcv-top .pcv-line').focus();
  }

  window.PettyVoucher = { open: open };
})();
