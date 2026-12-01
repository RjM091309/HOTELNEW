/*
  The front desk's pop-up for the Housekeeping app (on every page of the web PMS, loaded by partials/scripts.ejs):
    cleaning-started  a housekeeper accepted a room: it shows as "Cleaning · who" until it is marked clean
    room-cleaned      a housekeeper marked a room clean in the app (or made it up: a MUR done): it is ready again
    request-accepted / request-done / request-declined   a guest's own request taken, finished or declined
  In the middle of the screen, with a chime and the line read aloud, again and again until OK is pressed; several wait their turn.
  While it is open the tab's title blinks and (when the browser allows it) Windows shows a notification. Only the property this page
  is for (its code on <html data-property-theme>, set in partials/head.ejs). The server sends them with 'dashboard-updated' (controller/c_staff_app.js tell()).
*/
(function () {
  'use strict';
  if (window.__hkAlerts) return;
  window.__hkAlerts = true;
  // Only the page itself, never a page embedded in it (the dashboard keeps a hidden /calendar?embed=1 frame): a pop-up in a hidden frame
  // can't be closed, and its voice would go on and on.
  try { if (window.top !== window.self) return; } catch (e) { return; }

  var KINDS = {
    'cleaning-started': {
      label: 'Now cleaning', icon: 'fa-broom', band: 'linear-gradient(135deg,#0f766e,#14b8a6)', edge: 'rgba(20,184,166,.75)', glow: 'rgba(20,184,166,.55)', button: '#0f8f84', name: '#2dd4bf',
      title: function (no) { return 'Room ' + no + ' · Cleaning'; },
      text: 'accepted the room and started cleaning it.',
      murText: 'took the make-up-room request (MUR) and started cleaning.',
      note: 'It shows as “Cleaning” until the housekeeper marks it clean.',
      speech: function (no, who) { return 'Room ' + no + '. ' + who + ' started cleaning.'; }
    },
    'request-accepted': {
      label: 'Request taken', icon: 'fa-hand-paper', band: 'linear-gradient(135deg,#1d4ed8,#3b82f6)', edge: 'rgba(59,130,246,.75)', glow: 'rgba(59,130,246,.55)', button: '#2563eb', name: '#93c5fd',
      title: function (no) { return 'Room ' + no + ' \u00b7 Request taken'; },
      text: 'took the request:',
      note: 'The housekeeper is on it.',
      speech: function (no, who) { return 'Room ' + no + '. ' + who + ' took the request.'; }
    },
    'request-done': {
      label: 'Request done', icon: 'fa-check-double', band: 'linear-gradient(135deg,#15803d,#22c55e)', edge: 'rgba(34,197,94,.75)', glow: 'rgba(34,197,94,.55)', button: '#16a34a', name: '#4ade80',
      title: function (no) { return 'Room ' + no + ' \u00b7 Request done'; },
      text: 'finished the request:',
      note: 'The guest\u2019s request is done.',
      speech: function (no, who) { return 'Room ' + no + '. The request is done by ' + who + '.'; }
    },
    'request-declined': {
      label: 'Request declined', icon: 'fa-ban', band: 'linear-gradient(135deg,#b45309,#f59e0b)', edge: 'rgba(245,158,11,.8)', glow: 'rgba(245,158,11,.55)', button: '#d97706', name: '#fbbf24',
      title: function (no) { return 'Room ' + no + ' \u00b7 Request declined'; },
      text: 'declined the request:',
      note: 'Nobody will do it: talk to the guest, or send it again.',
      speech: function (no, who) { return 'Room ' + no + '. ' + who + ' declined the request.'; }
    },
    'room-cleaned': {
      label: 'Room is clean', icon: 'fa-check-circle', band: 'linear-gradient(135deg,#15803d,#22c55e)', edge: 'rgba(34,197,94,.75)', glow: 'rgba(34,197,94,.55)', button: '#16a34a', name: '#4ade80',
      title: function (no) { return 'Room ' + no + ' · Clean'; },
      text: 'marked the room clean.',
      murText: 'made up the room: the make-up-room request (MUR) is done.',
      note: 'The room is clean and ready again.',
      speech: function (no, who) { return 'Room ' + no + ' is clean. Cleaned by ' + who + '.'; }
    }
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  // ---------- sound and voice ----------
  var ctx = null;
  function chime() {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      var t = ctx.currentTime;
      [880, 1318.5].forEach(function (freq, i) {
        var osc = ctx.createOscillator(), gain = ctx.createGain(), start = t + i * 0.18;
        osc.type = 'sine'; osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start); osc.stop(start + 0.65);
      });
    } catch (e) { /* no sound here */ }
  }
  var line = '', voiceT = null;
  function sayOnce() {
    voiceT = null;
    if (!line || !window.speechSynthesis) return;
    chime();
    var u = new SpeechSynthesisUtterance(line);
    u.lang = 'en-US';
    var again = function () { if (line && !voiceT) voiceT = setTimeout(sayOnce, 4000); };
    u.onend = again; u.onerror = again;
    setTimeout(function () { window.speechSynthesis.speak(u); }, 450);
  }
  function startVoice(text) {
    var fresh = !line;
    line = text;
    if (fresh) { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {} sayOnce(); }
  }
  function stopVoice() {
    line = '';
    clearTimeout(voiceT); voiceT = null;
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
  }

  // ---------- the pop-up ----------
  var css = document.createElement('style');
  css.textContent =
    '@keyframes hkaIn{0%{opacity:0;transform:translateY(18px) scale(.92)}60%{opacity:1;transform:translateY(-4px) scale(1.02)}100%{opacity:1;transform:none}}' +
    '@keyframes hkaGlow{0%,100%{box-shadow:0 30px 80px -20px rgba(0,0,0,.6),0 0 0 2px var(--hka-edge),0 0 28px -4px var(--hka-glow)}50%{box-shadow:0 30px 80px -20px rgba(0,0,0,.6),0 0 0 2px var(--hka-edge),0 0 56px 4px var(--hka-glow)}}' +
    '@keyframes hkaRing{0%{box-shadow:0 0 0 0 rgba(255,255,255,.55)}70%{box-shadow:0 0 0 18px transparent}100%{box-shadow:0 0 0 0 transparent}}' +
    '.hka-back{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6);backdrop-filter:blur(4px)}' +
    '.hka{width:100%;max-width:480px;overflow:hidden;border-radius:18px;background:#1c1c1f;color:#f5f5f5;font-family:inherit;animation:hkaIn .42s cubic-bezier(.2,.9,.3,1.2) both,hkaGlow 1.8s ease-in-out .42s infinite}' +
    '.hka-band{display:flex;align-items:center;gap:12px;padding:16px 20px;color:#fff}' +
    '.hka-icon{display:grid;place-items:center;width:44px;height:44px;flex-shrink:0;border-radius:50%;background:rgba(255,255,255,.2);font-size:20px;animation:hkaRing 1.6s ease-out infinite}' +
    '.hka-kind{flex:1;min-width:0}.hka-kind b{display:block;font-size:12px;letter-spacing:.14em;text-transform:uppercase;opacity:.92}.hka-kind span{font-size:13px;opacity:.9}' +
    '.hka-x{width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:#fff;font-size:22px;cursor:pointer}.hka-x:hover{background:rgba(255,255,255,.2)}' +
    '.hka-body{padding:20px 24px 14px}.hka-room-l{margin:0;font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#9a9aa2}' +
    '.hka-room{margin:2px 0 0;font-size:48px;line-height:1;font-weight:700;letter-spacing:-.02em}' +
    '.hka-text{margin:16px 0 0;font-size:17px;line-height:1.4}.hka-note{margin:6px 0 0;font-size:13.5px;color:#b3b4b8}' +
    '.hka-more{display:inline-block;margin-top:12px;padding:4px 10px;border-radius:999px;background:#2a2a2e;font-size:12px;color:#b3b4b8}' +
    '.hka-acts{display:flex;gap:8px;padding:0 24px 24px}.hka-ok{flex:1;height:48px;border:0;border-radius:12px;color:#fff;font-size:16px;font-weight:600;cursor:pointer}.hka-ok:hover{filter:brightness(.92)}' +
    '@media (prefers-reduced-motion:reduce){.hka,.hka-icon{animation:none}}';
  document.head.appendChild(css);

  var queue = [], shown = null, titleT = null, originalTitle = document.title;
  function blinkTitle(text) {
    stopBlink();
    originalTitle = document.title;
    var on = false;
    titleT = setInterval(function () { on = !on; document.title = on ? '🔔 ' + text : originalTitle; }, 1000);
  }
  function stopBlink() { if (titleT) { clearInterval(titleT); titleT = null; document.title = originalTitle; } }
  function notifyDesktop(title, body, tag) {
    try {
      if (!('Notification' in window)) return;
      if (Notification.permission === 'granted') new Notification(title, { body: body, tag: tag });
      else if (Notification.permission === 'default') Notification.requestPermission();
    } catch (e) { /* none here */ }
  }

  function show() {
    if (shown || !queue.length) return;
    var a = queue.shift(), k = KINDS[a.action];
    var no = esc(a.roomNumber || '—'), who = esc(a.by || 'A housekeeper');
    var time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    var back = document.createElement('div');
    back.className = 'hka-back';
    back.innerHTML =
      '<div class="hka" role="alertdialog" aria-modal="true" aria-label="' + esc(k.title(a.roomNumber)) + '" style="--hka-edge:' + k.edge + ';--hka-glow:' + k.glow + '">' +
        '<div class="hka-band" style="background:' + k.band + '">' +
          '<span class="hka-icon"><i class="fas ' + k.icon + '"></i></span>' +
          '<span class="hka-kind"><b>' + k.label + '</b><span>' + time + '</span></span>' +
          '<button type="button" class="hka-x" aria-label="Close">&times;</button>' +
        '</div>' +
        '<div class="hka-body">' +
          '<p class="hka-room-l">Room</p><p class="hka-room">' + no + '</p>' +
          '<p class="hka-text"><b style="color:' + k.name + '">' + who + '</b> ' + (a.mur ? k.murText : k.text) + (a.text ? ' <i>\u201c' + esc(a.text) + '\u201d</i>' : '') + '</p>' +
          '<p class="hka-note">' + k.note + '</p>' +
          (queue.length ? '<span class="hka-more">' + queue.length + ' more waiting</span>' : '') +
        '</div>' +
        '<div class="hka-acts"><button type="button" class="hka-ok" style="background:' + k.button + '">OK</button></div>' +
      '</div>';
    document.body.appendChild(back);
    shown = back;
    var close = function () {
      document.removeEventListener('keydown', onKey);
      back.remove(); shown = null; stopVoice(); stopBlink();
      setTimeout(show, 250);
    };
    var onKey = function (e) { if (e.key === 'Escape') close(); };
    back.querySelector('.hka-ok').addEventListener('click', close);
    back.querySelector('.hka-x').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    back.querySelector('.hka-ok').focus();
    startVoice(k.speech(a.roomNumber || '', a.by || 'A housekeeper'));
    blinkTitle(k.title(a.roomNumber || ''));
    notifyDesktop(k.title(a.roomNumber || ''), (a.by || 'A housekeeper') + ' ' + k.text, 'hk-' + a.action + '-' + a.roomNumber);
  }

  function onUpdate(d) {
    if (!d || d.source !== 'housekeeping-app' || !KINDS[d.action]) return;
    // only the property this page is for (partials/head.ejs puts its code on <html data-property-theme>)
    var here = document.documentElement.getAttribute('data-property-theme') || '';
    if (here && d.propertyCode && String(here).toLowerCase() !== String(d.propertyCode).toLowerCase()) return;
    queue.push({ action: d.action, roomNumber: d.roomNumber, by: d.by, mur: Boolean(d.mur), text: d.text || '' });
    show();
  }

  function hook() {
    if (typeof io === 'undefined') return false;
    try {
      var sock = window.dashboardSocket || io({ transports: ['websocket', 'polling'] });
      sock.on('dashboard-updated', onUpdate);
      return true;
    } catch (e) { return false; }
  }
  if (!hook()) window.addEventListener('load', hook);
})();
