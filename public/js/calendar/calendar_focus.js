/* /calendar?focus=arrivals | departures | occupied  (from the Arrival / Check out / Occupied tiles of the Dashboard; occupied = every guest who is checked in)
   Highlights today's check-ins (or check-outs) on the calendar and dims every other booking, with a bar on top that lists them
   (one chip per room, one per group), a "Show all" button and an × that closes only the bar (the highlight stays). The list is taken once when it starts: a booking stays lit after it has
   been checked in / out from here. Same idea as the Tape Chart of KGrand. */
/* /calendar?room=606  (from a room of the Dashboard's building that has no booking)
   Scrolls the calendar to that room's row and makes the row glow for a moment. */

// While a focus bar is open, the calendar's dates row (sticky when the page scrolls) stops just under the bar instead of
// going behind it: --cal-focus-offset = from the top of the box the calendar scrolls in to the bottom of the bar.
function keepDatesBelow(bar) {
  if (!bar || bar.classList.contains('is-closing')) return;
  var box = null;
  for (var p = document.querySelector('#calendar'); p && p !== document.body; p = p.parentElement) {
    var o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) { box = p; break; }
  }
  var top = box ? box.getBoundingClientRect().top : 0;
  document.documentElement.style.setProperty('--cal-focus-offset', Math.max(0, Math.round(bar.getBoundingClientRect().bottom + 6 - top)) + 'px');
}

// Points at a bar / row by scrolling the calendar box only (calendar_data.js scrollWithinCalendar), not the page
function scrollToInCalendar(el, opts) {
  if (typeof window.scrollWithinCalendar === 'function') window.scrollWithinCalendar(el, opts);
  else el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
}

