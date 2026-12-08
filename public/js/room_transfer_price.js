// The window shown before a booking moves to another room (Calendar drag, Dashboard "Transfer room"): what the remaining
// nights cost in the new room, from Room Rates and changeable, and the difference that becomes the guest's balance (more
// expensive room) or change (cheaper room). The server adds that difference as its own line (helpers/roomTransferCharge.js).
//
// The price is typed a night (Room Rate: the guest's own price, a Room Rates category, or Manual Price); the window shows the
// room price before / after, the difference added to the bill and the bill after the move (balance, or the guest's credit).
//
// window.askRoomTransferPrice({ bookingId, newRoomId, transferDate, checkIn?, checkOut? })  (checkIn/checkOut: the new dates
//   when the move also changes them)
//   -> Promise of { confirmed: false }                      the move is cancelled
//                 { confirmed: true, newRoomPrice: <n|null> } go on; null = keep the old price (nothing to charge)
(function () {
  function money(n) {
    return '₱' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function csrf() {
    return (typeof window.getCSRFToken === 'function' && window.getCSRFToken()) || '';
  }
  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  window.askRoomTransferPrice = async function (opts) {
    let quote;
    try {
      const res = await fetch('/calendar/api/transfer-quote', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf(), 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ bookingId: opts.bookingId, newRoomId: opts.newRoomId, transferDate: opts.transferDate, checkIn: opts.checkIn || null, checkOut: opts.checkOut || null, _csrf: csrf() })
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'quote failed');
      quote = json.data;
    } catch (e) {
      // without a quote the move still works, at the old price (as before)
      const r = await Swal.fire({
        icon: 'warning',
        title: 'Price not available',
        text: 'The new room\'s price could not be worked out. Move the booking and keep the current price?',
        showCancelButton: true,
        confirmButtonText: 'Move, keep the price',
        cancelButtonText: 'Cancel'
      });
      return r.isConfirmed ? { confirmed: true, newRoomPrice: null } : { confirmed: false };
    }

    // nothing left to price (the stay ends today) - nothing to ask
    if (!quote || quote.nights <= 0) return { confirmed: true, newRoomPrice: null };

    // Room Rate choice (as Add Booking's): the guest's own price (default), a Room Rates category of the new room's type,
    // or Manual Price (typing a price picks it). The field is the price A NIGHT; the window shows what it does to the bill.
    const n = quote.nights;
    const options = [{ key: 'guest', label: 'Guest\'s price (current deal)', total: Number(quote.newPart) || 0, note: quote.rateNote }]
      .concat((quote.rateOptions || []).map(function (o) { return { key: o.key, label: o.label, total: Number(o.total) || 0, note: 'Room Rates: ' + o.label }; }))
      .concat([{ key: 'manual', label: 'Manual Price', total: null, note: 'Type the price a night in room ' + quote.newRoomNumber }]);
    const perNight = function (total) { return n > 0 ? round2(total / n) : 0; };
    const optionHtml = options.map(function (o, i) {
      return '<option value="' + i + '"' + (i === 0 ? ' selected' : '') + '>' + esc(o.label) +
        (o.total != null ? ' - ' + money(perNight(o.total)) + ' / night' : '') + '</option>';
    }).join('');
    const bill = quote.bill;   // null for a room of a group (its bill is the group's)
    const creditBefore = bill ? Math.max(0, round2(bill.paid - bill.total)) : 0;

    const row = function (label, a, b, c, strong) {
      const w = strong ? 'font-weight:700;' : '';
      return '<tr><td style="padding:3px 6px;' + w + '">' + label + '</td>' +
        '<td style="padding:3px 6px;text-align:right">' + a + '</td>' +
        '<td style="padding:3px 6px;text-align:center">' + b + '</td>' +
        '<td style="padding:3px 6px;text-align:right;' + w + '">' + c + '</td></tr>';
    };
    const html =
      '<div style="text-align:left;font-size:14px;line-height:1.5">' +
        '<div>Room <b>' + esc(quote.oldRoomNumber) + '</b> → <b>' + esc(quote.newRoomNumber) + '</b> · <b>' + n + '</b> night(s) left</div>' +
        '<div style="display:flex;gap:10px;margin-top:10px">' +
          '<div style="flex:3"><label for="rtpRate" style="display:block;font-size:13px">Room Rate</label>' +
            '<select id="rtpRate" class="swal2-select" style="margin:2px 0 0;width:100%;display:block;font-size:13px;padding:6px">' + optionHtml + '</select></div>' +
          '<div style="flex:2"><label for="rtpNewPrice" style="display:block;font-size:13px">Price / night in ' + esc(quote.newRoomNumber) + '</label>' +
            '<input id="rtpNewPrice" class="swal2-input" style="margin:2px 0 0;width:100%;height:38px;font-size:14px" inputmode="decimal" value="' +
            perNight(Number(quote.newPart) || 0).toFixed(2) + '"></div>' +
        '</div>' +
        '<div id="rtpNote" style="font-size:12px;color:#777;margin-top:2px">' + esc(quote.rateNote) + '</div>' +
        '<table style="width:100%;margin-top:10px;border-collapse:collapse;font-size:13px">' +
          '<tr style="color:#777;border-bottom:1px solid #eee"><td style="padding:3px 6px">Room price</td><td style="padding:3px 6px;text-align:right">/ night</td><td style="padding:3px 6px;text-align:center">nights</td><td style="padding:3px 6px;text-align:right">amount</td></tr>' +
          row('Room ' + esc(quote.oldRoomNumber) + ' (now)', money(quote.oldRate), n, money(quote.oldPart)) +
          row('Room ' + esc(quote.newRoomNumber) + ' (new)', '<span id="rtpNewRate"></span>', n, '<span id="rtpNewPart"></span>') +
          '<tr style="border-top:1px solid #eee">' + '<td colspan="3" style="padding:3px 6px;font-weight:700">Difference added to the bill</td>' +
            '<td id="rtpDiffAmt" style="padding:3px 6px;text-align:right;font-weight:700"></td></tr>' +
        '</table>' +
        (bill ? '<table style="width:100%;margin-top:8px;border-collapse:collapse;font-size:13px;background:#f7f8fa;border-radius:6px">' +
          '<tr><td style="padding:3px 8px">Bill total</td><td style="padding:3px 8px;text-align:right">' + money(bill.total) + ' → <b id="rtpBillAfter"></b></td></tr>' +
          '<tr><td style="padding:3px 8px">Paid</td><td style="padding:3px 8px;text-align:right;color:#2f7d32">' + money(bill.paid) + '</td></tr>' +
          // money paid above the bill now: it pays a dearer room's difference first, only the rest becomes a balance
          (creditBefore > 0.005 ? '<tr><td style="padding:3px 8px">Guest credit before the move</td><td style="padding:3px 8px;text-align:right;color:#6a4fb3">' + money(creditBefore) + '</td></tr>' : '') +
          '<tr id="rtpCreditUsedRow" style="display:none"><td style="padding:3px 8px">Paid from the credit (difference)</td><td style="padding:3px 8px;text-align:right;color:#6a4fb3" id="rtpCreditUsed"></td></tr>' +
          '<tr><td style="padding:3px 8px;font-weight:700" id="rtpAfterLabel"></td><td style="padding:3px 8px;text-align:right;font-weight:700" id="rtpAfterAmt"></td></tr>' +
        '</table>' : '') +
      '</div>';

    // the total of the nights that is sent: the option's own total when its price a night is kept, else price a night x nights
    let chosen = options[0];
    const totalFromInput = function () {
      const v = parseFloat(String(document.getElementById('rtpNewPrice').value).replace(/,/g, ''));
      if (!Number.isFinite(v)) return null;
      if (chosen.total != null && Math.abs(v - perNight(chosen.total)) < 0.005) return chosen.total;
      return round2(v * n);
    };
    const refresh = function () {
      const total = totalFromInput();
      // security-audit: ignore only money() figures and fixed markup are set here; every text from the server goes through esc() / textContent
      const set = function (id, v) { const el = document.getElementById(id); if (el) el.innerHTML = v; };
      if (total == null) { set('rtpNewRate', '-'); set('rtpNewPart', '-'); set('rtpDiffAmt', 'Enter a price'); return; }
      const diff = round2(total - quote.oldPart);
      // a balance after the move: from the bill when known (a room of a group has none here: any increase is owed)
      const owesAfter = bill ? round2(bill.total + diff - bill.paid) > 0.005 : diff > 0.005;
      set('rtpNewRate', money(perNight(total)));
      set('rtpNewPart', money(total));
      set('rtpDiffAmt', Math.abs(diff) < 0.005 ? '<span style="color:#2f7d32">none</span>'
        // red only when the guest will owe something after the move; green when nothing is left to pay (cheaper room, or
        // the difference is covered by what is already paid)
        : '<span style="color:' + (owesAfter ? '#c0392b' : '#2f7d32') + '">' + (diff > 0 ? '+' : '-') + money(Math.abs(diff)) + '</span>');
      if (bill) {
        const after = round2(bill.total + diff);
        const left = round2(after - bill.paid);
        set('rtpBillAfter', money(after));
        const usedRow = document.getElementById('rtpCreditUsedRow');
        const used = diff > 0.005 ? Math.min(creditBefore, diff) : 0;
        if (usedRow) usedRow.style.display = used > 0.005 ? '' : 'none';
        set('rtpCreditUsed', '-' + money(used) + (used < diff - 0.005 ? ' <small>(' + money(round2(diff - used)) + ' not covered)</small>' : ''));
        if (left > 0.005) { set('rtpAfterLabel', 'Balance to pay after the move'); set('rtpAfterAmt', '<span style="color:#c0392b">' + money(left) + '</span>'); }
        else if (left < -0.005) { set('rtpAfterLabel', 'Guest credit after the move (already paid)'); set('rtpAfterAmt', '<span style="color:#6a4fb3">' + money(-left) + '</span>'); }
        else { set('rtpAfterLabel', 'After the move'); set('rtpAfterAmt', '<span style="color:#2f7d32">Fully paid</span>'); }
      }
    };

    const result = await Swal.fire({
      title: 'Move room',
      html: html,
      width: 560,
      showCancelButton: true,
      confirmButtonText: 'Move',
      cancelButtonText: 'Cancel',
      focusConfirm: false,
      didOpen: function () {
        const input = document.getElementById('rtpNewPrice');
        const select = document.getElementById('rtpRate');
        const note = document.getElementById('rtpNote');
        const manualIndex = String(options.length - 1);
        select.addEventListener('change', function () {
          chosen = options[Number(select.value)];
          note.textContent = chosen.note || '';
          if (chosen.total != null) input.value = perNight(chosen.total).toFixed(2);
          else { input.focus(); input.select(); }
          refresh();
        });
        input.addEventListener('input', function () {
          // typing a price of its own is Manual Price
          const v = parseFloat(String(input.value).replace(/,/g, ''));
          if (chosen.total == null || !Number.isFinite(v) || Math.abs(v - perNight(chosen.total)) >= 0.005) {
            chosen = options[options.length - 1];
            select.value = manualIndex;
            note.textContent = chosen.note;
          }
          refresh();
        });
        refresh();
      },
      preConfirm: function () {
        const total = totalFromInput();
        if (total == null || total < 0) {
          Swal.showValidationMessage('Enter the price a night (0 or more)');
          return false;
        }
        return total;
      }
    });
    if (!result.isConfirmed) return { confirmed: false };
    return { confirmed: true, newRoomPrice: result.value };
  };
})();
