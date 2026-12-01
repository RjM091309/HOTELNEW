// The hotel day turns at 6:00 AM: until then yesterday is still the running night (a walk-in who arrives after midnight).
// New bookings may also start one hotel day before the running one, at any hour, for a booking that was forgotten or
// deleted. A stay that started before today's date is saved as a Late Check-In.
(function () {
  window.hotelDayStart = function (now = new Date()) {
    const day = new Date(now.getTime() - 6 * 3600 * 1000);
    day.setHours(0, 0, 0, 0);
    return day;
  };

  // the earliest check-in date a booking can be given
  window.earliestBookingDay = function (now = new Date()) {
    const day = window.hotelDayStart(now);
    day.setDate(day.getDate() - 1);
    return day;
  };

  // A new booking whose stay started before today's date can only be a Late Check-In: the status follows the dates
  // (and goes back to Regular when the dates move to today or later).
  const FORMS = [{ range: 'daterange', status: 'checkInStatus' }, { range: 'groupDaterange', status: 'groupCheckInStatus' }];
  function follow(form) {
    const range = document.getElementById(form.range);
    const status = document.getElementById(form.status);
    if (!range || !status) return;
    const start = new Date(String(range.value).split(' to ')[0].split('(')[0].trim());
    if (Number.isNaN(start.getTime())) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let next = null;
    if (start < today) {
      status.dataset.autoLate = '1';
      if (status.value !== '0') next = '0';
    } else if (status.dataset.autoLate === '1') {
      delete status.dataset.autoLate;
      if (status.value === '0') next = '1';
    }
    if (next === null) return;
    status.value = next;
    if (window.jQuery) window.jQuery(status).trigger('change');
    else status.dispatchEvent(new Event('change', { bubbles: true }));
  }

  document.addEventListener('change', (e) => {
    FORMS.forEach((form) => { if (e.target && e.target.id === form.range) setTimeout(() => follow(form), 50); });
  }, true);
  // after the window's own start-up scripts have set the defaults and the dates
  document.addEventListener('shown.bs.modal', () => setTimeout(() => FORMS.forEach(follow), 400));
})();
