// Room Rate dropdown of Add Group / Edit Group Booking: each category shows its price from Room Rates, like the single
// booking's Room Rate select ("Walk-in — ₱4,500", "Agency (9%) — ₱4,100"). A group can have rooms of more than one
// type: two types show both prices, in the order of the Summary's "Price by room type" (fewer beds first),
// "Agency — ₱4,100 / 4,500"; three or more show from the lowest to the highest, "Agency — ₱4,100–8,200" (the box is
// narrow). Hovering the option shows which type has which price. No price (Manual Price, Percentage, no room chosen
// yet, no rate for a type): the plain name.
(function () {
  const num = (n) => Number(n).toLocaleString('en-US');
  const peso = (n) => '₱' + num(n);
  const range = (list) => {
    const lo = Math.min.apply(null, list); const hi = Math.max.apply(null, list);
    return lo === hi ? peso(lo) : peso(lo) + '–' + num(hi);
  };

  // $select: the Room Rate <select>; rooms: the chosen rooms (with ROOM_RATES); opts:
  //   catOf(value) -> room_rates category for that option, or null for no price
  //   priceOf(room, category) -> the price per night from Room Rates (0 = none)
  //   typeOf(room) -> { key, label, beds }
  window.groupRateOptionLabels = function ($select, rooms, opts) {
    const types = [];
    const byKey = {};
    (rooms || []).forEach((room) => {
      const t = opts.typeOf(room);
      if (!byKey[t.key]) { byKey[t.key] = { key: t.key, label: t.label, beds: t.beds, rooms: [] }; types.push(byKey[t.key]); }
      byKey[t.key].rooms.push(room);
    });
    types.sort((a, b) => (a.beds - b.beds) || String(a.key).localeCompare(String(b.key)));

    $select.find('option').each(function () {
      const $o = $(this);
      const val = $o.attr('value');
      if (!val) return;
      let base = $o.data('base-label');
      if (!base) { base = $o.text().replace(/\s+[—-]\s+₱.*$/, '').trim(); $o.data('base-label', base); }
      const plain = () => { $o.text(base); $o.removeAttr('title'); };
      const cat = types.length ? opts.catOf(val) : null;
      if (!cat) return plain();

      const perType = types.map((t) => t.rooms.map((r) => Number(opts.priceOf(r, cat)) || 0));
      if (perType.some((list) => list.some((p) => !(p > 0)))) return plain();   // a type without a rate: no single figure
      const shown = perType.map(range);
      const all = [].concat.apply([], perType);
      const oneEach = perType.every((list) => list.every((p) => p === list[0]));
      let text;
      if (shown.every((s) => s === shown[0])) text = shown[0];
      else if (perType.length === 2 && oneEach) text = peso(perType[0][0]) + ' / ' + num(perType[1][0]);
      else text = range(all);

      // Agency has no preset % in its name (Tenant / VIP... have): the % off the Walk-in rate, when it is the same for all
      let pct = '';
      if (val === 'agency' && cat === 'agency') {
        const pcts = [];
        types.forEach((t) => t.rooms.forEach((r) => {
          const wi = Number(opts.priceOf(r, 'walk_in')) || 0;
          const amt = Number(opts.priceOf(r, 'agency')) || 0;
          pcts.push(wi > amt && amt > 0 ? Math.round(((wi - amt) / wi) * 100) : 0);
        }));
        if (pcts.length && pcts[0] > 0 && pcts.every((p) => p === pcts[0])) pct = ' (' + pcts[0] + '%)';
      }
      $o.text(base + pct + ' — ' + text);
      if (types.length > 1) $o.attr('title', types.map((t, i) => t.label + ' ' + shown[i]).join(' · '));
      else $o.removeAttr('title');
    });

    // the box is narrow: hovering it shows the whole text of the picked option (and its price per room type)
    const setTitle = () => {
      const $sel = $select.find('option:selected');
      const full = $sel.length && $sel.attr('value') ? ($sel.text() + ($sel.attr('title') ? ' (' + $sel.attr('title') + ')' : '')) : '';
      if (full) $select.attr('title', full); else $select.removeAttr('title');
    };
    setTitle();
    $select.off('change.groupRateTitle').on('change.groupRateTitle', setTitle);
  };
})();