(function () {
  var room = new URLSearchParams(window.location.search).get('room');
  if (!room) return;
  var tries = 0, timer = setInterval(function () {
    tries++;
    var res = window.calendar && window.calendar.getResources ? window.calendar.getResources().find(function (r) { return String(r.title).trim() === String(room).trim(); }) : null;
    var cells = res ? document.querySelectorAll('#calendar [data-resource-id="' + String(res.id).replace(/"/g, '') + '"]') : [];
    if (res && cells.length) {
      clearInterval(timer);
      setTimeout(function () {
        var first = document.querySelector('#calendar .fc-datagrid-body [data-resource-id="' + res.id + '"]') || cells[0];
        scrollToInCalendar(first, { inline: false });
        document.querySelectorAll('#calendar [data-resource-id="' + res.id + '"]').forEach(function (el) {
          el.classList.add('cal-room-flash'); setTimeout(function () { el.classList.remove('cal-room-flash'); }, 3200);
        });
      }, 400);
    } else if (tries > 80) clearInterval(timer);
  }, 250);
})();

(function () {
  var params = new URLSearchParams(window.location.search);
  var kind = params.get('focus');
  if (kind !== 'arrivals' && kind !== 'departures' && kind !== 'occupied' && kind !== 'overdue' && kind !== 'attention' && kind !== 'missed') return;   // occupied: from the Dashboard's Occupied tile

  var ids = null;            // Set of booking ids in the highlight
  var leaving = new Set();   // occupied view: the ones who check out today (or are past it) are lit red
  var bar = null, spacer = null;

  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // the hotel day rolls over at 6 AM: 2 AM still belongs to the day before
  function hotelToday() { return ymd(new Date(Date.now() - 6 * 3600 * 1000)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function pick() {
    var today = hotelToday(), list = [];
    window.calendar.getEvents().forEach(function (ev) {
      var p = ev.extendedProps || {}, st = p.bookingStatus;
      if (!ev.start || !ev.end || st === 'maintenance' || ev.title === 'Maintenance') return;
      var s = ymd(ev.start), e = ymd(ev.end);
      // occupied = everybody who is checked in and not past their check-out day (the guests the Dashboard counts as Occupied rooms)
      var hit = kind === 'arrivals' ? (st === 'pending' && s === today) : kind === 'occupied' ? (st === 'check-In' && e >= today) : kind === 'overdue' ? (st === 'check-In' && e < today) : kind === 'missed' ? !!p.missedArrival : kind === 'attention' ? ((st === 'check-In' && e < today) || !!p.missedArrival) : (st === 'check-In' && e === today);   // check-outs = only the guests leaving TODAY (the ones past their day are "Need to Check Out")
      if (hit) list.push(ev);
      if (hit && kind === 'occupied' && st === 'check-In' && e <= today) leaving.add(String(ev.id));
      // check-outs view: the guests who should have left on an earlier day (and are still checked in) are lit red
      if (hit && (kind === 'departures' || kind === 'overdue' || kind === 'attention') && st === 'check-In' && e < today) leaving.add(String(ev.id));
    });
    function room(ev) { var r = ev.getResources()[0]; return r ? parseInt(String(r.title).replace(/[^\d]/g, ''), 10) || 0 : 0; }
    // "need your attention": all the check-outs together first, then all the check-ins / cancels (each by room number), not mixed
    function group(ev) { return kind === 'attention' ? (leaving.has(String(ev.id)) ? 0 : 1) : 0; }
    list.sort(function (a, b) { return (group(a) - group(b)) || (room(a) - room(b)); });
    return list;
  }

  // dims the other bookings, lights the highlighted ones (also for events that are drawn later, see handleEventDidMount)
  function style(id, el) {
    if (!ids || !el) return;
    var on = ids.has(String(id));
    el.classList.toggle('cal-focus-on', on);
    el.classList.toggle('cal-focus-dim', !on);
    el.classList.toggle('cal-focus-leaving', on && leaving.has(String(id)));
  }
  function styleAll() {
    if (!window.eventElements) return;
    Object.keys(window.eventElements).forEach(function (id) { style(id, window.eventElements[id]); });
  }
  function clearAll() {
    ids = null;
    Object.keys(window.eventElements || {}).forEach(function (id) {
      var el = window.eventElements[id]; if (el) el.classList.remove('cal-focus-on', 'cal-focus-dim', 'cal-focus-flash', 'cal-focus-leaving');
    });
  }

  function show(ev) {
    var el = window.eventElements && window.eventElements[ev.id];
    if (!el) return;
    scrollToInCalendar(el);
    el.classList.remove('cal-focus-flash'); void el.offsetWidth; el.classList.add('cal-focus-flash');
    setTimeout(function () { el.classList.remove('cal-focus-flash'); }, 800);   // one blink
  }

  // the bar sits just under the fixed header, as wide as the page area (it follows the sidebar opening / closing)
  function fit() {
    if (!bar) return;
    var pc = document.querySelector('.page-content'), hd = document.querySelector('.page-header');
    var r = pc ? pc.getBoundingClientRect() : { left: 0, width: window.innerWidth };
    bar.style.left = (r.left + 12) + 'px'; bar.style.width = (r.width - 24) + 'px';
    bar.style.top = ((hd ? hd.getBoundingClientRect().bottom : 0) + 8) + 'px';
    if (spacer && !bar.classList.contains('is-closing')) spacer.style.height = (bar.offsetHeight + 10) + 'px';
    keepDatesBelow(bar);
  }

  // the bar slides away (and the space kept for it closes)
  function hideBar() {
    if (!bar) return;
    document.documentElement.style.removeProperty('--cal-focus-offset');
    bar.classList.add('is-closing'); if (spacer) spacer.style.height = '0px';
    setTimeout(function () { if (bar) bar.remove(); if (spacer) spacer.remove(); bar = null; spacer = null; }, 480);
  }

  function buildBar(list) {
    // one chip for every room - a group is NOT folded into one chip, so each guest can be pointed to and the chips add up to the count
    var chips = list.map(function (ev) { return { ev: ev, count: 1 }; });
    bar = document.createElement('div');
    bar.className = 'cal-focus-bar';
    bar.innerHTML =
      '<div class="cal-focus-text"><span>' + (kind === 'occupied' ? '<b>Occupied</b> rooms' : kind === 'overdue' ? '<b>Past their check-out day</b> — check them out' : kind === 'missed' ? '<b>Past their arrival day</b> — check them in or cancel' : kind === 'attention' ? '<b>Need your attention</b> — red: check them out · gold: check in or cancel' : 'Today\'s <b>' + (kind === 'arrivals' ? 'check-ins' : 'check-outs') + '</b>') + ' (' + (kind === 'departures' ? list.length - leaving.size : list.length) + ') are highlighted' + (kind === 'occupied' && leaving.size ? ' — <b class="cal-focus-red">red = checking out (' + leaving.size + ')</b>' : '') + (kind === 'departures' && leaving.size ? ' — <b class="cal-focus-red">red = should have left already (' + leaving.size + ')</b>' : '') + (list.length ? ':' : ' — there are none.') + '</span>' +
      chips.map(function (c, i) {
        var r = c.ev.getResources()[0], title = String(c.ev.title || '').replace(/^AG - /, '');
        return '<button type="button" class="cal-focus-chip' + (leaving.has(String(c.ev.id)) ? ' is-leaving' : '') + '" data-i="' + i + '" title="' + (c.count > 1 ? 'Group: ' + c.count + ' rooms. ' : '') + 'Go to this booking on the chart">' + esc(r ? r.title : '?') +
          (title ? '<span> · ' + esc(title) + '</span>' : '') + (c.count > 1 ? '<em>' + c.count + ' rooms</em>' : '') + '</button>';
      }).join('') + '</div>' + '<div class="cal-focus-btns"><button type="button" class="cal-focus-all">Show all</button><button type="button" class="cal-focus-x" title="Close this bar (the highlight stays)" aria-label="Close">&times;</button></div>';
    bar.addEventListener('click', function (e) {
      var chip = e.target.closest('.cal-focus-chip');
      if (chip) { show(chips[parseInt(chip.getAttribute('data-i'), 10)].ev); return; }
      if (e.target.closest('.cal-focus-x')) { hideBar(); return; }   // only the bar goes: the bookings stay highlighted
      if (e.target.closest('.cal-focus-all')) {
        clearAll();
        var u = new URL(window.location.href); u.searchParams.delete('focus'); window.history.replaceState({}, '', u.toString());
        hideBar();
      }
    });
    var host = document.querySelector('#calendar'); host = host && host.closest('.card-body');
    if (host) {
      spacer = document.createElement('div'); spacer.className = 'cal-focus-spacer';
      host.insertBefore(spacer, host.firstChild); document.body.appendChild(bar);   // the bar itself is fixed: under the header, over the page area
      fit();
      window.addEventListener('resize', fit);
      var pc = document.querySelector('.page-content');
      if (window.ResizeObserver) { var ro = new ResizeObserver(fit); if (pc) ro.observe(pc); ro.observe(bar); }
    }
    return chips;
  }

  function start() {
    var list = pick();
    ids = new Set(list.map(function (ev) { return String(ev.id); }));
    var chips = buildBar(list);
    styleAll();
    if (chips.length) setTimeout(function () { show(chips[0].ev); }, 350);     // the first one, so it is not left below the fold
  }

  // wait until the calendar has its bookings
  var tries = 0, timer = setInterval(function () {
    tries++;
    var ready = window.calendar && window.calendar.getEvents && window.calendar.getEvents().length > 0;
    if (ready || tries > 60) { clearInterval(timer); if (window.calendar && window.calendar.getEvents) start(); }
  }, 250);

  window.__calFocus = { style: style };
})();

/* /calendar?focus=dirty | ooo  (from the Dashboard's Dirty / Out of order tiles)
   The rooms that are waiting to be cleaned (dirty) or out of order are lit on the chart (their row stays lit while the calendar scrolls) - no window opens.
   A bar lists them (click one to go to its row, it blinks once), "Show all" clears the highlight and × closes only the bar. */
(function () {
  var kind = new URLSearchParams(window.location.search).get('focus');
  if (kind !== 'dirty' && kind !== 'ooo') return;
  var bar = null, spacer = null, lit = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function cells(id) { return document.querySelectorAll('#calendar [data-resource-id="' + String(id).replace(/"/g, '') + '"]'); }

  function fit() {
    if (!bar) return;
    var pc = document.querySelector('.page-content'), hd = document.querySelector('.page-header');
    var r = pc ? pc.getBoundingClientRect() : { left: 0, width: window.innerWidth };
    bar.style.left = (r.left + 12) + 'px'; bar.style.width = (r.width - 24) + 'px';
    bar.style.top = ((hd ? hd.getBoundingClientRect().bottom : 0) + 8) + 'px';
    if (spacer && !bar.classList.contains('is-closing')) spacer.style.height = (bar.offsetHeight + 10) + 'px';
    keepDatesBelow(bar);
  }

  function goTo(id) {
    var first = document.querySelector('#calendar .fc-datagrid-body [data-resource-id="' + id + '"]') || cells(id)[0];
    if (first) scrollToInCalendar(first, { inline: false });
    var all = cells(id);
    all.forEach(function (el) { el.classList.remove('cal-dirty-flash'); });
    void document.body.offsetWidth;
    all.forEach(function (el) { el.classList.add('cal-dirty-flash'); });
    setTimeout(function () { all.forEach(function (el) { el.classList.remove('cal-dirty-flash'); }); }, 900);   // one blink
  }

  function hideBar() {
    if (!bar) return;
    document.documentElement.style.removeProperty('--cal-focus-offset');
    bar.classList.add('is-closing'); if (spacer) spacer.style.height = '0px';
    setTimeout(function () { if (bar) bar.remove(); if (spacer) spacer.remove(); bar = null; spacer = null; }, 480);
  }

  function clearAll() {
    if (lit) { lit.remove(); lit = null; }
    var u = new URL(window.location.href); u.searchParams.delete('focus'); window.history.replaceState({}, '', u.toString());
    hideBar();
  }

  function start(rooms) {
    var res = window.calendar.getResources();
    var found = [];
    rooms.forEach(function (room) {
      var r = res.find(function (x) { return String(x.title).trim() === String(room.ROOM_NUMBER).trim(); });
      if (r) found.push({ id: r.id, no: room.ROOM_NUMBER, type: room.ROOM_TYPE || '' });
    });
    found.sort(function (a, b) { return (parseInt(a.no, 10) || 0) - (parseInt(b.no, 10) || 0); });

    // the rooms stay lit through every re-draw of the chart: the style is written against the rows' data-resource-id
    lit = document.createElement('style');
    lit.textContent = found.map(function (f) { return '#calendar [data-resource-id="' + f.id + '"]'; }).join(',\n') +
      (found.length ? ' { background-color: rgba(255,193,7,.17) !important; box-shadow: inset 0 0 0 1px rgba(255,193,7,.65); }' : '');
    document.head.appendChild(lit);

    bar = document.createElement('div');
    bar.className = 'cal-focus-bar';
    bar.innerHTML = '<div class="cal-focus-text"><span><b>' + (kind === 'ooo' ? 'Out of order' : 'Dirty') + '</b> rooms (' + found.length + ') are highlighted' + (found.length ? ':' : ' — there are none.') + '</span>' +
      found.map(function (f) { return '<button type="button" class="cal-focus-chip" data-id="' + esc(f.id) + '" title="Go to this room on the chart">' + esc(f.no) + (f.type ? '<span> · ' + esc(f.type) + '</span>' : '') + '</button>'; }).join('') +
      '</div>' + '<div class="cal-focus-btns"><button type="button" class="cal-focus-all">Show all</button><button type="button" class="cal-focus-x" title="Close this bar (the highlight stays)" aria-label="Close">&times;</button></div>';
    bar.addEventListener('click', function (e) {
      var chip = e.target.closest('.cal-focus-chip');
      if (chip) { goTo(chip.getAttribute('data-id')); return; }
      if (e.target.closest('.cal-focus-x')) { hideBar(); return; }   // only the bar goes: the rooms stay lit
      if (e.target.closest('.cal-focus-all')) clearAll();
    });
    var host = document.querySelector('#calendar'); host = host && host.closest('.card-body');
    if (host) {
      spacer = document.createElement('div'); spacer.className = 'cal-focus-spacer';
      host.insertBefore(spacer, host.firstChild); document.body.appendChild(bar);
      fit();
      window.addEventListener('resize', fit);
      var pc = document.querySelector('.page-content');
      if (window.ResizeObserver) { var ro = new ResizeObserver(fit); if (pc) ro.observe(pc); ro.observe(bar); }
    }
    if (found.length) setTimeout(function () { goTo(found[0].id); }, 450);   // the first one, so it is not left below the fold
  }

  // wait until the calendar has its rooms, then ask which ones are dirty (the same list as the Cleaning Rooms button)
  var tries = 0, timer = setInterval(function () {
    tries++;
    var ready = window.calendar && window.calendar.getResources && window.calendar.getResources().length > 0 && document.querySelector('#calendar [data-resource-id]');
    if (!ready && tries <= 60) return;
    clearInterval(timer);
    if (!ready) return;
    if (kind === 'ooo') {
      // the calendar already knows which rooms are out of order (a Tenant room is not one of them)
      start(window.calendar.getResources().filter(function (r) { var x = r.extendedProps || {}; return x.outOfOrder && !x.tenant; }).map(function (r) { return { ROOM_NUMBER: r.title }; }));
      return;
    }
    fetch('/api/dashboard/cleaning-rooms?_=' + Date.now()).then(function (r) { return r.json(); })
      .then(function (data) { start(data && data.success && Array.isArray(data.data) ? data.data : []); })
      .catch(function () { start([]); });
  }, 250);
})();
