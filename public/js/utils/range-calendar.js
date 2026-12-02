/**
 * The date box's calendar on the Payments and Booking lists (the cage systems' calendar): three months side by side (one on
 * small screens), this month on the right, nothing after maxDate (today by default).
 *   - click the first day, then the last day = a range of days
 *   - double-click a day (the same day twice) = that day only
 *   - click a month's name = that whole month (up to maxDate)
 * Its look is in /css/range-calendar.css (.range-cal for the calendar, .range-cal-box for the box).
 *
 *   const cal = RangeCalendar('#box', { onPick: function (pick) { ... } });
 *     pick = { kind: 'day' | 'range' | 'month', from: 'yyyy-mm-dd', to: 'yyyy-mm-dd' }
 *   cal.set(pick) / cal.clear() - shows a pick (or nothing) in the box and on the calendar, without calling onPick
 *   cal.get() - the pick shown (or null)
 */
(function (global) {
  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function toDate(key) {
    return new Date(key + 'T00:00:00');
  }
  function monthIndex(d) {
    return d.getFullYear() * 12 + d.getMonth();
  }
  // What the box says: "Nov 12, 2026", "Nov 3, 2026 – Nov 10, 2026" or "November 2026".
  function label(pick) {
    if (!pick) return '';
    const day = function (key) { return toDate(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
    if (pick.kind === 'month') return toDate(pick.from).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    if (pick.kind === 'day' || pick.from === pick.to) return day(pick.from);
    return day(pick.from) + ' – ' + day(pick.to);
  }

  global.RangeCalendar = function (selector, opts) {
    opts = opts || {};
    let picked = null;
    let fp = null;

    // The last day that can be picked (no limit when maxDate is null).
    function lastDay(instance) {
      const max = instance.config.maxDate;
      return max ? new Date(max.getFullYear(), max.getMonth(), max.getDate()) : null;
    }
    // The box's text and its lit border while something is picked.
    function showPick() {
      if (!fp || !fp.altInput) return;
      fp.altInput.value = label(picked);
      fp.altInput.classList.toggle('is-active', Boolean(picked));
    }
    function choose(pick) {
      picked = pick;
      showPick();
      if (typeof opts.onPick === 'function') opts.onPick(pick);
    }
    // The right-most panel never goes past maxDate's month, and the › arrow is greyed out there.
    function keepMonthsUpToMax(instance) {
      const max = lastDay(instance);
      const shown = instance.config.showMonths;
      const lastShown = instance.currentYear * 12 + instance.currentMonth + shown - 1;
      if (!max) return;
      if (lastShown > monthIndex(max)) instance.jumpToDate(new Date(max.getFullYear(), max.getMonth() - (shown - 1), 1));
      if (instance.nextMonthNav) instance.nextMonthNav.classList.toggle('flatpickr-disabled', lastShown >= monthIndex(max));
    }
    // Opens with this month (maxDate's) in the right-most panel; a pick older than the months shown goes there instead.
    function showLatestMonths(instance) {
      const end = lastDay(instance) || new Date();
      const at = picked ? toDate(picked.to) : end;
      const anchor = monthIndex(end) - monthIndex(at) < instance.config.showMonths ? end : at;
      instance.jumpToDate(new Date(anchor.getFullYear(), anchor.getMonth() - (instance.config.showMonths - 1), 1));
      keepMonthsUpToMax(instance);
    }
    // Draws the pick: a day in solid blue; a range or a month as a band, its first and last day rounded.
    function markPicked(dayElem) {
      if (!picked || !dayElem.dateObj) return;
      if (dayElem.classList.contains('prevMonthDay') || dayElem.classList.contains('nextMonthDay')) return;
      const key = ymd(dayElem.dateObj);
      if (key < picked.from || key > picked.to) return;
      if (picked.kind === 'day') { dayElem.classList.add('selected'); return; }
      dayElem.classList.add(key === picked.from ? 'startRange' : key === picked.to ? 'endRange' : 'inRange');
      if (picked.from === picked.to) dayElem.classList.add('endRange');
    }
    // A month's name picks that whole month; a hint at the bottom says what the clicks do.
    function setup(instance) {
      const cal = instance.calendarContainer;
      cal.classList.add('range-cal');
      cal.querySelectorAll('.cur-month').forEach(function (el) { el.title = 'Show the whole month'; });
      const hint = document.createElement('div');
      hint.className = 'range-cal__hint';
      hint.textContent = 'Click the first and last day for a range · double-click a day for that day only · click a month’s name for the whole month';
      cal.appendChild(hint);
      cal.addEventListener('click', function (e) {
        const name = e.target.closest('.cur-month');
        if (!name) return;
        e.preventDefault();
        e.stopPropagation();
        const panels = Array.prototype.slice.call(cal.querySelectorAll('.flatpickr-month'));
        const index = panels.indexOf(name.closest('.flatpickr-month'));
        if (index < 0) return;
        const first = new Date(instance.currentYear, instance.currentMonth + index, 1);
        const max = lastDay(instance);
        if (max && first > max) return;
        const monthEnd = new Date(first.getFullYear(), first.getMonth() + 1, 0);
        choose({ kind: 'month', from: ymd(first), to: ymd(max && monthEnd > max ? max : monthEnd) });
        instance.clear(false);
        instance.close();
      });
    }

    // Several months: keep the width flatpickr gives the calendar (set after onReady, in a requestAnimationFrame) over a page's
    // "width: 100% !important" calendar rule (the Booking pages' rule for their other date pickers on narrow screens).
    function keepOwnWidth(instance) {
      const style = instance.calendarContainer.style;
      if (style.width && style.getPropertyPriority('width') !== 'important') style.setProperty('width', style.width, 'important');
    }

    fp = flatpickr(selector, {
      mode: 'range',
      dateFormat: 'Y-m-d',
      altInput: true,
      altFormat: 'M j, Y',
      altInputClass: opts.inputClass || 'date-range-input range-cal-box', // the visible box (flatpickr's own class would be "form-control input")
      maxDate: opts.maxDate === undefined ? 'today' : opts.maxDate,
      disableMobile: true,
      showMonths: window.innerWidth >= 992 ? 3 : 1,
      monthSelectorType: 'static',
      onReady: function (_d, _s, instance) { setup(instance); },
      // Starts clean each time; the pick is drawn from `picked` (markPicked), so a first click always starts a new range.
      // Each opening takes today again (a page left open past midnight could not pick the new day, and a month name would
      // stop the month at the day the page was opened).
      onOpen: function (_d, _s, instance) {
        keepOwnWidth(instance);
        if (opts.maxDate === undefined) instance.set('maxDate', 'today');
        instance.clear(false);
        showLatestMonths(instance);
        showPick();
      },
      onMonthChange: function (_d, _s, instance) { keepMonthsUpToMax(instance); },
      onYearChange: function (_d, _s, instance) { keepMonthsUpToMax(instance); },
      onDayCreate: function (_d, _s, _i, dayElem) { markPicked(dayElem); },
      // Nothing happens on the first click; the second one makes the range (the same day twice = a double click = that day).
      onChange: function (dates) {
        if (dates.length !== 2) return;
        const from = ymd(dates[0]);
        const to = ymd(dates[1]);
        choose(from === to ? { kind: 'day', from: from, to: to } : { kind: 'range', from: from, to: to });
      },
      // Closed after only a first click: flatpickr drops it and empties the box; the box shows the pick again.
      onClose: function () { setTimeout(showPick, 0); }
    });
    if (Array.isArray(fp)) fp = fp[0];
    if (!fp) return null;

    return {
      set: function (pick) { picked = pick || null; showPick(); },
      clear: function () { picked = null; fp.clear(false); showPick(); },
      get: function () { return picked; },
      instance: fp
    };
  };
})(window);
