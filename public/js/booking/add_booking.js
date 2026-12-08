// Add Booking Modal JavaScript
// This file contains all the functionality for the add booking modal

let flatpickrInstance = null;
let unavailableDates = [];

// Returns booking type used for seasonal price lookup.
// Agency booking with guest payer uses walk-in (regular) rate.
function getPriceBookingType() {
    const bookingRoute = $('#bookingRoute').val();
    if (bookingRoute === 'agency') {
        const agencyPayer = $('input[name="agencyPayer"]:checked').val();
        return agencyPayer === 'guest' ? 'walk-in' : 'agency';
    }
    return bookingRoute;
}
window.getPriceBookingType = getPriceBookingType;

function parseMoney(value) {
    if (value === null || value === undefined || value === '') return 0;
    const numeric = parseFloat(String(value).replace(/,/g, '').replace(/[^\d.-]/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
}

// Paid Amount is a text box so it can show thousands separators (7,100.00).
// Its value is read with parseMoney (commas ignored); #paidAmountHidden keeps the plain number.
function fmtMoneyInput(n) {
    return (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatPaidAmountInput(input) {
    const value = Math.max(0, parseMoney(input.value));
    input.value = fmtMoneyInput(value);
    $('#paidAmountHidden').val(value.toFixed(2));
}
// while typing: keep only digits and one dot (max 2 decimals) and add the commas, caret kept in place
function liveFormatPaidAmount(input) {
    const raw = String(input.value || '');
    const caret = input.selectionStart == null ? raw.length : input.selectionStart;
    const keptBeforeCaret = raw.slice(0, caret).replace(/[^\d.]/g, '').length;
    let clean = raw.replace(/[^\d.]/g, '');
    const dot = clean.indexOf('.');
    if (dot !== -1) clean = clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '').slice(0, 2);
    let [intPart, decPart] = clean.split('.');
    intPart = intPart.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const formatted = decPart !== undefined ? intPart + '.' + decPart : intPart;
    if (formatted === raw) return;
    input.value = formatted;
    let pos = 0, seen = 0;
    while (pos < formatted.length && seen < keptBeforeCaret) { if (/[\d.]/.test(formatted[pos])) seen++; pos++; }
    try { input.setSelectionRange(pos, pos); } catch (e) { /* not focused */ }
}
window.parseMoney = parseMoney;

// Count nights using calendar dates only (ignore check-in/out times).
function getStayNights() {
    const daterange = $('#daterange').val() || '';
    if (daterange.includes(' to ')) {
        const parts = daterange.split(' to ');
        const startStr = parts[0].trim();
        const endStr = (parts[1] || '').split('(')[0].trim();
        const start = new Date(startStr);
        const end = new Date(endStr);
        if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
            const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
            const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
            const nights = Math.round((endDay - startDay) / (1000 * 3600 * 24));
            if (nights > 0) return nights;
        }
    }
    return Math.max(parseInt($('#diffindays').val(), 10) || 0, 1);
}
window.getStayNights = getStayNights;

// Long Term Stay promo bands (see config/roomRates.js LONG_TERM_BANDS, same
// source of truth - duplicated here since this is a browser script and can't
// require() that Node module). Each band is its own room_rates category with
// its own flat per-night rate; the printed promo card's numbers don't reduce
// to one clean discount formula across bands, so this is a lookup table, not
// a percentage calculation.
const LONG_TERM_BANDS = [
    { min: 10, max: 14, category: 'long_term' },
    { min: 15, max: 19, category: 'long_term_15' },
    { min: 20, max: 24, category: 'long_term_20' },
    { min: 25, max: 29, category: 'long_term_25' },
    { min: 30, max: 31, category: 'long_term_30' },
    { min: 32, max: null, category: 'long_term_over30' }
];
function longTermCategoryForNights(nights) {
    if (window.__noLongTermRates) return null; // this property has no Long Term rates
    const n = parseInt(nights, 10) || 0;
    for (const band of LONG_TERM_BANDS) {
        if (n >= band.min && (band.max === null || n <= band.max)) return band.category;
    }
    return null;
}

// Auto-checks (never auto-unchecks, in case staff checked it manually for a
// shorter stay for an unrelated reason) the existing "Long-Term Stay"
// checkbox once the stay hits 10+ nights - same threshold that flips the
// Room Rate over to the Long Term Stay rate (see rateCategory() further
// down), so the flag on the booking record matches the rate actually applied.
function syncLongTermStayCheckbox() {
    const checkbox = document.getElementById('includeLongTermStay');
    if (!checkbox || checkbox.checked) return;
    if (getStayNights() >= 10) {
        checkbox.checked = true;
        checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    }
}

function parseDisplayDate(dateStr) {
    if (!dateStr) return null;
    const trimmed = dateStr.trim();

    const mdyMatch = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
    if (mdyMatch) {
        const parsed = new Date(`${mdyMatch[1]} ${mdyMatch[2]}, ${mdyMatch[3]} 12:00:00`);
        if (!isNaN(parsed.getTime())) {
            return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
        }
    }

    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
        return new Date(
            parseInt(isoMatch[1], 10),
            parseInt(isoMatch[2], 10) - 1,
            parseInt(isoMatch[3], 10)
        );
    }

    const parsed = new Date(trimmed);
    if (isNaN(parsed.getTime())) return null;
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function parseStayDateRange() {
    if (Array.isArray(window._addBookingSelectedDates) && window._addBookingSelectedDates.length === 2) {
        const start = window._addBookingSelectedDates[0];
        const end = window._addBookingSelectedDates[1];
        return {
            checkIn: new Date(start.getFullYear(), start.getMonth(), start.getDate()),
            checkOut: new Date(end.getFullYear(), end.getMonth(), end.getDate())
        };
    }

    const daterange = $('#daterange').val() || '';
    if (!daterange.includes(' to ')) return { checkIn: null, checkOut: null };
    const parts = daterange.split(' to ');
    const checkIn = parseDisplayDate(parts[0].trim());
    const checkOut = parseDisplayDate((parts[1] || '').split('(')[0].trim());
    if (!checkIn || !checkOut) return { checkIn: null, checkOut: null };
    return { checkIn, checkOut };
}

// Weekend = Friday night + Saturday night + Sunday night.
function isWeekendNight(date) {
    const day = date.getDay();
    return day === 5 || day === 6 || day === 0; // Fri, Sat, Sun
}

// Month-of-year (1-12) -> 'lean'/'peak', fetched once and cached. Defaults to
// every month being Lean until the fetch resolves (same pattern group
// booking already uses for its cached room list) - a booking created in the
// brief window before this resolves would price as Lean, correcting itself
// on the very next recalc once the map is in.
let SEASON_MONTH_MAP = { 1: 'lean', 2: 'lean', 3: 'lean', 4: 'lean', 5: 'lean', 6: 'lean', 7: 'lean', 8: 'lean', 9: 'lean', 10: 'lean', 11: 'lean', 12: 'lean' };
let seasonMonthMapLoaded = false;

function loadSeasonMonthMap() {
    if (seasonMonthMapLoaded) return;
    seasonMonthMapLoaded = true;
    fetch('/room-rates/season-months')
        .then((r) => r.json())
        .then((json) => {
            if (json && json.success && json.seasonMonths) {
                // .splits rides along inside seasonMonths (see
                // RoomRatesModel.getSeasonMonthMap) - Object.assign copies it
                // onto SEASON_MONTH_MAP same as every numeric month key.
                Object.assign(SEASON_MONTH_MAP, json.seasonMonths);
                refreshSeasonalPrice();
            }
        })
        .catch(() => {});
}
loadSeasonMonthMap();

// Which season a given night falls under, per the admin-assigned month map -
// the month's base season, unless that month has a mid-month split (e.g.
// Peak starting the 27th instead of the whole month) and this date has
// reached the split day.
function seasonForNight(date) {
    const month = date.getMonth() + 1;
    const split = SEASON_MONTH_MAP.splits && SEASON_MONTH_MAP.splits[month];
    if (split && date.getDate() >= split.day) return split.season;
    return SEASON_MONTH_MAP[month] || 'lean';
}
window.seasonForNight = seasonForNight;

// Pool Villa prices by season x category (walk_in/agency only) x guest
// count - nothing to do with room_rates/room type/weekday-weekend/breakfast
// (see models/poolVillaRatesModel.js). Loaded the same cached-once pattern
// as SEASON_MONTH_MAP above, only actually fetched when Pool Villa is the
// active property.
function isPoolVillaActive() {
    return document.documentElement.getAttribute('data-property-pricing') === 'guest';
}

let POOL_VILLA_RATES = {};
let poolVillaRatesLoaded = false;

function loadPoolVillaRates() {
    if (poolVillaRatesLoaded || !isPoolVillaActive()) return;
    poolVillaRatesLoaded = true;
    fetch('/room-rates/pool-villa-rates')
        .then((r) => r.json())
        .then((json) => {
            if (json && json.success && json.poolVillaRates) {
                POOL_VILLA_RATES = json.poolVillaRates;
                refreshSeasonalPrice();
            }
        })
        .catch(() => {});
}
loadPoolVillaRates();

// Pool Villa's "category" is just walk-in or agency - every other booking
// route (tenant/vip/employee/senior) is removed from the dropdown for Pool
// Villa (see add_booking.ejs), so this only ever needs to tell those two apart.
function poolVillaCategory() {
    return getPriceBookingType() === 'agency' ? 'agency' : 'walk_in';
}

// null = "not offered" (e.g. 3 guests in Peak season, which the owner's
// rate card simply has no row for) - distinct from a real 0 rate.
function poolVillaRateFor(season, category, guestCount) {
    const v = POOL_VILLA_RATES && POOL_VILLA_RATES[season] && POOL_VILLA_RATES[season][category]
        ? POOL_VILLA_RATES[season][category][guestCount]
        : undefined;
    return Number.isFinite(Number(v)) ? Number(v) : null;
}

function countNightBreakdown() {
    const { checkIn, checkOut } = parseStayDateRange();
    let weekday = 0;
    let weekend = 0;
    // Per-season-and-day-range night counts, so a stay crossing a season
    // boundary (e.g. Oct 31 -> Nov 1) bills each night at its own actual
    // rate instead of one flat rate for the whole stay.
    let leanWeekday = 0, leanWeekend = 0, peakWeekday = 0, peakWeekend = 0;
    const nights = [];
    let refSeason = null; // check-in night's season - used as the "reference" rate to display

    if (checkIn && checkOut && checkOut > checkIn) {
        const cursor = new Date(checkIn);
        const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        while (cursor < checkOut) {
            const isWeekend = isWeekendNight(cursor);
            const season = seasonForNight(cursor);
            if (refSeason === null) refSeason = season;
            nights.push({
                date: new Date(cursor),
                label: `${dayNames[cursor.getDay()]} ${cursor.getMonth() + 1}/${cursor.getDate()}`,
                type: isWeekend ? 'weekend' : 'weekday',
                season
            });
            if (isWeekend) weekend += 1;
            else weekday += 1;
            if (season === 'peak') {
                if (isWeekend) peakWeekend += 1; else peakWeekday += 1;
            } else {
                if (isWeekend) leanWeekend += 1; else leanWeekday += 1;
            }
            cursor.setDate(cursor.getDate() + 1);
        }
    } else {
        weekday = getStayNights();
        refSeason = seasonForNight(checkIn || new Date());
        leanWeekday = refSeason === 'peak' ? 0 : weekday;
        peakWeekday = refSeason === 'peak' ? weekday : 0;
    }

    return {
        weekday, weekend, total: weekday + weekend, nights,
        refSeason: refSeason || 'lean',
        leanWeekday, leanWeekend, peakWeekday, peakWeekend
    };
}
window.countNightBreakdown = countNightBreakdown;

function formatRateDisplay(value) {
    return parseMoney(value).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function getCurrentSeasonalRate() {
    const stored = parseFloat($('#price').data('base-price'));
    if (Number.isFinite(stored) && stored > 0) return stored;
    const fromPrice = parseMoney($('#price').val());
    if (fromPrice > 0) return fromPrice;
    const fromBase = parseMoney($('#baseprice').val());
    if (fromBase > 0) return fromBase;
    return 0;
}

function syncWeekendRateDefaults(force) {
    if (!$('#weekendPriceToggle').is(':checked')) return;

    const rate = getCurrentSeasonalRate();
    if (!rate) return;

    if (force) {
        $('#weekdayRate').val(formatRateDisplay(rate));
        $('#weekendRate').val(formatRateDisplay(rate));
        return;
    }

    if (!$('#weekdayRate').val().trim()) {
        $('#weekdayRate').val(formatRateDisplay(rate));
    }
    if (!$('#weekendRate').val().trim()) {
        $('#weekendRate').val(formatRateDisplay(rate));
    }
}

function updateWeekendPriceUI() {
    const breakdown = countNightBreakdown();
    const hasWeekendNights = breakdown.weekend > 0;
    const weekendEnabled = $('#weekendPriceToggle').is(':checked') && hasWeekendNights;

    $('#weekendPriceToggleWrapper').toggle(hasWeekendNights);

    if (!hasWeekendNights) {
        $('#weekendPriceToggle').prop('checked', false);
        $('#weekendPriceFields').hide();
        $('#singleRateWrapper').show();
        return;
    }

    if (weekendEnabled) {
        $('#weekendPriceFields').show();
        $('#singleRateWrapper').hide();
        const summary = `${breakdown.weekday} weekday + ${breakdown.weekend} weekend night(s) (Fri, Sat & Sun)`;
        let detail = '';
        if (Array.isArray(breakdown.nights) && breakdown.nights.length) {
            detail = breakdown.nights
                .map((night) => `${night.label} = ${night.type}`)
                .join(', ');
        }
        $('#weekendNightBreakdown').html(
            detail
                ? `${summary}<div class="text-muted" style="font-size:10px;margin-top:2px;">${detail}</div>`
                : summary
        );
    } else {
        $('#weekendPriceFields').hide();
        $('#singleRateWrapper').show();
    }
}
window.updateWeekendPriceUI = updateWeekendPriceUI;

// Contracted Rate: fixed per-night deduction, not a percentage - see
// #includeContractedRate handling in computeTotal().
const CONTRACTED_RATE_PER_NIGHT = 200;

// %-off categories vs the Walk-in rate (the amounts in room_rates are already
// discounted; this is only for showing how much was taken off).
const RATE_DISCOUNT_PCT = { tenant: 15, vip: 20, employee: 30, senior_special: 20 };
const RATE_CAT_LABEL = { tenant: 'Tenant', vip: 'VIP', employee: 'Employee', senior_special: 'Senior / Special' };
function currentDiscountCat() {
    let t = (typeof window.getPriceBookingType === 'function')
        ? window.getPriceBookingType()
        : ($('#bookingRoute').val() || '');
    if (t === 'senior') t = 'senior_special';
    return RATE_DISCOUNT_PCT[t] ? t : null;
}

// Rate / Per Night is always open to edit: the default comes from Room Rates, and a price staff type replaces it
// (the same price for every night). It is dropped when something that sets the price changes (room, rate, who pays,
// percent, breakfast tier, guests, bed type, contracted); changing only the dates keeps it.
let singlePriceOverride = null;   // { value, key }
const SINGLE_EDITED_PRICE_NOTE = 'Edited price, same for every night. Clear the box to use the default again.';

function singlePriceKey() {
    const poolVilla = typeof isPoolVillaActive === 'function' && isPoolVillaActive();   // its rate has no breakfast tier
    const bfPersons = !poolVilla && $('#includeBreakfast').is(':checked')
        ? Math.min(2, (parseInt($('#breakfastAdultQty').val(), 10) || 0) + (parseInt($('#breakfastKidQty').val(), 10) || 0))
        : 0;
    return [
        $('#addroom').val() || '',
        $('#bookingRoute').val() || '',
        $('input[name="agencyPayer"]:checked').val() || '',
        $('#percentageRateInput').val() || '',
        bfPersons,
        poolVilla ? ($('#maxOccupants').val() || '') : '',
        $('#directReservationFlag').val() === 'true' ? (window.selectedBedCount || '') : '',
        $('#includeContractedRate').is(':checked') ? 1 : 0
    ].join('|');
}

// Manual Price: only what staff type is the price (0 until typed). A room / date change must not bring back a Room Rates price.
let manualPriceTyped = 0;
document.addEventListener('hidden.bs.modal', (e) => { if (e.target && e.target.id === 'modal-addbooking') manualPriceTyped = 0; });

function activeSinglePrice() {
    if (singlePriceOverride && singlePriceOverride.key !== singlePriceKey()) singlePriceOverride = null;
    return singlePriceOverride ? singlePriceOverride.value : null;
}

$(document)
    .off('.priceOverride')
    .on('input.priceOverride', '#price', function () {
        const value = parseFloat(String($(this).val() || '').replace(/[^\d.]/g, ''));
        singlePriceOverride = Number.isFinite(value) ? { value, key: singlePriceKey() } : null;
        if (singlePriceOverride) $('#priceRateNote').text(SINGLE_EDITED_PRICE_NOTE);
        computeTotal();
    })
    .on('change.priceOverride', '#price', function () {
        // an emptied box goes back to the default price
        if (String($(this).val() || '').trim() !== '') return;
        singlePriceOverride = null;
        if (typeof window._updateSeasonalPrice === 'function') window._updateSeasonalPrice();
        computeTotal();
    });
document.addEventListener('hidden.bs.modal', (e) => {
    if (e.target && e.target.id === 'modal-addbooking') { singlePriceOverride = null; nightPriceOverride = null; }   // never carried into the next booking
});

// Prices staff typed in the weekday / weekend box: { key, prices: { 'peak|weekend': 7600 } }. Like the single price,
// they are dropped when something that sets the price changes; changing only the dates keeps them.
let nightPriceOverride = null;

function activeNightPrices() {
    if (nightPriceOverride && nightPriceOverride.key !== singlePriceKey()) nightPriceOverride = null;
    return nightPriceOverride ? nightPriceOverride.prices : null;
}

// The price of every night of the stay, and one row per kind of night (weekday / weekend, and season when it changes).
function priceEachNight(breakdown, fromRates, typed) {
    const edited = typed === null ? activeNightPrices() : null;
    const less = $('#includeContractedRate').is(':checked') ? CONTRACTED_RATE_PER_NIGHT : 0;
    const rows = new Map();
    const prices = (breakdown.nights || []).map((night) => {
        const key = night.season + '|' + night.type;
        const rate = fromRates(night);
        const price = typed !== null ? typed
            : edited && edited[key] !== undefined ? edited[key]
            : Math.max(0, rate - less);
        const row = rows.get(key) || { key, season: night.season, type: night.type, price, nights: 0, dates: [] };
        row.nights += 1;
        row.dates.push(night.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', ''));
        rows.set(key, row);
        return price;
    });
    // weekdays first, the check-in season before the other one
    const order = (row) => (row.season === breakdown.refSeason ? 0 : 2) + (row.type === 'weekend' ? 1 : 0);
    return { prices, rows: Array.from(rows.values()).sort((a, b) => order(a) - order(b)), edited: !!edited && Object.keys(edited).length > 0 };
}

// The box shows only when the stay has a weekend night; a weekday-only stay keeps the one Rate / Per Night.
function renderNightRates(details) {
    const $box = $('#nightRateBox');
    if (!$box.length) return false;
    const show = !!(details.breakdown && details.breakdown.weekend > 0 && details.nightRows && details.nightRows.length);
    $('#divprice').toggleClass('has-night-rates', show);
    $box.toggle(show);
    if (!show) return false;
    const crossing = new Set(details.nightRows.map((row) => row.season)).size > 1;
    const $rows = $('#nightRateRows');
    const shape = details.nightRows.map((row) => row.key).join(',');
    if ($rows.data('shape') !== shape) {
        $rows.data('shape', shape).html(details.nightRows.map((row) => `<div class="nr-row" data-key="${row.key}">
              <label></label>
              <div class="nr-dates"></div>
              <input type="text" class="form-control" inputmode="decimal" autocomplete="off" title="Default price from Room Rates. Type to change it.">
            </div>`).join(''));
    }
    details.nightRows.forEach((row) => {
        const $row = $rows.find(`.nr-row[data-key="${row.key}"]`);
        const season = crossing ? (row.season === 'peak' ? ' · Peak' : ' · Lean') : '';
        $row.find('label').text(`${row.type === 'weekend' ? 'Weekend (Fri–Sun)' : 'Weekday (Mon–Thu)'}${season} × ${row.nights} night${row.nights === 1 ? '' : 's'}`);
        // which dates these are (a long stay lists the first ones; hovering shows them all)
        const shown = row.dates.length > 8 ? row.dates.slice(0, 7).concat(`+${row.dates.length - 7} more`) : row.dates;
        $row.find('.nr-dates').text(shown.join(', ')).attr('title', row.dates.join(', '));
        const input = $row.find('input')[0];
        if (document.activeElement !== input) input.value = Math.round(row.price * 100) / 100 ? (Math.round(row.price * 100) / 100).toLocaleString('en-US') : '';
    });
    $('#nightRateTotal').text('₱' + details.roomCharges.toLocaleString('en-US', { maximumFractionDigits: 2 }));
    $('#nightRateNote').text(details.edited ? 'Edited price. The total uses what is typed here.' : $('#priceRateNote').text());
    $('#nightRateReset').toggle(!!details.edited);
    return true;
}

// typing in the weekday / weekend box
$(document)
    .off('.nightRates')
    .on('input.nightRates', '#nightRateRows input', function () {
        const key = $(this).closest('.nr-row').data('key');
        const value = parseFloat(String($(this).val() || '').replace(/[^\d.]/g, ''));
        // a single typed price becomes the starting price of every row
        if (singlePriceOverride) {
            const prices = {};
            $('#nightRateRows .nr-row').each(function () { prices[$(this).data('key')] = singlePriceOverride.value; });
            nightPriceOverride = { key: singlePriceKey(), prices };
            singlePriceOverride = null;
        }
        const prices = Object.assign({}, activeNightPrices());
        if (Number.isFinite(value)) prices[key] = value; else delete prices[key];
        nightPriceOverride = { key: singlePriceKey(), prices };
        computeTotal();
    })
    .on('change.nightRates', '#nightRateRows input', function () { computeTotal(); })
    .on('click.nightRates', '#nightRateReset', function (event) {
        event.preventDefault();
        nightPriceOverride = null;
        singlePriceOverride = null;
        if (typeof window._updateSeasonalPrice === 'function') window._updateSeasonalPrice();
        computeTotal();
    });

function getRoomRateDetails() {
    const nights = getStayNights();
    const breakdown = countNightBreakdown();

    const typed = activeSinglePrice();
    if (typed !== null) {
        const same = priceEachNight(breakdown, () => typed, typed);
        return {
            nightPrices: same.prices,
            nightRows: same.rows,
            roomRate: typed,
            roomCharges: typed * nights,
            nights,
            breakdown,
            weekendEnabled: false,
            seasonCrossing: false,
            weekdayRate: typed,
            weekendRate: typed,
            edited: true
        };
    }

    // Each night bills at its own room_rates amount: Mon-Thu = weekday rate,
    // Fri-Sun = weekend rate, AND its own season's rate (Lean vs Peak).
    // #weekdayRate/#weekendRate hold the check-in night's season (the
    // "reference" rate shown in the UI); #otherSeasonWeekdayRate/
    // #otherSeasonWeekendRate hold whichever season ISN'T the reference one,
    // only actually used when the stay crosses a season boundary. Falls back
    // to the single base rate if the split rates aren't populated yet.
    const base = parseMoney($('#baseprice').val());
    const weekdayRate = parseMoney($('#weekdayRate').val()) || base;
    const weekendRate = parseMoney($('#weekendRate').val()) || weekdayRate;
    const otherWeekdayRate = parseMoney($('#otherSeasonWeekdayRate').val()) || weekdayRate;
    const otherWeekendRate = parseMoney($('#otherSeasonWeekendRate').val()) || weekendRate;

    const refIsPeak = breakdown.refSeason === 'peak';
    const refWeekdayNights = refIsPeak ? breakdown.peakWeekday : breakdown.leanWeekday;
    const refWeekendNights = refIsPeak ? breakdown.peakWeekend : breakdown.leanWeekend;
    const otherWeekdayNights = refIsPeak ? breakdown.leanWeekday : breakdown.peakWeekday;
    const otherWeekendNights = refIsPeak ? breakdown.leanWeekend : breakdown.peakWeekend;

    let roomCharges = (weekdayRate * refWeekdayNights) + (weekendRate * refWeekendNights)
        + (otherWeekdayRate * otherWeekdayNights) + (otherWeekendRate * otherWeekendNights);

    const each = priceEachNight(breakdown, (night) => (night.season === breakdown.refSeason
        ? (night.type === 'weekend' ? weekendRate : weekdayRate)
        : (night.type === 'weekend' ? otherWeekendRate : otherWeekdayRate)), null);
    // typed in the box: the total is exactly those prices (the contracted deduction is already in them)
    if (each.edited) roomCharges = each.prices.reduce((sum, price) => sum + price, 0);
    const avgRate = nights > 0 ? roomCharges / nights : weekdayRate;

    return {
        nightPrices: each.prices,
        nightRows: each.rows,
        edited: each.edited,
        roomRate: avgRate,
        roomCharges,
        nights,
        breakdown,
        weekendEnabled: breakdown.weekend > 0 && weekendRate !== weekdayRate,
        seasonCrossing: otherWeekdayNights > 0 || otherWeekendNights > 0,
        weekdayRate,
        weekendRate
    };
}
window.getRoomRateDetails = getRoomRateDetails;

function toggleChannelBookingIdFields(isBookingChannel) {
    $('#channelBookingIdWrapper').toggle(!!isBookingChannel);
    if (!isBookingChannel) {
        $('#channelBookingId').val('');
    }
}

function togglePercentageRateFields(isPercentage) {
    $('#percentageRateWrapper').toggle(!!isPercentage);
    if (!isPercentage) {
        $('#percentageRateInput').val('');
    }
}

function toggleAgencyFields(isAgency) {
    $('#agencySelectWrapper').toggle(isAgency);
    if (isAgency) {
        fetch('/booking/get-agency')
            .then(res => res.json())
            .then(data => {
                const agencySelect = $('#agencySelect');
                agencySelect.empty().append(`<option value="" disabled selected>Select Agency</option>`);
                data.forEach(a => {
                    agencySelect.append(`<option value="${a.IDNo}">${a.NAME}</option>`);
                });
            });
        $('input[name="agencyPayer"][value="agency"]').prop('checked', true);
        updateAgencyPayerHint();
    } else {
        $('#agencySelect').val('');
        $('input[name="agencyPayer"][value="agency"]').prop('checked', true);
        updateAgencyPayerHint();
    }
}

function handleBookingRouteDependentFields(routeValue) {
    const value = routeValue || $('#bookingRoute').val();
    toggleAgencyFields(value === 'agency');
    toggleChannelBookingIdFields(value === 'booking-channel');
    togglePercentageRateFields(value === 'percentage');
}

// Additional Discount - Per Night / Manual Price modes, mirroring the
// Room Reservation Details (general details) modal's Discount section
// (public/js/dashboard/room-menu_data.js toggleDiscountInput /
// applyManualDiscount). Drives the existing #includeDiscount/#discountAmount
// fields computeTotal()/booking_submit.js already read, so nothing else
// needs to change to have the discount flow into the total/balance and the
// create-booking payload.
function addBookingDiscountNights() {
    return Math.max(1, parseInt($('#diffindays').val(), 10) || 1);
}

function toggleAddBookingDiscountInput(mode) {
    mode = mode === 'manual' ? 'manual' : 'pernight';
    const input = $('#addBookingDiscountInput');
    const remarks = $('#addBookingDiscountRemarksInput');
    const applyBtn = $('#addBookingDiscountApplyBtn');
    const hint = $('#addBookingDiscountHint');
    const perNightBtn = $('#addBookingDiscountPerNightBtn');
    const manualBtn = $('#addBookingDiscountManualBtn');
    if (!input.length) return;

    const isOpen = input.css('display') === 'block';
    const currentMode = input.attr('data-mode') || 'pernight';

    if (isOpen && currentMode === mode) {
        input.hide();
        remarks.hide();
        applyBtn.hide();
        hint.hide();
        perNightBtn.removeClass('discount-mode-active');
        manualBtn.removeClass('discount-mode-active');
        return;
    }

    input.attr('data-mode', mode);
    input.attr('placeholder', mode === 'pernight' ? 'Amount / night' : 'Amount');
    input.show();
    remarks.show();
    applyBtn.show();
    hint.toggle(mode === 'pernight');
    perNightBtn.toggleClass('discount-mode-active', mode === 'pernight');
    manualBtn.toggleClass('discount-mode-active', mode === 'manual');
    setTimeout(() => input.trigger('focus'), 0);
}

function applyAddBookingDiscount() {
    const amount = parseMoney($('#addBookingDiscountInput').val());
    if (!(amount > 0)) {
        if (typeof toastWarning === 'function') {
            toastWarning('Validation', 'Please enter a valid discount amount.');
        } else {
            alert('Please enter a valid discount amount.');
        }
        return;
    }
    const mode = $('#addBookingDiscountInput').attr('data-mode') || 'pernight';
    let finalAmount = amount;
    let finalRemarks = $('#addBookingDiscountRemarksInput').val() || '';

    if (mode === 'pernight') {
        const nights = addBookingDiscountNights();
        finalAmount = Math.round(amount * nights * 100) / 100;
        const tag = `₱${amount.toLocaleString('en-US')}/night × ${nights} night${nights > 1 ? 's' : ''}`;
        finalRemarks = finalRemarks ? `${tag} — ${finalRemarks}` : tag;
    }

    $('#includeDiscount').prop('checked', true).trigger('change');
    $('#discountAmount').val(finalAmount.toFixed(2)).trigger('input');
    $('#discountRemarks').val(finalRemarks);

    $('#addBookingDiscountRowAmount').text(`-₱${finalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`);
    $('#addBookingDiscountRowRemarks').text(finalRemarks);
    $('#addBookingDiscountRow').show();
    $('#addBookingDiscountRemoveBtn').show();

    if (typeof toastSuccess === 'function') {
        toastSuccess('Discount applied', `-₱${finalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`);
    }
}

function removeAddBookingDiscount() {
    $('#includeDiscount').prop('checked', false).trigger('change');
    $('#discountAmount').val('0').trigger('input');
    $('#discountRemarks').val('');
    $('#addBookingDiscountInput').val('');
    $('#addBookingDiscountRemarksInput').val('');
    $('#addBookingDiscountRow').hide();
    $('#addBookingDiscountRemoveBtn').hide();
}

function resetAddBookingDiscountUI() {
    $('#includeDiscount').prop('checked', false);
    $('#discountAmount').val('0');
    $('#discountRemarks').val('');
    $('#addBookingDiscountInput').val('').attr('data-mode', 'pernight').hide();
    $('#addBookingDiscountRemarksInput').val('').hide();
    $('#addBookingDiscountApplyBtn').hide();
    $('#addBookingDiscountRemoveBtn').hide();
    $('#addBookingDiscountHint').hide();
    $('#addBookingDiscountPerNightBtn, #addBookingDiscountManualBtn').removeClass('discount-mode-active');
    $('#addBookingDiscountRow').hide();
    $('#addBookingDiscountRowAmount').text('-₱0.00');
    $('#addBookingDiscountRowRemarks').text('');
}

function refreshSeasonalPrice() {
    if (typeof window._updateSeasonalPrice === 'function') {
        window._updateSeasonalPrice();
    }
}

function updateAgencyPayerHint() {
    const payer = $('input[name="agencyPayer"]:checked').val();
    const hint = payer === 'guest' ? 'Regular Rate' : 'Agency Rate';
    $('#agencyPayerRateHint').text(hint);
}

// Function to generate voucher number
function generateVoucherNo() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = (now.getMonth() + 1).toString().padStart(2, '0');
    const dd = now.getDate().toString().padStart(2, '0');
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${yyyy}${mm}${dd}${rand}`;
}

// Function to toggle breakfast total display
function toggleBreakfastTotalDisplay() {
    const adultQty = parseInt($('#breakfastAdultQty').val()) || 0;
    const adultUnit = parseFloat($('#breakfastAdultPrice').val()) || 0;
    const adultTotal = adultQty * adultUnit;

    const kidQty = parseInt($('#breakfastKidQty').val()) || 0;
    const kidUnit = parseFloat($('#breakfastKidPrice').val()) || 0;
    const kidTotal = kidQty * kidUnit;

    // Always keep price inputs visible for manual editing
    // Only show total when BOTH qty AND price are entered
    if (adultQty > 0 && adultUnit > 0) {
        $('#breakfastAdultTotal')
            .css('display', 'block')
            .val(`${adultTotal.toFixed(2)}`);
    } else {
        $('#breakfastAdultTotal').css('display', 'none').val('');
    }

    if (kidQty > 0 && kidUnit > 0) {
        $('#breakfastKidTotal')
            .css('display', 'block')
            .val(`${kidTotal.toFixed(2)}`);
    } else {
        $('#breakfastKidTotal').css('display', 'none').val('');
    }
}

// The ONE way the stay dates are put into Add Booking: the date picker here AND a drag on the Calendar
// (public/js/calendar/calendar_modals.js, populateBookingModal) both call it, so a booking made either way gets the same
// nights, "(N night/s)" text, weekend-rate choice, total and Long-Term Stay check.
function applyAddBookingStayDates(startDate, endDate) {
    const startDay = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const endDay = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
    const diffInDays = Math.max(Math.round((endDay - startDay) / (1000 * 3600 * 24)), 1);
    const fmt = (d) => (typeof flatpickr !== 'undefined' && flatpickr.formatDate)
        ? flatpickr.formatDate(d, 'M d, Y')
        : d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });

    window._addBookingSelectedDates = [startDay, endDay];
    $('#diffindays').val(diffInDays);
    $('#daterange').val(`${fmt(startDay)} to ${fmt(endDay)} (${diffInDays} night/s)`);

    updateWeekendPriceUI();
    computeTotal();
    syncLongTermStayCheckbox();
}
window.applyAddBookingStayDates = applyAddBookingStayDates;

// Function to initialize or re-initialize flatpickr
function initializeFlatpickr() {
    if (flatpickrInstance) {
        flatpickrInstance.destroy();
    }

    flatpickrInstance = flatpickr("#daterange", {
        mode: "range",
        dateFormat: "M d, Y",
        minDate: window.earliestBookingDay(),   // one hotel day back can still be booked
        disable: unavailableDates.map(range => ({
            from: range.start,
            to: range.end
        })),
        onClose: function(selectedDates) {
            if (selectedDates.length === 2) {
                applyAddBookingStayDates(selectedDates[0], selectedDates[1]);
            }
        }
    });
}

// Function to display consecutive rooms
function displayConsecutiveRooms(blocks) {
    // Always show the containers and reset the list
    $('#consecutiveResultsContainer').show();
    $('#availableRoomsBlock').show();
    $('#consecutiveRoomsList').show().empty();

    if (blocks.length === 0) {
        $('#consecutiveRoomsList').html('<p class="text-danger">No consecutive rooms available for these dates.</p>');
    } else {
        let html = '<div class="room-list-container">';
        // Store the full block data for later use
        window._groupBlocks = blocks;
        blocks.forEach(function(block, idx) {
            let roomNumbers = block.map(r => r.ROOM_NUMBER).join(', ');
            let roomIds = block.map(r => r.IDNo).join(',');
            html += `
                <div class="room-option">
                    <label>
                        <input type="radio" name="selectedBlock" value="${roomIds}" data-block-idx="${idx}" class="room-selection">
                          <span class="room-numbers">${roomNumbers}</span>
                    </label>
                </div>
            `;
        });
        html += '</div>';
        $('#consecutiveRoomsList').html(html).show();

        // Event listener para sa pag-update ng selected values
        $('.room-selection').change(function () {
            let selectedBlockIndex = $(this).data('block-idx');
            let block = window._groupBlocks[selectedBlockIndex];
            if (block) {
                // Compute price for each room from the room_rates matrix
                // (room.ROOM_RATES). room.ROOM_PRICE / SEASONAL_PRICES are no
                // longer used - pricing lives entirely in room_rates.
                function grpRateCategory() {
                    const t = getPriceBookingType();
                    if (/^custom_\d+$/.test(String(t || ''))) return t;
                    if (t === 'agency') return 'agency';
                    if (t === 'contracted') return 'contracted';
                    if (t === 'tenant') return 'tenant';
                    if (t === 'vip') return 'vip';
                    if (t === 'employee') return 'employee';
                    if (t === 'senior' || t === 'senior_special') return 'senior_special';
                    return 'walk_in';
                }
                function grpBreakfastKey() {
                    if (!$('#includeBreakfast').is(':checked')) return 'no';
                    const persons = (parseInt($('#breakfastAdultQty').val(), 10) || 0)
                        + (parseInt($('#breakfastKidQty').val(), 10) || 0);
                    if (persons >= 2) return 'two';
                    if (persons === 1) return 'one';
                    return 'no';
                }
                function grpRateFor(room, dayRange) {
                    const cat = grpRateCategory();
                    const bf = grpBreakfastKey();
                    const m = (room.ROOM_RATES && room.ROOM_RATES[cat] && room.ROOM_RATES[cat][dayRange]) || {};
                    const val = m[bf];
                    return Number.isFinite(Number(val)) ? Number(val) : 0;
                }
                const grpBd = countNightBreakdown();
                const grpNights = grpBd.total || 1;
                let computedPrices = [];
                block.forEach(room => {
                    const weekdayRate = grpRateFor(room, 'weekday');
                    const weekendRate = grpRateFor(room, 'weekend');
                    // Blended per-night: weekday nights at the weekday rate,
                    // weekend nights (Fri-Sun) at the weekend rate.
                    const charge = (weekdayRate * grpBd.weekday) + (weekendRate * grpBd.weekend);
                    computedPrices.push(grpNights > 0 ? charge / grpNights : (weekdayRate || weekendRate || 0));
                });
                $('#selectedBlock').val(block.map(r => r.IDNo).join(','));
                $('#selectedRoomPrice').val(computedPrices.join(','));
                // --- FIX: Remove previous breakdown before adding new one ---
                $('.group-room-breakdown').remove();
                // Show breakdown
                let breakdownHtml = '<div class="group-room-breakdown"><b>Selected Room Price:</b><ul>';
                block.forEach((room, i) => {
                    breakdownHtml += `<li>Room ${room.ROOM_NUMBER}: ₱${computedPrices[i]?.toLocaleString(undefined, { minimumFractionDigits: 2 }) || '0.00'}</li>`;
                });
                breakdownHtml += '</ul></div>';
                // Place it after the container for a consistent position
                $('#consecutiveResultsContainer').append(breakdownHtml);
                // Update total
                if (typeof computeGroupTotal === 'function') computeGroupTotal();
            }
        });
    }
}

// Function to calculate total price
function calculateTotalPrice() {
    if ($('#weekendPriceToggle').is(':checked')) {
        computeTotal();
        return;
    }
    // If manual price toggle is enabled, do not recalculate
    if ($('#manualPriceToggle').is(':checked')) return;

    let basePrice = parseMoney($('#baseprice').val());
    let diffInDays = parseFloat($('#diffindays').val()) || 0;

    $('#price').val(basePrice.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }));
}

// Function to calculate late check-out fee
function calculateLateCheckoutFee() {
    const checkOutStatus = $('#checkOutStatus').val();

    if (!checkOutStatus || checkOutStatus != 1) {
        $('#lateCheckoutFee').val(0);
        $('#lateCheckoutFeeInput').val(0);
        $('#lateCheckoutFeeDisplay').hide();
        computeTotal();
        return;
    }

    $('#lateCheckoutFeeDisplay').show();
    computeTotal();
}

async function handleLateCheckoutStatusChange(previousStatus) {
    const $status = $('#checkOutStatus');
    const status = $status.val();

    if (status == 1) {
        // Hotel policy: stays of 3+ nights get late check-out for free, no
        // staff decision involved - same threshold as the existing booking's
        // "Late C/O" button (room-menu_data.js's getLateCheckoutStayNights).
        // Skips the Free/Amount prompt entirely and goes straight to ₱0.
        if (getStayNights() >= 3) {
            $('#lateCheckoutFee').val(0);
            $('#lateCheckoutFeeInput').val(0);
            $('#lateCheckoutFeeDisplay').show();
            computeTotal();
            return;
        }
        try {
            const existingFee = parseFloat($('#lateCheckoutFee').val()) || 0;
            const fee = await window.promptLateCheckoutFee({
                defaultAmount: existingFee > 0 ? existingFee : 2000
            });
            $('#lateCheckoutFee').val(fee);
            $('#lateCheckoutFeeInput').val(fee);
            $('#lateCheckoutFeeDisplay').show();
        } catch (_) {
            $status.val(previousStatus || '0');
            $('#lateCheckoutFee').val(0);
            $('#lateCheckoutFeeInput').val(0);
            $('#lateCheckoutFeeDisplay').hide();
        }
    } else {
        $('#lateCheckoutFee').val(0);
        $('#lateCheckoutFeeInput').val(0);
        $('#lateCheckoutFeeDisplay').hide();
    }

    computeTotal();
}

// Function to format paid amount to 2 decimal places
function formatPaidAmount(input) {
    const value = parseFloat(input.value) || 0;
    input.value = value.toFixed(2);
    // Sync with hidden field
    $('#paidAmountHidden').val(value.toFixed(2));
}

// Function to compute total booking cost dynamically
// Breakfast above the number that the rate already includes (2 in a room, 5 in a Pool Villa = its 5 guests): each person above it is an extra
// breakfast with a price of its own.
function includedBreakfast() { return (typeof isPoolVillaActive === 'function' && isPoolVillaActive()) ? 5 : 2; }
function getSingleExtraBreakfast() {
    const on = $('#includeBreakfast').is(':checked');
    const pax = on ? (parseInt($('#breakfastAdultQty').val(), 10) || 0) : 0;
    const included = includedBreakfast();
    const qty = Math.max(0, pax - included);
    // the kids are part of the extras (never more than the extras there are); the rest are adults
    let kidQty = Math.max(0, parseInt($('#extraBfSingleKidQty').val(), 10) || 0);
    if (kidQty > qty) {
        kidQty = qty;
        if ($('#extraBfSingleKidQty').val() !== String(kidQty)) $('#extraBfSingleKidQty').val(kidQty);
    }
    const adultQty = qty - kidQty;
    const adultPrice = qty > 0 ? parseMoney($('#extraBfSinglePrice').val()) : 0;
    const kidPrice = qty > 0 ? parseMoney($('#extraBfSingleKidPrice').val()) : 0;
    const $wrap = $('#extraBfSingleWrap');
    $wrap.toggle(qty > 0);
    if (qty > 0) {
        $('#extraBfSingleLabel').text(qty + ' extra breakfast (above ' + included + ')');
        const $ad = $('#extraBfSingleAdultQty');   // a box like the kid one: both can be changed, the two always add up to the extras
        if (!($ad.is(':focus') && $ad.val() === '')) $ad.val(adultQty);
        $ad.attr('max', qty);
        $('#extraBfSingleKidQty').attr('max', qty);
    }
    // charged every night: persons x price of one x nights
    const nights = getStayNights();
    const adultTotal = adultQty * adultPrice * nights, kidTotal = kidQty * kidPrice * nights;
    const peso = (n) => '₱' + n.toLocaleString('en-US');
    const parts = [[adultQty, adultPrice, 'adult'], [kidQty, kidPrice, 'kid']].filter((p) => p[0] > 0)
        .map((p) => `${p[0]} ${p[2]} × ${peso(p[1])}`);
    $('#extraBfSingleHint').text(qty > 0
        ? `${parts.join(' + ')}, × ${nights} night${nights === 1 ? '' : 's'} = ${peso(adultTotal + kidTotal)}` : '');
    return {
        pax: pax, qty: qty, nights: nights,
        adultQty: adultQty, adultPrice: adultPrice, kidQty: kidQty, kidPrice: kidPrice,
        adultTotal: adultTotal, kidTotal: kidTotal,
        total: adultTotal + kidTotal
    };
}

function computeTotal() {
    // Only update if NOT group booking
    if ($('#groupBookingCheckbox').is(':checked')) return;

    const rateDetails = getRoomRateDetails();
    // Contracted Rate: flat -₱200/night off the resolved room rate, applied
    // before anything below reads roomRate/roomCharges so the reduction
    // flows into the on-screen total AND the #baseprice/#price fields that
    // get submitted as this booking's per-night rate.
    // (a price staff typed is already the final one)
    if ($('#includeContractedRate').is(':checked') && !rateDetails.edited) {
        rateDetails.roomRate = Math.max(0, rateDetails.roomRate - CONTRACTED_RATE_PER_NIGHT);
        rateDetails.roomCharges = rateDetails.roomRate * rateDetails.nights;
    }
    const roomRate = rateDetails.roomRate;
    const nights = rateDetails.nights;
    $('#diffindays').val(nights);
    // Keep the submitted per-night rate in sync even when the weekend-split
    // breakdown UI isn't shown (that branch below only updates these two
    // fields when weekendEnabled is true).
    $('#baseprice').val(roomRate.toFixed(2));
    const typingPrice = document.activeElement && document.activeElement.id === 'price';   // never rewrite the box while staff type in it
    if (!typingPrice) $('#price').val(Math.round(roomRate).toLocaleString('en-US'));

    const boxShown = renderNightRates(rateDetails);
    const bd = rateDetails.breakdown || { weekday: 0, weekend: 0 };
    const peso = (n) => '₱' + Math.round(n).toLocaleString('en-US');
    const $rbc = $('#rateBreakdownNote');
    const totalNights = bd.weekday + bd.weekend;

    if (totalNights > 0 && (rateDetails.roomCharges > 0) && !(boxShown && (rateDetails.edited || !currentDiscountCat()))) {
        if (rateDetails.weekendEnabled) {
            // Different amounts per night - store the blended average so the
            // server's price x nights matches this breakdown.
            $('#baseprice').val(roomRate.toFixed(2));
            if (!typingPrice) $('#price').val(Math.round(roomRate).toLocaleString('en-US'));
        }
        const wd = rateDetails.weekdayRate;
        const we = rateDetails.weekendRate;
        const discCat = currentDiscountCat();
        const wiWd = parseMoney($('#walkinWeekdayRate').val()) || wd;
        const wiWe = parseMoney($('#walkinWeekendRate').val()) || we;
        const dWd = Math.max(0, wiWd - wd);   // per-night discount, weekday
        const dWe = Math.max(0, wiWe - we);   // per-night discount, weekend
        const hasDiscount = !rateDetails.edited && !!discCat && (dWd > 0 || dWe > 0);
        const pct = hasDiscount ? RATE_DISCOUNT_PCT[discCat] : 0;
        const label = hasDiscount ? RATE_CAT_LABEL[discCat] : '';

        // Rate/Night cell - net rate, with the pre-discount rate struck through
        // beside it when a %-off category is active.
        const rateCell = (net, was) => (hasDiscount && was > net)
            ? `<span class="rbc-was">${peso(was)}</span> ${peso(net)}`
            : peso(net);
        const discCell = (d) => d > 0 ? `<span class="rbc-disc-amt">&minus;${peso(d)}</span>` : '&mdash;';

        let body = '';
        let n = 1;
        const row = (desc, dPerNight, net, was, nightCount, sub) => hasDiscount
            ? `<tr><td>${n++}</td><td class="rbc-desc">${desc}</td><td>${discCell(dPerNight)}</td><td>${rateCell(net, was)}</td><td class="rbc-n">${nightCount}</td><td>${peso(sub)}</td></tr>`
            : `<tr><td>${n++}</td><td class="rbc-desc">${desc}</td><td>${peso(net)}</td><td class="rbc-n">${nightCount}</td><td>${peso(sub)}</td></tr>`;

        if (bd.weekday > 0) body += row('Weekday night <span class="rbc-dim">(Mon&ndash;Thu)</span>', dWd, wd, wiWd, bd.weekday, wd * bd.weekday);
        if (bd.weekend > 0) body += row('Weekend night <span class="rbc-dim">(Fri&ndash;Sun)</span>', dWe, we, wiWe, bd.weekend, we * bd.weekend);

        const discTotal = (dWd * bd.weekday) + (dWe * bd.weekend);
        const footSpan = hasDiscount ? 5 : 4;
        const headSub = hasDiscount
            ? ` &nbsp;·&nbsp; <span class="rbc-head-tag">${label} &minus;${pct}%</span>`
            : '';
        const thead = hasDiscount
            ? `<tr><th>#</th><th class="rbc-desc">Description</th><th>Discount / Per Night</th><th>Rate / Per Night</th><th class="rbc-n">Nights</th><th>Subtotal</th></tr>`
            : `<tr><th>#</th><th class="rbc-desc">Description</th><th>Rate / Per Night</th><th class="rbc-n">Nights</th><th>Subtotal</th></tr>`;

        let foot = '';
        if (hasDiscount) {
            const dParts = [];
            if (bd.weekday > 0 && dWd > 0) dParts.push(`${bd.weekday} &times; &minus;${peso(dWd)}`);
            if (bd.weekend > 0 && dWe > 0) dParts.push(`${bd.weekend} &times; &minus;${peso(dWe)}`);
            foot += `<tr class="rbc-foot-disc"><td colspan="${footSpan}">Total discount`
                 + (dParts.length ? ` <span class="rbc-dim">(${dParts.join(' &nbsp;+&nbsp; ')})</span>` : ``)
                 + `</td><td>&minus;${peso(discTotal)}</td></tr>`;
        }
        foot += `<tr class="rbc-foot-total"><td colspan="${footSpan}">Room total <span class="rbc-dim">(${totalNights} night${totalNights > 1 ? 's' : ''})</span></td><td>${peso(rateDetails.roomCharges)}</td></tr>`;
        if (rateDetails.weekendEnabled || hasDiscount) {
            foot += `<tr class="rbc-foot-avg"><td colspan="${footSpan}">Average / night</td><td>${peso(roomRate)}</td></tr>`;
        }

        $rbc.html(
            `<div class="rbc-head">🧾 Nightly Rate Breakdown${headSub}</div>`
            + `<table class="rbc-table">`
            +   `<thead>${thead}</thead>`
            +   `<tbody>${body}</tbody>`
            +   `<tfoot>${foot}</tfoot>`
            + `</table>`
        ).show();
    } else {
        $rbc.empty().hide();
    }

    const adultQty = parseInt($('#breakfastAdultQty').val()) || 0;
    const adultPrice = parseMoney($('#breakfastAdultPrice').val());
    const kidQty = parseInt($('#breakfastKidQty').val()) || 0;
    const kidPrice = parseMoney($('#breakfastKidPrice').val());

    const pickupChecked = $('#includePickup').prop('checked');
    const dropoffChecked = $('#includeDropoff').prop('checked');

    const pickupPrice = pickupChecked ? parseMoney($('#pickupPrice').val()) : 0;
    const dropoffPrice = dropoffChecked ? parseMoney($('#dropoffPrice').val()) : 0;
    const extraBfTotal = getSingleExtraBreakfast().total;
    // Extra bed: beds x price of one bed for one night x nights
    const extraBedBeds = $('#includeExtraBed').prop('checked') ? Math.max(0, parseInt($('#extraBedQty').val(), 10) || 0) : 0;
    const extraBedRate = parseMoney($('#extraBedPrice').val());
    const extraBedNights = getStayNights();
    const extraBedTotal = extraBedBeds * extraBedRate * extraBedNights;
    // nothing priced is shown until staff type a price: the room rate alone applies
    $('#extraBedHint').text(!extraBedBeds ? '' : !extraBedRate ? 'No price entered: only the room rate is charged.'
        : `${extraBedBeds} bed${extraBedBeds === 1 ? '' : 's'} × ₱${extraBedRate.toLocaleString('en-US')} × ${extraBedNights} night${extraBedNights === 1 ? '' : 's'} = ₱${extraBedTotal.toLocaleString('en-US')}`);

    // Reservation Fee and Discount
    const reservationFeeChecked = $('#includeReservationFee').prop('checked');
    const reservationFeeAmount = reservationFeeChecked ? parseMoney($('#reservationFeeAmount').val()) : 0;
    
    // Senior/PWD Discount (percentage-based)
    const seniorPwdDiscountChecked = $('#includeSeniorPwdDiscount').prop('checked');
    let seniorPwdDiscountAmount = 0;
    
    // Get late check-out fee
    const lateCheckoutFee = parseMoney($('#lateCheckoutFee').val());

    // Calculate room charges only (for Senior/PWD discount)
    const roomCharges = rateDetails.roomCharges;

    // Calculate subtotal (charges) - before discounts
    const subtotal = roomCharges + (adultQty * adultPrice) + (kidQty * kidPrice) + pickupPrice + dropoffPrice + extraBfTotal + extraBedTotal + lateCheckoutFee;
    
    // Calculate Senior/PWD discount (percentage of ROOM CHARGES ONLY, not services)
    if (seniorPwdDiscountChecked && roomCharges > 0) {
        let discountPercent = parseFloat($('#seniorPwdDiscountPercent').val()) || 20; // Default to 20%
        // Enforce maximum of 100%
        if (discountPercent > 100) {
            discountPercent = 100;
            $('#seniorPwdDiscountPercent').val(100);
        }
        if (discountPercent < 0) {
            discountPercent = 0;
            $('#seniorPwdDiscountPercent').val(0);
        }
        const discountDecimal = discountPercent / 100; // Convert percentage to decimal
        seniorPwdDiscountAmount = roomCharges * discountDecimal; // Apply only to room charges
        $('#seniorPwdDiscount').val(seniorPwdDiscountAmount.toFixed(2));
        $('#seniorPwdDiscountAmount').val('₱' + seniorPwdDiscountAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
        $('#seniorPwdDiscountDisplay').show();
        
        // If Senior/PWD discount is 100%, automatically disable Additional Discount
        if (discountPercent >= 100) {
            $('#includeDiscount').prop('checked', false);
            $('#discountWrapper').hide();
            $('#discountAmount').val('0');
        }
    } else {
        $('#seniorPwdDiscount').val(0);
        $('#seniorPwdDiscountAmount').val('');
        $('#seniorPwdDiscountDisplay').hide();
    }
    
    const discountChecked = $('#includeDiscount').prop('checked');
    const discountAmount = discountChecked ? parseMoney($('#discountAmount').val()) : 0;
    
    // Calculate final balance (subtotal - senior/pwd discount - reservation fee - additional discount)
    let finalBalance = subtotal - seniorPwdDiscountAmount - reservationFeeAmount - discountAmount;
    
  // Get paid amount and validate it doesn't exceed total
  let paidAmount = parseMoney($('#paidAmount').val());
  
  // Check if this is a direct reservation / unassigned-room scenario
  // (flag coming from navbar + case where subtotal is 0 / no room rate yet)
  const isDirectReservation = $('#directReservationFlag').val() === 'true' || subtotal === 0;
  
  // Ensure finalBalance is not negative
  if (finalBalance < 0) {
      finalBalance = 0;
  }
  
  // Paid Amount starts at 0 and is never filled in by itself: staff type what the guest pays
  // (the full amount or part of it); it only follows the total down when it would exceed it.
  
  // Prevent paid amount from exceeding total and ensure it's not negative
  if (!isDirectReservation) {
      if (paidAmount > finalBalance) {
          paidAmount = finalBalance;
          $('#paidAmount').val(fmtMoneyInput(paidAmount));
          $('#paidAmountHidden').val(paidAmount.toFixed(2));
      }
      // Ensure paid amount is not negative
      if (paidAmount < 0) {
          paidAmount = 0;
          $('#paidAmount').val('0.00');
          $('#paidAmountHidden').val('0.00');
      }
  }
  
  // Update paid amount display
  $('#computedPaidAmount').html('<b>' + paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
  
  // Calculate balance (total - paid amount)
  const balance = finalBalance - paidAmount;
    
    // Determine payment status
    let paymentStatus;
    if (paidAmount <= 0) {
        paymentStatus = 'unpaid';
    } else if (paidAmount >= finalBalance) {
        paymentStatus = 'paid';
    } else {
        paymentStatus = 'partial';
    }
    
    // If this is a direct reservation with no charges yet, always treat as UNPAID
    // even if may paidAmount (considered as future credit when room is assigned).
    if (isDirectReservation && subtotal === 0) {
        paymentStatus = 'unpaid';
    }

    // Update payment status display
    $('#paymentStatus').val(paymentStatus);
    
    // Update payment status styling with CSS classes
    $('#paymentStatus').removeClass('status-paid status-partial status-unpaid');
    if (paymentStatus === 'paid') {
        $('#paymentStatus').addClass('status-paid');
    } else if (paymentStatus === 'partial') {
        $('#paymentStatus').addClass('status-partial');
    } else {
        $('#paymentStatus').addClass('status-unpaid');
    }
    
    // For direct reservations with no room/charges, show reservation fee as credit
    if (isDirectReservation && subtotal === 0) {
      // If no charges but has reservation fee, show it as credit
      if (reservationFeeAmount > 0) {
        $('#computedTotal').html('<b>0.00</b>');
        $('#creditAmount').html(reservationFeeAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }));
        $('#creditDisplay').show();
        // Balance is same as total when total is 0
        $('#computedBalance').html('<b>' + balance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
        // Update paid amount display
        $('#computedPaidAmount').html('<b>' + paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
        return;
      }
    }
    
    // Show final balance and handle credit display
    if (finalBalance < 0) {
      // Show total as 0.00 and credit below
      $('#computedTotal').html('<b>0.00</b>');
      $('#creditAmount').html(Math.abs(finalBalance).toLocaleString(undefined, { minimumFractionDigits: 2 }));
      $('#creditDisplay').show();
      // Balance is same as total when total is negative
      $('#computedBalance').html('<b>' + balance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
      // Update paid amount display
      $('#computedPaidAmount').html('<b>' + paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
    } else {
      // Show normal total and hide credit
      $('#computedTotal').html('<b>' + finalBalance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
      $('#creditDisplay').hide();
      // Show balance (total - paid amount)
      $('#computedBalance').html('<b>' + balance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
      // Update paid amount display
      $('#computedPaidAmount').html('<b>' + paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
    }
}
window.computeTotal = computeTotal;

// Function to compute group total
function computeGroupTotal() {
    if (!$('#groupBookingCheckbox').is(':checked')) return;
    const pricesStr = $('#selectedRoomPrice').val();
    if (!pricesStr || !pricesStr.match(/[0-9]/)) {
        // If no room is selected, show 0.00
        $('#computedTotal').html('<b>0.00</b>');
        return;
    }
    const prices = pricesStr.split(',').map(p => {
        const n = parseFloat(p);
        return isNaN(n) ? 0 : n;
    });
    const nights = parseInt($('#diffindays').val()) || 1;
    const roomTotal = prices.reduce((a, b) => a + b, 0) * nights;
    // Add services
    const adultQty = parseInt($('#breakfastAdultQty').val()) || 0;
    const adultPrice = parseFloat($('#breakfastAdultPrice').val()) || 0;
    const kidQty = parseInt($('#breakfastKidQty').val()) || 0;
    const kidPrice = parseFloat($('#breakfastKidPrice').val()) || 0;
    const pickupPrice = $('#includePickup').is(':checked') ? (parseFloat($('#pickupPrice').val()) || 0) : 0;
    const dropoffPrice = $('#includeDropoff').is(':checked') ? (parseFloat($('#dropoffPrice').val()) || 0) : 0;
    
    // Reservation Fee and Discount for group booking
    const reservationFeeChecked = $('#includeReservationFee').prop('checked');
    const reservationFeeAmount = reservationFeeChecked ? parseFloat($('#reservationFeeAmount').val()) || 0 : 0;
    
    const discountChecked = $('#includeDiscount').prop('checked');
    const discountAmount = discountChecked ? parseFloat($('#discountAmount').val()) || 0 : 0;
    
    // Get late check-out fee
    const lateCheckoutFee = parseFloat($('#lateCheckoutFee').val()) || 0;

    // Calculate subtotal (charges)
    const subtotal = roomTotal + (adultQty * adultPrice) + (kidQty * kidPrice) + pickupPrice + dropoffPrice + lateCheckoutFee;
    
    // Calculate final balance
    let finalBalance = subtotal - reservationFeeAmount - discountAmount;
    
    // Get paid amount
    const paidAmount = parseMoney($('#paidAmount').val());
    
    // Calculate balance (total - paid amount)
    const balance = finalBalance - paidAmount;
    
    // Determine payment status for group booking
    let paymentStatus;
    if (paidAmount <= 0) {
        paymentStatus = 'unpaid';
    } else if (paidAmount >= finalBalance) {
        paymentStatus = 'paid';
    } else {
        paymentStatus = 'partial';
    }
    
    // Update payment status display
    $('#paymentStatus').val(paymentStatus);
    
    // Update payment status styling with CSS classes
    $('#paymentStatus').removeClass('status-paid status-partial status-unpaid');
    if (paymentStatus === 'paid') {
        $('#paymentStatus').addClass('status-paid');
    } else if (paymentStatus === 'partial') {
        $('#paymentStatus').addClass('status-partial');
    } else {
        $('#paymentStatus').addClass('status-unpaid');
    }
    
    // Check if this is a direct reservation (no room selected or no room rate)
    const isDirectReservation = $('#directReservationFlag').val() === 'true' || subtotal === 0;
    
    if (isDirectReservation && subtotal === 0) {
      // If no charges but has reservation fee, show it as credit
      if (reservationFeeAmount > 0) {
        $('#computedTotal').html('<b>0.00</b>');
        $('#creditAmount').html(reservationFeeAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }));
        $('#creditDisplay').show();
        // Balance is same as total when total is 0
        $('#computedBalance').html('<b>' + balance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
        // Update paid amount display
        $('#computedPaidAmount').html('<b>' + paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
        return;
      }
    }
    
    // Show final balance and handle credit display
    if (finalBalance < 0) {
      // Show total as 0.00 and credit below
      $('#computedTotal').html('<b>0.00</b>');
      $('#creditAmount').html(Math.abs(finalBalance).toLocaleString(undefined, { minimumFractionDigits: 2 }));
      $('#creditDisplay').show();
      // Balance is same as total when total is negative
      $('#computedBalance').html('<b>' + balance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
      // Update paid amount display
      $('#computedPaidAmount').html('<b>' + paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
    } else {
      // Show normal total and hide credit
      $('#computedTotal').html('<b>' + finalBalance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
      $('#creditDisplay').hide();
      // Show balance (total - paid amount)
      $('#computedBalance').html('<b>' + balance.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
      // Update paid amount display
      $('#computedPaidAmount').html('<b>' + paidAmount.toLocaleString(undefined, { minimumFractionDigits: 2 }) + '</b>');
    }
}

// Function to toggle voucher buttons - removed group voucher functionality
// function toggleVoucherButtons() {
//     if ($('#groupBookingCheckbox').is(':checked')) {
//         $('#btnGenerateVoucherPreview').hide();
//         $('#btnGenerateGroupVoucherPreview').show();
//     } else {
//         $('#btnGenerateVoucherPreview').show();
//         $('#btnGenerateGroupVoucherPreview').hide();
//     }
// }

// Function to search customer
function searchCustomer(query) {
    if (query.length === 0) {
        document.getElementById('searchResults').style.display = 'none';
        return;
    }

    fetch(`/booking/search-customer?query=${encodeURIComponent(query)}`)
        .then(response => response.json())
        .then(data => {
            const resultsDiv = document.getElementById('searchResults');
            if (data.length > 0) {
                resultsDiv.innerHTML = data.map(customer =>
                 `<div style="color: #000; padding: 10px; cursor: pointer;" onclick="selectCustomer('${customer.NAME}', '${customer.LEVEL}', '${customer.CUSTOMER_ID}', '${customer.CONTACT_NO}', '${customer.TYPE}', '${(customer.NATIONALITY || '').replace(/'/g, "\\'")}')">
                        ${customer.NAME}${customer.NATIONALITY ? ' - ' + customer.NATIONALITY : ''}
                    </div>`).join('');
                resultsDiv.style.display = 'block';
            } else {
                resultsDiv.style.display = 'none'; // Hide the results div if no data
            }
        })
        .catch(error => console.error('Error fetching customers:', error));
}

// Function to hide search results
function hideSearchResults() {
    setTimeout(() => {
        document.getElementById('searchResults').style.display = 'none';
    }, 200); // Delay to allow for clicks inside the search results
}

// Nationality: a list to pick from, plus "Custom" to type any other. The #nationality box always holds the value
// that gets saved; it is only shown for Custom.
const NATIONALITY_CUSTOM = '__custom__';
function showNationality(value) {
    const select = document.getElementById('nationalitySelect');
    const input = document.getElementById('nationality');
    if (!input) return;
    const text = String(value || '').trim();
    if (!select) { input.value = text; return; }
    const listed = Array.from(select.options)
        .find((o) => o.value !== NATIONALITY_CUSTOM && o.value.toLowerCase() === text.toLowerCase());
    select.value = listed ? listed.value : NATIONALITY_CUSTOM;
    input.value = listed ? listed.value : text;
    input.style.display = listed ? 'none' : '';
}
document.addEventListener('change', (e) => {
    if (!e.target || e.target.id !== 'nationalitySelect') return;
    const input = document.getElementById('nationality');
    if (!input) return;
    const custom = e.target.value === NATIONALITY_CUSTOM;
    input.value = custom ? '' : e.target.value;
    input.style.display = custom ? '' : 'none';
    if (custom) input.focus();
});
// A new booking starts from the defaults: the Room Rate (Walk-in) and its price, the nationality, the guest and the remarks of
// the booking saved before do not carry into the next one. 'show' runs before the calendar fills in the room and the dates
// (on 'shown'), so those still arrive. (Check-in / check-out status keep their own remembered choice.)
document.addEventListener('show.bs.modal', (e) => {
    if (!e.target || e.target.id !== 'modal-addbooking') return;
    singlePriceOverride = null;
    nightPriceOverride = null;
    // dates picked for an earlier booking must not price this one (they are set again by the picker or a Calendar drag)
    window._addBookingSelectedDates = null;
    ['#weekendPriceToggle', '#manualPriceToggle'].forEach((sel) => {
        const $box = $(sel);
        if ($box.length && $box.is(':checked')) $box.prop('checked', false).trigger('change');
    });
    const $route = $('#bookingRoute');
    if ($route.val() !== 'walk-in' && $route.find('option[value="walk-in"]').length) $route.val('walk-in').trigger('change');
    // every add-on / option off - their own change handlers hide and clear what belongs to them
    ['#includeBreakfast', '#includePickup', '#includeDropoff', '#includeExtraBed', '#includeDiscount', '#includeSeniorPwdDiscount',
        '#includeContractedRate', '#holdPendingCheckbox', '#includeLongTermStay'].forEach((sel) => {
        const $box = $(sel);
        if ($box.length && $box.is(':checked')) $box.prop('checked', false).trigger('change');
    });
    $('#breakfastAdultQty, #breakfastKidQty, #extraBfSingleAdultQty, #extraBfSingleKidQty, #extraBedQty, #passengerCount').val('');
    $('#flightNumber, #dropoffFlightNumber, #channelBookingId, #agencySelect, #discountAmount, #discountRemarks').val('');
    $('#txtAddress, #guestID').val('');
    $('#price, #baseprice').val('');   // the room's Room Rates price fills in again once the room is known
    showNationality('');
    clearFields();
    $('#bookingRemarks').val('');
    // the amount typed for the booking before (saved or closed) must not carry into this one
    $('#paidAmount').removeData('userEdited').val('0.00'); // Paid Amount starts at 0 for the new booking
    $('#paidAmountHidden').val('0.00');
    $('#computedPaidAmount').html('<b>0.00</b>');
    $('#paymentMethod').val('cash'); // Mode of Payment starts as Cash
});

// Closing the window lets go of the stay it was for: the dates, Room View, Bed Type, floor and room picked do not show again
// the next time it opens. Done on close (not on 'show'): the Calendar, Room Checker and Unassigned Rooms fill these in right
// after they open it. Values are set without "change", so no room list is fetched for a closed window.
document.addEventListener('hidden.bs.modal', (e) => {
    if (!e.target || e.target.id !== 'modal-addbooking') return;
    const dr = document.getElementById('daterange');
    if (dr && dr._flatpickr) { try { dr._flatpickr.clear(false); } catch (err) { /* no-op */ } }
    $('#daterange, #diffindays').val('');
    $('select#room_type, #roomTypeFilter').val('');
    $('#addFloor').prop('selectedIndex', 0);
    $('#addroom').empty().append('<option value="" disabled selected>Select Room</option>');
    // the rate of the room that was picked goes too (it would come back as the price and the Paid Amount on opening)
    window._updateSeasonalPrice = null;
    $('#price').removeData('base-price');
    $('#price, #baseprice, #weekdayRate, #weekendRate, #otherSeasonWeekdayRate, #otherSeasonWeekendRate, #walkinWeekdayRate, #walkinWeekendRate').val('');
    $('#priceRateNote').text('');
});

// staff typed in Paid Amount themselves (a real key press, not a script) - keep their amount
$(document).on('input', '#paidAmount', function (e) {
    if (e.originalEvent) {
        $(this).data('userEdited', true);
        liveFormatPaidAmount(this); // 5000 -> 5,000 as it is typed
    }
});

// the list always matches what is in the box when the window opens
document.addEventListener('shown.bs.modal', (e) => {
    if (e.target && e.target.id === 'modal-addbooking') {
        showNationality((document.getElementById('nationality') || {}).value);
    }
});

// Function to select customer
function selectCustomer(name, level, customerId, contactNo, guestType, nationality) {
    document.getElementById('txtFullNameAdd').value = name;
    document.getElementById('searchResults').style.display = 'none';

    // Prefill nationality from the selected customer
    showNationality(nationality);

    // Set the Contact Number field
    if (window.ContactChannel) {
        window.ContactChannel.setFields('#contactChannel', '#txtNumber', contactNo);
    } else {
        document.getElementById('txtNumber').value = contactNo;
    }

    // Store the Customer ID in the hidden input field
    document.getElementById('guestID').value = customerId;
}

// Function to get pick and drop prices using shared utility
function getPickAndDropPrices() {
    getPickDropPrices()
        .then(data => {
            if (!Array.isArray(data)) return console.error("Invalid transport data:", data);

            const pickup = data.find(s => s.SERVICE_NAME.toLowerCase().includes('pick'));
            const dropoff = data.find(s => s.SERVICE_NAME.toLowerCase().includes('drop'));

            $('#includePickup').on('change', function () {
                if (this.checked && pickup) {
                    $('#pickupPrice').val(pickup.SERVICE_COST).show();
                    $('#pickupServiceId').val(pickup.IDNo); // ✅ Store SERVICE_ID
                } else {
                    $('#pickupPrice').val('').hide();
                    $('#pickupServiceId').val('');
                }
                computeTotal();
            });

            $('#includeDropoff').on('change', function () {
                if (this.checked && dropoff) {
                    $('#dropoffPrice').val(dropoff.SERVICE_COST).show();
                    $('#dropoffServiceId').val(dropoff.IDNo); // ✅ Store SERVICE_ID
                } else {
                    $('#dropoffPrice').val('').hide();
                    $('#dropoffServiceId').val('');
                }
                computeTotal();
            });
        })
        .catch(err => console.error('Error fetching transport prices:', err));
}

// Function to clear fields
function clearFields() {
    // Clear all the fields you want to reset
    if (window.ContactChannel) {
        window.ContactChannel.reset('#contactChannel', '#txtNumber');
    } else {
        $('#txtNumber').val(''); // Contact Number
    }
    $('#txtFullNameAdd').val(''); // Name field
}

// Document ready function
$(document).ready(function () {
    // Set voucher number
    $('#voucherNo').val(generateVoucherNo());

    // Initialize flatpickr
    initializeFlatpickr();

    // Event listeners for breakfast quantity and price changes
    $(document).on('input', '#breakfastAdultQty, #breakfastKidQty, #breakfastAdultPrice, #breakfastKidPrice', toggleBreakfastTotalDisplay);

    // Event listeners for service checkboxes
    $('#includePickup').on('change', function () {
        $('#pickupWrapper').toggle(this.checked);
    });

    $('#includeDropoff').on('change', function () {
        $('#dropoffWrapper').toggle(this.checked);
    });

    $('#includeExtraBed').on('change', function () {
        $('#extraBedWrapper').toggle(this.checked);
        if (this.checked) {
            if (!(parseInt($('#extraBedQty').val(), 10) > 0)) $('#extraBedQty').val(1);
        }
    });

    // Flight number / passenger count - required when either Pick-up or Drop-off is checked
    $('#includePickup, #includeDropoff').on('change', function () {
        const pickupChecked = $('#includePickup').is(':checked');
        const dropoffChecked = $('#includeDropoff').is(':checked');
        const needsFlightInfo = pickupChecked || dropoffChecked;
        $('#pickupDropoffFlightInfo').toggle(needsFlightInfo);
        $('#flightNumberWrapper').toggle(pickupChecked);
        $('#dropoffFlightNumberWrapper').toggle(dropoffChecked);
        if (!pickupChecked) {
            $('#flightNumber').val('');
        }
        if (!dropoffChecked) {
            $('#dropoffFlightNumber').val('');
        }
        if (!needsFlightInfo) {
            $('#passengerCount').val('');
        }
    });

    $('#includeBreakfast').on('change', function () {
        $('#breakfastInputs').toggle(this.checked);
        if (this.checked && !$('#breakfastAdultQty').val()) {
            // Main Hotel: 1 pax. Pool Villa: 5 breakfasts (the villa's 5 guests); more than 5 are extras with a price (see getSingleExtraBreakfast).
            $('#breakfastAdultQty').val(isPoolVillaActive() ? 5 : 1);
        }
        if (!this.checked) {
            $('#breakfastRateNote').hide().empty();
        }
        if (typeof window._updateSeasonalPrice === 'function') {
            window._updateSeasonalPrice();
        } else if (this.checked) {
            // No room picked yet - still show the advisory.
            $('#breakfastRateNote')
                .removeClass('booking-note--active').addClass('booking-note--warn')
                .html('<div>Breakfast is <b>priced into the room rate</b>, not a separate fee. Base is <u>No Breakfast</u>; adding breakfast moves the nightly rate to the <u>1</u> or <u>2</u> breakfast tier (higher amount).</div>')
                .show();
        }
    });

    // Reservation Fee and Discount handlers
    $('#includeReservationFee').on('change', function () {
        $('#reservationFeeWrapper').toggle(this.checked);
        if (!this.checked) {
            $('#reservationFeeAmount').val(''); // Clear amount when unchecked
        }
        computeTotal(); // Recalculate total
    });

    $('#includeSeniorPwdDiscount').on('change', function () {
        computeTotal();
    });

    $('#includeContractedRate').on('change', function () {
        computeTotal();
    });

    // Recalculate when percentage changes
    $('#seniorPwdDiscountPercent').on('input change', function () {
        if ($('#includeSeniorPwdDiscount').prop('checked')) {
            computeTotal();
        }
    });

    $('#includeDiscount').on('change', function () {
        $('#discountWrapper').toggle(this.checked);
        if (!this.checked) {
            $('#discountAmount').val(''); // Clear amount when unchecked
        }
        computeTotal(); // Recalculate total
    });

    $('#addBookingDiscountPerNightBtn').on('click', function () { toggleAddBookingDiscountInput('pernight'); });
    $('#addBookingDiscountManualBtn').on('click', function () { toggleAddBookingDiscountInput('manual'); });
    $('#addBookingDiscountApplyBtn').on('click', applyAddBookingDiscount);
    $('#addBookingDiscountRemoveBtn').on('click', removeAddBookingDiscount);

    // Reset the discount UI each time the modal opens fresh, so a previous
    // booking's applied discount doesn't linger visually on the next one.
    $(document).on('shown.bs.modal', '#modal-addbooking', function () {
        resetAddBookingDiscountUI();
    });

    // Auto-disable reservation fee when payment status is "Paid"
    $('#paymentStatus').on('change', function() {
        const paymentStatus = $(this).val();
        const isDirectReservation = $('#directReservationFlag').val() === 'true';
        
        if (paymentStatus === 'paid') {
            // If paid, disable reservation fee (it's not needed)
            $('#includeReservationFee').prop('checked', false).prop('disabled', true);
            $('#reservationFeeWrapper').hide();
            $('#reservationFeeAmount').val('');
        } else if (paymentStatus === 'unpaid') {
            // If unpaid, enable reservation fee (for downpayment)
            $('#includeReservationFee').prop('disabled', false);
            
            // For direct reservations, reservation fee is required but NOT auto-checked
            if (isDirectReservation) {
                // Don't auto-check, just ensure it's available
                $('#includeReservationFee').prop('checked', false);
                $('#reservationFeeWrapper').hide();
                // Show required message
                $('#reservationFeeRequired').show();
            } else {
                // Hide required message for room selection
                $('#reservationFeeRequired').hide();
            }
        }
        computeTotal();
    });

    // Initial check for payment status (in case it's already "Paid" by default)
    function checkPaymentStatus() {
        const paymentStatus = $('#paymentStatus').val();
        const isDirectReservation = $('#directReservationFlag').val() === 'true';
        
        if (paymentStatus === 'paid') {
            // If paid, disable reservation fee (it's not needed)
            $('#includeReservationFee').prop('checked', false).prop('disabled', true);
            $('#reservationFeeWrapper').hide();
            $('#reservationFeeAmount').val('');
        } else if (paymentStatus === 'unpaid') {
            // If unpaid, enable reservation fee (for downpayment)
            $('#includeReservationFee').prop('disabled', false);
            
            // For direct reservations, reservation fee is required but NOT auto-checked
            if (isDirectReservation) {
                // Don't auto-check, just ensure it's available
                $('#includeReservationFee').prop('checked', false);
                $('#reservationFeeWrapper').hide();
                // Show required message
                $('#reservationFeeRequired').show();
            } else {
                // Hide required message for room selection
                $('#reservationFeeRequired').hide();
            }
        }
    }

    // Run initial check when page loads
    checkPaymentStatus();

    // Also check when modal opens (for dynamic content)
    $(document).on('shown.bs.modal', '#modal-addbooking', function() {
        checkPaymentStatus();
    });

    // Check when direct reservation flag changes
    $(document).on('change', '#directReservationFlag', function() {
        checkPaymentStatus();
    });

    // Add input event listeners for reservation fee, discount amounts, and paid amount
    $('#reservationFeeAmount, #discountAmount, #paidAmount').on('input', function(e) {
        // staff typing in Paid Amount: mark it before the total runs, or their first key press is replaced by the full amount
        if (this.id === 'paidAmount' && e.originalEvent) $(this).data('userEdited', true);
        computeTotal();
        // Sync hidden field when paid amount changes
        if ($(this).attr('id') === 'paidAmount') {
            const value = parseMoney($(this).val());
            $('#paidAmountHidden').val(value.toFixed(2));
        }
    });

    // Booking route change handler
    $('#bookingRoute').on('change', function () {
        handleBookingRouteDependentFields(this.value);
        // Manual Price: the box starts at 0 (not the previous room rate) and must be typed in before saving
        const isManualPrice = this.value === 'manual_rate';
        $('#price').prop('required', isManualPrice);
        if (isManualPrice) {
            manualPriceTyped = 0;
            // Paid Amount back to 0 too: staff type what the guest pays
            $('#paidAmount').val('0.00');
            $('#paidAmountHidden').val('0.00');
            $('#price').val('0.00').trigger('input');   // the totals follow the 0 at once
            setTimeout(() => $('#price').trigger('focus').trigger('select'), 0);
        }
        refreshSeasonalPrice();
    });

    $('input[name="agencyPayer"]').on('change', function () {
        updateAgencyPayerHint();
        refreshSeasonalPrice();
    });

    // Breakfast is now priced inside room_rates (no / one / two tier), so we no
    // longer pull a per-person price - only the service IDs, so the booking still
    // records a kitchen breakfast line (at 0 cost) for the daily breakfast list.
    getBreakfastPrices()
        .then(serviceData => {
            if (!Array.isArray(serviceData)) throw new Error('Invalid response format');

            const adult = serviceData.find(s => /adult/i.test(s.SERVICE_NAME) && !/^extra/i.test(s.SERVICE_NAME));
            const kid = serviceData.find(s => /kid/i.test(s.SERVICE_NAME) && !/^extra/i.test(s.SERVICE_NAME));

            if (adult) $('#breakfastAdultId').val(adult.IDNo);
            if (kid) $('#breakfastKidId').val(kid.IDNo);
            $('#breakfastAdultPrice').val('0');
            $('#breakfastKidPrice').val('0');
        })
        .catch(err => console.error('Failed to load breakfast service ids:', err));

    // Fetch and populate transport rates
    getPickAndDropPrices();

    // Use shared floor dropdown utility (prevents duplicate API calls)

    // Toggle Group Booking Fields
    $('#groupBookingCheckbox').change(function(){
        if ($(this).is(':checked')) {
            $('#groupBookingFields').slideDown(); // Show group booking fields

            // Hide individual room selection fields
            $('#divaddFloor, #divaddroom, #divroom_type, #divprice, #divmaxOccupants, #divbedCount, #divtxtFullNameAdd, #divtxtNumber, #divtxtNationality, #divpaymentMethod').hide(); // group save does not send the Mode of Payment yet
            $('#txtFullNameAdd, #txtNumber, #nationality').prop('required', false);
            // Adjust layout of remaining fields for better alignment
            $('#divpaymentStatus, #divtxtCheckInStatus, #divselectBookingRoute, #divtxtNationality')
                .removeClass('col-lg-3').addClass('col-lg-4'); // Widen remaining fields for better spacing

        } else {
            $('#groupBookingFields').slideUp();
            $('#consecutiveResultsContainer').hide(); // Hide consecutive results

            // Show individual booking fields again
            $('#divaddFloor, #divaddroom, #divroom_type, #divprice, #divbedCount, #divtxtFullNameAdd, #divtxtNumber, #divtxtNationality, #divpaymentMethod').show();
            $('#txtFullNameAdd').prop('required', true);

            $('#divpaymentStatus, #divtxtCheckInStatus, #divselectBookingRoute, #divtxtNationality')
                .removeClass('col-lg-4').addClass('col-lg-3'); // Reset to original size
        }
    });

    // Group Booking: Search Consecutive Rooms
    $('#btnSearchConsecutive').click(function(){
        var daterange = $('#daterange').val();
        if(!daterange){
            alert('Please select a date range.');
            return;
        }
        var parts = daterange.split(' to ');
        if(parts.length < 2){
            alert('Invalid date range.');
            return;
        }
        var startDate = parts[0].trim();
        var endDate = parts[1].split('(')[0].trim();
        var neededRooms = $('#numberOfRooms').val();
        if(!neededRooms){
            alert('Please enter the number of rooms needed.');
            return;
        }
        var floor = '';

        $.ajax({
            url: '/booking/find_consecutive_rooms',
            type: 'POST',
            data: {
                startDate: startDate,
                endDate: endDate,
                neededRooms: neededRooms,
                floorNumber: floor
            },
            success: function(response){
                if(!response.success){
                    alert(response.message || 'No consecutive rooms found.');
                    return;
                }
                var blocks = response.data;
                displayConsecutiveRooms(blocks);
            },
            error: function(err){
                console.error('Error finding consecutive rooms:', err);
                alert('Error searching consecutive rooms. Check console for details.');
            }
        });
    });

    // Populate Floor Dropdown Single
    populateFloorDropdownGeneric('#addFloor', true);

    // Populate Rooms Dropdown Based on Selected Floor
    function getOrdinalSuffix(number) {
        const j = number % 10,
              k = number % 100;
        if (j === 1 && k !== 11) return `${number}st`;
        if (j === 2 && k !== 12) return `${number}nd`;
        if (j === 3 && k !== 13) return `${number}rd`;
        return `${number}th`;
    }

    function populateFloorDropdown(floors) {
        const floorDropdown = $('#addFloor');
        floorDropdown.empty();
        floorDropdown.append('<option value="" disabled selected>Select Floor</option>');

        floors.forEach(floor => {
            const ordinalFloor = getOrdinalSuffix(floor.floor_number); // Add ordinal suffix
            floorDropdown.append(`<option value="${floor.floor_number}">${ordinalFloor}</option>`);
        });
    }

    // The Select Room list = the rooms of the chosen floor that are free for the dates, with the chosen Room View and Bed Type
    // (the two boxes are choices now: whatever is picked there is what the list shows).
    function roomListDates() {
        const parts = String($('#daterange').val() || '').split(' to ');
        if (parts.length < 2) return '';
        const ymd = (txt) => { const d = new Date(String(txt).split('(')[0].trim()); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
        const a = ymd(parts[0]); const b = ymd(parts[1]);
        return a && b ? `&checkIn=${a}&checkOut=${b}` : '';
    }
    function loadRoomList() {
        const selectedFloor = $('#addFloor').val();
        if (!selectedFloor || $('#addFloor').prop('disabled')) return;   // (opened from a calendar bar: the room is fixed)
        const view = String($('#room_type').val() || '') === 'Condo View' ? 1 : String($('#room_type').val() || '') === 'Mountain View' ? 2 : '';
        const roomType = String($('#roomTypeFilter').val() || '');   // the room category picked in Bed Type (empty = any)
        {
            const keep = $('#addroom').val();
            $.ajax({
                url: `/booking/get_rooms_by_floor?floor=${selectedFloor}${view ? '&view=' + view : ''}${roomType ? '&type=' + roomType : ''}${roomListDates()}`, // API endpoint
                method: 'GET',
                success: function (data) {
                    // console.log('Rooms returned from server:', data); // Debug log for room data
                    
                    const roomDropdown = $('#addroom');
                    roomDropdown.empty();
                    roomDropdown.append('<option value="" disabled selected>Select Room</option>');

                    if (data.length === 0) {
                        roomDropdown.append('<option value="" disabled>No rooms available for this choice</option>');
                    } else {
                        data.forEach(room => {
                            roomDropdown.append(
                                `<option value="${room.room_id}">${room.ROOM_NUMBER}</option>`
                            );
                        });
                        // the room that was already picked stays picked when it is still in the list
                        if (keep && data.some((r) => String(r.room_id) === String(keep))) roomDropdown.val(String(keep));
                    }
                },
                error: function (err) {
                    console.error('Error fetching rooms for floor:', err);
                }
            });
        }
    }
    $('#addFloor').change(loadRoomList);
    $('#room_type, #roomTypeFilter').on('change', loadRoomList);   // (picking a room fills these in by code, which does not fire "change")
    // the Bed Type choices = the room categories of this property (King Bedroom, Queen Bedroom, 1 Queen VIP, 2 King VIP...)
    if ($('#roomTypeFilter').length) {
        fetch('/booking/api/room-type-choices').then((r) => r.json()).then((d) => {
            if (!d || !d.success) return;
            const sel = $('#roomTypeFilter');
            sel.find('option:not(:first)').remove();
            (d.types || []).forEach((t) => sel.append($('<option>').val(t.id).text(t.name)));
        }).catch(() => { /* the list stays on "Any bed" */ });
    }
    $('#daterange').on('change', loadRoomList);

    // Floor data already populated above (line 702)

    // Manual price toggle
    $('#manualPriceToggle').change(function () {
        if ($(this).is(':checked')) {
            $('#weekendPriceToggle').prop('checked', false);
            updateWeekendPriceUI();
            $('#price').prop('readonly', false);
            // Clear auto-loaded seasonal rate so total does not keep the old 1,000
            $('#price').val('');
            $('#baseprice').val('');
            computeTotal();
        } else {
            if (typeof window._updateSeasonalPrice === 'function') {
                window._updateSeasonalPrice();
            } else {
                calculateTotalPrice();
            }
            computeTotal();
        }
    });

    $('#weekendPriceToggle').change(function () {
        if ($(this).is(':checked')) {
            $('#manualPriceToggle').prop('checked', false);
            syncWeekendRateDefaults(true);
        } else {
            $('#weekdayRate').val('');
            $('#weekendRate').val('');
            if (typeof window._updateSeasonalPrice === 'function') {
                window._updateSeasonalPrice();
            } else {
                calculateTotalPrice();
            }
        }
        updateWeekendPriceUI();
        computeTotal();
    });

    $(document).on('input', '#weekdayRate, #weekendRate', function () {
        computeTotal();
    });

    // Handle Room Selection to Fetch Booked Dates and Populate Fields
    $('#addroom').change(function () {
        const roomId = $(this).val(); // Get selected Room ID
        const isCalendarAction = $(this).data('is-calendar-action');

        if (roomId) {
            // Fetch Room Details
            fetch('/booking/get-room-details', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ roomId })
            })
            .then(response => response.json())
            .then(data => {
                if (!data.success) {
                    console.error('Failed to fetch room details:', data.message);
                    return;
                }

                const room = data.roomDetails;
                const seasonalPrices = room.SEASONAL_PRICES || [];

                const roomViewText = room.ROOM_VIEW === 1 ? 'Condo View' :
                      room.ROOM_VIEW === 2 ? 'Mountain View' : 'N/A';

                $('#room_type').val(roomViewText);
                // Pool Villa: #maxOccupants is the staff-entered guest count
                // that actually drives the price, not an auto-echoed room
                // capacity - never overwrite whatever the staff already
                // typed when switching rooms. Main Hotel: unchanged, always
                // mirrors the newly selected room's capacity.
                if (!isPoolVillaActive()) {
                    $('#maxOccupants').val(room.ROOM_MAX);
                }
                $('#bedCount').val(room.ROOM_BED);
                if ($('#roomTypeFilter').length) $('#roomTypeFilter').val(String(room.ROOM_TYPE_ID || ''));   // shows the category of the picked room
                $('#amenities').val(room.AMENITIES);
                $('#room_type_hidden').val(room.ROOM_TYPE);
                

                const daterange = $('#daterange').val() || '';
                const [startDate] = daterange.split(' to ');

                // 🧠 Function to get season ID
                function getSeasonIdForDate(checkInDate, seasonalPrices) {
                    const checkIn = new Date(checkInDate);
                    const mmdd = (checkIn.getMonth() + 1).toString().padStart(2, '0') + checkIn.getDate().toString().padStart(2, '0');

                    for (const p of seasonalPrices) {
                        const start = new Date(p.startDate);
                        const end = new Date(p.endDate);

                        const startMMDD = (start.getMonth() + 1).toString().padStart(2, '0') + start.getDate().toString().padStart(2, '0');
                        const endMMDD = (end.getMonth() + 1).toString().padStart(2, '0') + end.getDate().toString().padStart(2, '0');

                        if ((startMMDD <= endMMDD && mmdd >= startMMDD && mmdd <= endMMDD) ||
                            (startMMDD > endMMDD && (mmdd >= startMMDD || mmdd <= endMMDD))) {
                            return p.seasonId;
                        }
                    }
                    return null;
                }

                // NEW pricing source: room_rates matrix (room.ROOM_RATES), keyed by
                // category (booking route) x day range (weekday/weekend) x breakfast.
                // room.ROOM_PRICE / room_type.BASE_PRICE are no longer used.
                // Long Term Stay (10+ nights) automatically overrides whichever
                // category is selected in the dropdown - matches how Lean/Peak
                // season is resolved automatically from the date rather than
                // picked manually. Only the automatic path is overridden: OTA /
                // Manual Price / Percentage never call rateCategory() at all
                // (they return before it in updateSeasonalPrice()), so a staff
                // member who explicitly typed/percented a price keeps full control.
                function isLongTermStayRate() {
                    return !window.__noLongTermRates && getStayNights() >= 10; // a property without Long Term rates never switches to them
                }
                function rateCategory() {
                    if (/^custom_\d+$/.test(String(getPriceBookingType() || ''))) return getPriceBookingType();   // a rate the property made itself: its own table, no long-term override
                    const longTermCat = longTermCategoryForNights(getStayNights());
                    if (longTermCat) return longTermCat;
                    const t = getPriceBookingType();               // 'walk-in' | 'agency' | ...
                    if (t === 'agency') return 'agency';
                    if (t === 'contracted') return 'contracted';
                    if (t === 'tenant') return 'tenant';
                    if (t === 'vip') return 'vip';
                    if (t === 'employee') return 'employee';
                    if (t === 'senior' || t === 'senior_special') return 'senior_special';
                    return 'walk_in';
                }

                // Makes the "Room Rate" box itself show "Long Term Stay" once the
                // override actually applies, instead of silently charging that
                // rate while still showing whatever category was picked before -
                // the dropdown option is disabled/hidden (see add_booking.ejs) so
                // staff can't pick it directly, only ever land on it via this.
                // Skipped for Manual Price / Percentage - those are explicit
                // staff overrides and should keep showing their own label.
                function syncLongTermRateDropdown() {
                    const select = document.getElementById('bookingRoute');
                    if (!select) return;
                    if (isManualEntryPricing() || isPercentagePricing()) return;
                    if (/^custom_\d+$/.test(select.value)) return;   // a rate the property made itself stays as picked
                    if (isLongTermStayRate() && select.value !== 'long_term') {
                        select.value = 'long_term';
                        // Setting .value directly doesn't fire 'change', so the
                        // Agency/Channel/Percentage field toggles (which only
                        // listen for that event) need to be nudged manually -
                        // otherwise e.g. the Agency picker could stay visible
                        // under a booking that's now showing Long Term Stay.
                        if (typeof handleBookingRouteDependentFields === 'function') {
                            handleBookingRouteDependentFields('long_term');
                        }
                    }
                }
                function breakfastKey() {
                    if (!$('#includeBreakfast').is(':checked')) return 'no';
                    const persons = (parseInt($('#breakfastAdultQty').val(), 10) || 0)
                        + (parseInt($('#breakfastKidQty').val(), 10) || 0);
                    if (persons >= 2) return 'two';
                    if (persons === 1) return 'one';
                    return 'no';
                }
                function rateForCatDay(cat, dayRange, season) {
                    const se = season || (countNightBreakdown().refSeason || 'lean');
                    const bf = breakfastKey();
                    const m = (room.ROOM_RATES && room.ROOM_RATES[se] && room.ROOM_RATES[se][cat] && room.ROOM_RATES[se][cat][dayRange]) || {};
                    const val = m[bf];
                    return Number.isFinite(Number(val)) ? Number(val) : 0;
                }
                function rateFor(dayRange, season) {
                    return rateForCatDay(rateCategory(), dayRange, season);
                }

                // Show the resolved room_rates price beside each category in the
                // "Room Rate" dropdown, kept live with the picked room + dates +
                // breakfast. OTA / Channel is priced as walk-in.
                const RATE_OPT_CAT = {
                    'walk-in': 'walk_in', 'agency': 'agency', 'contracted': 'contracted', 'tenant': 'tenant',
                    'vip': 'vip', 'employee': 'employee', 'senior_special': 'senior_special',
                    'booking-channel': 'walk_in', 'manual_rate': 'walk_in', 'percentage': 'walk_in',
                    'long_term': 'long_term'
                };
                function refreshRateOptionLabels() {
                    const bf = breakfastKey();
                    const bd = countNightBreakdown();
                    // Mixed weekday+weekend, or mixed lean+peak season, has no
                    // single nightly rate, so don't show a (misleading) price on
                    // the category options.
                    const mixedDayRange = bd.weekday > 0 && bd.weekend > 0;
                    const mixedSeason = (bd.leanWeekday + bd.leanWeekend) > 0 && (bd.peakWeekday + bd.peakWeekend) > 0;
                    const mixed = mixedDayRange || mixedSeason;
                    const range = (bd.weekend > 0 && bd.weekday === 0) ? 'weekend' : 'weekday';
                    const season = bd.refSeason || 'lean';
                    $('#bookingRoute option').each(function () {
                        const $o = $(this);
                        const val = $o.attr('value');
                        if (!val) return;
                        let base = $o.data('base-label');
                        if (!base) { base = $o.text().replace(/\s+[—-]\s+₱.*$/, '').trim(); $o.data('base-label', base); }
                        if (mixed || val === 'percentage' || val === 'manual_rate') { $o.text(base); return; }
                        // 10+ nights: every automatic category resolves to
                        // whichever Long Term Stay band the night count falls
                        // into (see rateCategory()), so every option previews
                        // that same band's price instead of its own normal
                        // one - picking any of them ends up charging the same
                        // amount anyway.
                        const longTermCat = longTermCategoryForNights(getStayNights());
                        const cat = /^custom_\d+$/.test(val) ? val : (longTermCat || (RATE_OPT_CAT[val] || 'walk_in'));
                        const rr = room.ROOM_RATES && room.ROOM_RATES[season] && room.ROOM_RATES[season][cat];
                        let amt = 0;
                        if (rr) {
                            amt = Number((rr[range] && rr[range][bf])
                                || (rr.weekday && rr.weekday[bf])
                                || (rr.weekend && rr.weekend[bf]) || 0);
                        }
                        // Agency has no fixed discount % (unlike Tenant/VIP/
                        // Employee/Senior, which bake a preset % into their
                        // base label) - compute it live off the Walk-in rate
                        // so the dropdown reads the same way as those do.
                        if (val === 'agency' && amt > 0 && !isLongTermStayRate()) {
                            const wiRR = room.ROOM_RATES && room.ROOM_RATES[season] && room.ROOM_RATES[season]['walk_in'];
                            const wiAmt = wiRR ? Number((wiRR[range] && wiRR[range][bf])
                                || (wiRR.weekday && wiRR.weekday[bf])
                                || (wiRR.weekend && wiRR.weekend[bf]) || 0) : 0;
                            if (wiAmt > amt) {
                                const pct = Math.round(((wiAmt - amt) / wiAmt) * 100);
                                $o.text(`${base} (${pct}%) — ₱${amt.toLocaleString('en-US')}`);
                                return;
                            }
                        }
                        $o.text(amt > 0 ? `${base} — ₱${amt.toLocaleString('en-US')}` : base);
                    });
                }
                function updateBreakfastNote() {
                    const $n = $('#breakfastRateNote');
                    if (!$n.length) return;
                    const on = $('#includeBreakfast').is(':checked');
                    if (!on) { $n.hide().empty(); return; }
                    if (isPoolVillaActive()) {
                        const pax = parseInt($('#breakfastAdultQty').val(), 10) || 0;
                        const xbp = getSingleExtraBreakfast();
                        $n.removeClass('booking-note--warn').addClass('booking-note--active')
                          .html(`<div>Breakfast for <b>${pax}</b> person${pax === 1 ? '' : 's'} on the Breakfast List. The villa includes <b>5</b>${xbp.qty > 0 ? `; the other <b>${xbp.qty}</b> ${xbp.qty === 1 ? 'is an extra breakfast' : 'are extra breakfasts'} that you pay for (set the price next to the number).` : '; nothing is charged extra.'} Pool Villa rates have no breakfast tier, so this does not change the villa rate.</div>`)
                          .show();
                        return;
                    }
                    const k = breakfastKey();
                    if (k === 'no') {
                        $n.removeClass('booking-note--active').addClass('booking-note--warn')
                          .html('<div>Set the number of persons. Breakfast is <b>priced into the room rate</b> (not a separate fee) &mdash; base is <u>No Breakfast</u>, and adding breakfast moves the nightly rate to the <u>1</u> or <u>2</u> breakfast tier (higher amount).</div>')
                          .show();
                    } else {
                        const tier = k === 'two' ? '2-breakfast' : '1-breakfast';
                        const xb = getSingleExtraBreakfast();
                        const extraText = xb.qty > 0
                            ? ` The first 2 are inside the rate; the other <b>${xb.qty}</b> ${xb.qty === 1 ? 'is an extra breakfast' : 'are extra breakfasts'} that you pay for (set the price next to the number).`
                            : ' This is already inside the room total; no separate breakfast charge is added.';
                        $n.removeClass('booking-note--warn').addClass('booking-note--active')
                          .html(`<div>Nightly rate is now on the <b><u>${tier}</u></b> tier &mdash; higher than the No-BF base.${extraText}</div>`)
                          .show();
                    }
                }
                function recalcRates() {
                    // this room is no longer the one picked (the window was closed or another room chosen): its rate
                    // must not fill the price / total / Paid Amount of the next booking
                    if (String($('#addroom').val() || '') !== String(roomId)) return;
                    syncLongTermRateDropdown();
                    updateSeasonalPrice();
                    refreshRateOptionLabels();
                    updateBreakfastNote();
                    syncLongTermStayCheckbox();
                    if (activeSinglePrice() !== null) {   // still the same room and rate: keep what staff typed
                        computeTotal();
                        $('#priceRateNote').text(SINGLE_EDITED_PRICE_NOTE);
                    }
                }

                // OTA / Channel and Manual Rate don't have their own rate
                // category (both are normally priced as Walk-in - see
                // RATE_OPT_CAT) - selecting either switches Rate / Per Night to
                // a manual, staff-typed amount instead: OTA rates are
                // negotiated per booking/channel, and Manual Rate exists
                // specifically so staff can type any one-off price, neither of
                // which follows the fixed room_rates categories.
                function isManualEntryPricing() {
                    const v = $('#bookingRoute').val();
                    return v === 'booking-channel' || v === 'manual_rate';
                }

                // Feeds a flat manual rate into the same weekday/weekend/season
                // hidden fields the automatic path uses, so computeTotal()'s
                // existing per-night math (getRoomRateDetails) just sees one
                // uniform rate for every night without needing its own branch.
                // Called on EVERY keystroke - must never itself rewrite #price
                // (that's the field being typed into) or a fallback/reformat
                // would fight the user's typing / block clearing the field.
                function syncManualEntryPrice() {
                    const manual = parseMoney($('#price').val()) || 0;
                    $('#price').data('base-price', manual);
                    $('#baseprice').val(manual.toFixed(2));
                    $('#weekdayRate').val(manual.toFixed(2));
                    $('#weekendRate').val(manual.toFixed(2));
                    $('#otherSeasonWeekdayRate').val(manual.toFixed(2));
                    $('#otherSeasonWeekendRate').val(manual.toFixed(2));
                    $('#walkinWeekdayRate').val(manual.toFixed(2));
                    $('#walkinWeekendRate').val(manual.toFixed(2));

                    computeTotal();
                    // Deliberately NOT calling calculateTotalPrice() here - it
                    // unconditionally rewrites #price FROM #baseprice, which is
                    // the opposite of what should happen while typing: #price
                    // is the thing being typed into, #baseprice just mirrors it.
                    // Calling it here reformatted/reset the field on every
                    // keystroke, making manual typing effectively impossible.
                }

                // Runs ONCE, only when switching the Room Rate dropdown TO
                // OTA / Channel or Manual Rate - unlocks the field and, only if
                // it's still empty/0 (e.g. this was the very first category
                // picked, before any auto-priced category ever ran), pre-fills
                // it with the Walk-in rate as a helpful starting point. Never
                // runs again from typing, so it can't fight the user clearing
                // the field to type a fresh number.
                function activateManualEntryPricing() {
                    $('#price').prop('readonly', false);
                    const isManualRateOpt = $('#bookingRoute').val() === 'manual_rate';
                    if (isManualRateOpt) $('#price').val(manualPriceTyped > 0 ? manualPriceTyped.toLocaleString('en-US') : '0.00');
                    $('#priceRateNote').text(isManualRateOpt ? 'Manually entered (Manual Price)' : 'Manually entered (OTA / Channel rate)');

                    // OTA / Channel starts from the Walk-in rate; Manual Price stays at 0 until a price is typed in
                    if (!isManualRateOpt && (parseMoney($('#price').val()) || 0) <= 0) {
                        const refSeason = countNightBreakdown().refSeason || 'lean';
                        const fallback = rateForCatDay('walk_in', 'weekday', refSeason) || rateForCatDay('walk_in', 'weekend', refSeason) || 0;
                        if (fallback > 0) $('#price').val(fallback.toFixed(2));
                    }
                    syncManualEntryPrice();
                }

                $('#price').off('input.otaManual').on('input.otaManual', function () {
                    if ($('#bookingRoute').val() === 'manual_rate') manualPriceTyped = parseMoney($(this).val()) || 0;
                    if (isManualEntryPricing()) syncManualEntryPrice();
                });

                // Percentage: like the fixed %-off categories (Tenant/VIP/...),
                // but the discount is a staff-typed percent taken off the
                // Walk-in rate instead of a preset room_rates row - computed
                // per night/season the same way the automatic categories are,
                // so it stays accurate across a weekday/weekend or
                // lean/peak-crossing stay.
                function isPercentagePricing() {
                    return $('#bookingRoute').val() === 'percentage';
                }

                function applyPercentagePricing() {
                    const pct = Math.max(0, Math.min(100, parseFloat($('#percentageRateInput').val()) || 0));
                    $('#priceRateNote').text(pct > 0 ? `${pct}% off Walk-in rate` : 'Percentage off Walk-in rate');

                    const refSeason = countNightBreakdown().refSeason || 'lean';
                    const otherSeason = refSeason === 'peak' ? 'lean' : 'peak';
                    const factor = 1 - (pct / 100);

                    const walkWeekdayRef = rateForCatDay('walk_in', 'weekday', refSeason);
                    const walkWeekendRef = rateForCatDay('walk_in', 'weekend', refSeason);
                    const walkWeekdayOther = rateForCatDay('walk_in', 'weekday', otherSeason);
                    const walkWeekendOther = rateForCatDay('walk_in', 'weekend', otherSeason);

                    const weekdayRate = walkWeekdayRef * factor;
                    const weekendRate = walkWeekendRef * factor;
                    const basePerNight = weekdayRate || weekendRate || 0;

                    $('#weekdayRate').val((weekdayRate || basePerNight).toFixed(2));
                    $('#weekendRate').val((weekendRate || basePerNight).toFixed(2));
                    $('#otherSeasonWeekdayRate').val(((walkWeekdayOther * factor) || weekdayRate).toFixed(2));
                    $('#otherSeasonWeekendRate').val(((walkWeekendOther * factor) || weekendRate).toFixed(2));
                    $('#walkinWeekdayRate').val((walkWeekdayRef || weekdayRate).toFixed(2));
                    $('#walkinWeekendRate').val((walkWeekendRef || weekendRate).toFixed(2));

                    $('#price').data('base-price', basePerNight);
                    $('#baseprice').val(basePerNight.toFixed(2));
                    $('#price').val(basePerNight.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ","));

                    computeTotal();
                    if (typeof calculateTotalPrice === 'function') calculateTotalPrice();
                }

                $('#percentageRateInput').off('input.pctRate change.pctRate').on('input.pctRate change.pctRate', function () {
                    if (isPercentagePricing()) applyPercentagePricing();
                });

                // Pool Villa has no weekday/weekend split and no room-type/
                // breakfast axes - just season x category x guest count. Still
                // writes into the SAME #weekdayRate/#weekendRate/
                // #otherSeasonWeekdayRate/#otherSeasonWeekendRate hidden fields
                // Main Hotel's path uses (weekday rate = weekend rate here),
                // so getRoomRateDetails()/computeTotal()'s existing per-night,
                // season-crossing-aware averaging logic is reused completely
                // unchanged - no second total-computation path to maintain.
                function updatePoolVillaSeasonalPrice() {
                    const guestCount = parseInt($('#maxOccupants').val(), 10);
                    const category = poolVillaCategory();

                    if (!Number.isInteger(guestCount) || guestCount < 1) {
                        $('#price').val('');
                        $('#priceRateNote').text('Enter Number of Guests to see the rate');
                        $('#price').data('base-price', 0);
                        $('#baseprice').val('0.00');
                        return;
                    }

                    const refSeason = countNightBreakdown().refSeason || 'lean';
                    const otherSeason = refSeason === 'peak' ? 'lean' : 'peak';

                    const refRate = poolVillaRateFor(refSeason, category, guestCount);
                    if (refRate === null) {
                        $('#price').val('');
                        const seasonLabel = refSeason === 'peak' ? 'Peak' : 'Off';
                        $('#priceRateNote').text(`No rate for ${guestCount} guests in ${seasonLabel} Season - use Manual Price`);
                        $('#price').data('base-price', 0);
                        $('#baseprice').val('0.00');
                        computeTotal();
                        if (typeof calculateTotalPrice === 'function') calculateTotalPrice();
                        return;
                    }

                    $('#priceRateNote').text('Auto from Pool Villa Rates');

                    const otherRate = poolVillaRateFor(otherSeason, category, guestCount);
                    const otherRateOrRef = otherRate === null ? refRate : otherRate;
                    const walkinRefRate = poolVillaRateFor(refSeason, 'walk_in', guestCount);
                    const walkinRefRateOrRef = walkinRefRate === null ? refRate : walkinRefRate;

                    $('#weekdayRate').val(refRate.toFixed(2));
                    $('#weekendRate').val(refRate.toFixed(2));
                    $('#otherSeasonWeekdayRate').val(otherRateOrRef.toFixed(2));
                    $('#otherSeasonWeekendRate').val(otherRateOrRef.toFixed(2));
                    $('#walkinWeekdayRate').val(walkinRefRateOrRef.toFixed(2));
                    $('#walkinWeekendRate').val(walkinRefRateOrRef.toFixed(2));

                    $('#price').data('base-price', refRate);
                    $('#baseprice').val(refRate.toFixed(2));
                    $('#price').val(refRate.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ","));

                    computeTotal();
                    if (typeof calculateTotalPrice === 'function') calculateTotalPrice();
                }

                function updateSeasonalPrice() {
                    if ($('#manualPriceToggle').is(':checked')) return;

                    if (isManualEntryPricing()) {
                        activateManualEntryPricing();
                        return;
                    }
                    if (isPercentagePricing()) {
                        applyPercentagePricing();
                        return;
                    }

                    if (isPoolVillaActive()) {
                        updatePoolVillaSeasonalPrice();
                        return;
                    }

                    const activeLongTermBand = LONG_TERM_BANDS.find((b) => b.category === longTermCategoryForNights(getStayNights()));
                    $('#priceRateNote').text(activeLongTermBand
                        ? `Long Term Stay rate (${activeLongTermBand.max === null ? activeLongTermBand.min + '+' : activeLongTermBand.min + '-' + activeLongTermBand.max} nights)`
                        : 'Auto from Room Rates');

                    const refSeason = countNightBreakdown().refSeason || 'lean';
                    const otherSeason = refSeason === 'peak' ? 'lean' : 'peak';

                    const weekdayRate = rateFor('weekday', refSeason);
                    const weekendRate = rateFor('weekend', refSeason);
                    const basePerNight = weekdayRate || weekendRate || 0;

                    // Always expose both rates so the total can bill each night at
                    // its own room_rates amount (Mon-Thu vs Fri-Sun).
                    $('#weekdayRate').val((weekdayRate || basePerNight).toFixed(2));
                    $('#weekendRate').val((weekendRate || basePerNight).toFixed(2));

                    // The OTHER season's rates, only actually used by
                    // getRoomRateDetails() when the stay crosses a season
                    // boundary - falls back to the reference rates otherwise.
                    const otherWeekdayRate = rateFor('weekday', otherSeason) || weekdayRate;
                    const otherWeekendRate = rateFor('weekend', otherSeason) || weekendRate;
                    $('#otherSeasonWeekdayRate').val(otherWeekdayRate.toFixed(2));
                    $('#otherSeasonWeekendRate').val(otherWeekendRate.toFixed(2));

                    // Walk-in reference rates so the breakdown can show the
                    // discount when a %-off category (tenant / vip / employee /
                    // senior) is selected.
                    $('#walkinWeekdayRate').val((rateForCatDay('walk_in', 'weekday', refSeason) || weekdayRate).toFixed(2));
                    $('#walkinWeekendRate').val((rateForCatDay('walk_in', 'weekend', refSeason) || weekendRate).toFixed(2));

                    $('#price').data('base-price', basePerNight);
                    $('#baseprice').val(basePerNight.toFixed(2));
                    $('#price').val(basePerNight.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ","));

                    computeTotal();
                    if (typeof calculateTotalPrice === 'function') {
                        calculateTotalPrice();
                    }
                }

                function handleAgencySelection() {
                    handleBookingRouteDependentFields($('#bookingRoute').val());
                }

                window._updateSeasonalPrice = recalcRates;
                recalcRates();

                $('#bookingRoute').off('change.roomRates').on('change.roomRates', function() {   // namespaced: the Manual Price reset handler above stays
                    recalcRates();
                    handleAgencySelection();
                });

                $('input[name="agencyPayer"]').off('change.priceUpdate').on('change.priceUpdate', recalcRates);

                // Pool Villa only: #maxOccupants is the actual guest-count
                // price driver here (see updatePoolVillaSeasonalPrice), not a
                // readonly room-capacity echo, so changing it must recompute
                // the rate the same way changing the room/category/dates does.
                $('#maxOccupants').off('input.poolVillaGuestCount').on('input.poolVillaGuestCount', function () {
                    if (isPoolVillaActive()) {
                        // Breakfast pax follows the guest count while it hasn't been hand-edited.
                        const $bf = $('#breakfastAdultQty');
                        const guests = parseInt($(this).val(), 10);
                        if ($('#includeBreakfast').is(':checked') && $bf.data('autoFromGuests') && Number.isInteger(guests) && guests > 0) {
                            $bf.val(guests);
                        }
                        recalcRates();
                    }
                });
                $('#breakfastAdultQty').off('input.poolVillaBfManual').on('input.poolVillaBfManual', function (e) {
                    if (isPoolVillaActive() && e.originalEvent) $(this).data('autoFromGuests', false);
                });

                // Breakfast selection now affects the room_rates rate.
                $('#includeBreakfast, #breakfastAdultQty, #breakfastKidQty')
                    .off('change.roomRate input.roomRate')
                    .on('change.roomRate input.roomRate', recalcRates);
            })
            .catch(err => {
                console.error('Error fetching room details:', err);
            });

            // Fetch Pending Bookings
            $.ajax({
                url: `/booking/get_pending_bookings?room_id=${roomId}`,
                method: 'GET',
                success: function (data) {
                    // console.log('Fetched unavailable dates:', data);
                    unavailableDates = data.map(booking => ({
                        start: booking.start_date,
                        end: booking.end_date
                    }));
                    // console.log('Processed unavailableDates:', unavailableDates);
                },
                error: function (err) {
                    console.error('Error fetching unavailable dates:', err);
                }
            });

            // Fetch Pending Bookings and Show in Modal if Available, BUT NOT if triggered from calendar
            if (!isCalendarAction) {
                $.ajax({
                    url: `/booking/get_pending_bookings?room_id=${roomId}`,
                    method: 'GET',
                    success: function (data) {
                        if (data.length > 0) {
                            let rows = '';
                            let unavailableDates = '';
                            let roomNumber = '';

                            data.forEach((booking, index) => {
                                const statusLabel = booking.status === 'pending' 
                                            ? `<span class="label label-info">Pending</span>` 
                                            : booking.status === 'check-In' 
                                            ? `<span class="label label-success">Check-in</span>` 
                                            : booking.status;

                                rows += `
                                    <tr style="background-color: #6c757d; color: #fff;">
                                        <td>${booking.name}</td>
                                        <td>${booking.start_date}</td>
                                        <td>${booking.end_date}</td>
                                       <td>${statusLabel}</td>
                                    </tr>
                                `;

                                unavailableDates += `${booking.start_date} to ${booking.end_date}`;
                                if (index < data.length - 1) {
                                    unavailableDates += ',<br>';
                                }
                                roomNumber = booking.ROOM_NUMBER;
                            });

                            // Show SweetAlert2 first
                            Swal.fire({
                                icon: 'info',
                                title: `Booked Dates for Room ${roomNumber}`,
                                html: `The following dates are booked for this room:<br>${unavailableDates}`,
                                confirmButtonText: 'OK',
                                backdrop: false
                            }).then(() => {
                                // After Swal is dismissed, show the modal
                                $('#pendingBookingsTableBody').html(rows);
                                // on its own at the end of the page, so it opens above Add Booking; closing it leaves Add Booking
                                // open (and the page behind it still not scrolling)
                                $('#pendingBookingsModal').appendTo('body')
                                    .off('hidden.bs.modal.underAdd')
                                    .on('hidden.bs.modal.underAdd', function () {
                                        if ($('#modal-addbooking').hasClass('show')) $('body').addClass('modal-open');
                                    })
                                    .modal('show');
                            });
                        }
                    },
                    error: function (err) {
                        Swal.fire({
                            icon: 'error',
                            title: 'Error!',
                            text: `Unable to fetch bookings: ${err.responseText || 'Unknown error'}`,
                            confirmButtonText: 'OK',
                            backdrop: false
                        });
                        console.error('Error fetching pending bookings:', err);
                    }
                });
            }

            // Clean up the flag after use
            if (isCalendarAction) {
                $(this).removeData('is-calendar-action');
            }

        } else {
            console.error('No room selected. Please select a room.');
        }
    });

    // Attach event listeners to recalculate price when values change
    document.getElementById('baseprice').addEventListener('input', calculateTotalPrice);
    document.getElementById('diffindays').addEventListener('input', calculateTotalPrice);

    $('#price').on('input', function () {
        if ($('#manualPriceToggle').is(':checked')) {
            computeTotal();
        }
    });

    // Guest Type / Guest Level removed from Add Booking - Nationality is used instead.

    // Add an event listener to clear guest fields when txtFullNameAdd changes
    document.getElementById('txtFullNameAdd').addEventListener('input', function() {
        // Clear the Customer ID and Contact Number fields
        document.getElementById('guestID').value = '';   // Clear the hidden Guest ID field
        if (window.ContactChannel) {
            window.ContactChannel.reset('#contactChannel', '#txtNumber');
        } else {
            document.getElementById('txtNumber').value = '';     // Clear the contact number field
        }

        // Only reset when the input field is completely cleared
        if (this.value.trim() === '') {
            showNationality('');
        }
    });

    // Prevent hiding if clicked inside search results
    document.getElementById('searchResults').addEventListener('mousedown', function (event) {
        event.preventDefault(); // Prevent blur event from firing
    });

    // Store the original parent of bookingRouteWrapper
    var $bookingRouteWrapper = $('#bookingRouteWrapper');
    var $singlePlaceholder = $('#bookingRouteSinglePlaceholder');
    var $groupPlaceholder = $('#bookingRouteGroupPlaceholder');
    var $agencySelectWrapper = $('#agencySelectWrapper');
    var $agencySinglePlaceholder = $('#agencySelectSinglePlaceholder');
    var $agencyGroupPlaceholder = $('#agencySelectGroupPlaceholder');

    function moveBookingRouteAndAgency() {
        if ($('#groupBookingCheckbox').is(':checked')) {
            $groupPlaceholder.append($bookingRouteWrapper);
            $agencyGroupPlaceholder.append($agencySelectWrapper);
        } else {
            $singlePlaceholder.append($bookingRouteWrapper);
            $agencySinglePlaceholder.append($agencySelectWrapper);
            $agencySelectWrapper.removeClass('col-lg-4 col-lg-3').addClass('col-lg-12');
        }
    }
    // Initial move on page load
    moveBookingRouteAndAgency();
    // Move on group booking checkbox change
    $('#groupBookingCheckbox').change(moveBookingRouteAndAgency);

    // Agency selection is now handled by the main bookingRoute change handler above

    // Clear fields when changing the floor
    $('#addFloor').change(function () {
        // Clear all relevant fields when floor is changed
        $('#addroom').val('').change(); // Reset the Room dropdown
        clearFields(); // Call function to clear other fields
    });

    // Clear fields when changing the room
    $('#addroom').change(function () {
        clearFields(); // Call function to clear fields
    });

    // Always recompute on any relevant change
    $(document).on('input change', 
        '#selectedRoomPrice, #diffindays, #breakfastAdultQty, #breakfastAdultPrice, #breakfastKidQty, #breakfastKidPrice, #pickupPrice, #dropoffPrice, #includePickup, #includeDropoff, input[name="selectedBlock"]',
        function () {
            if ($('#groupBookingCheckbox').is(':checked')) {
                computeGroupTotal();
            }
        }
    );

    // Calculate late check-out fee when check-out status changes
    let previousCheckoutStatus = $('#checkOutStatus').val();
    $('#checkOutStatus').on('focus', function () {
        previousCheckoutStatus = $(this).val();
    });
    $('#checkOutStatus').on('change', async function () {
        await handleLateCheckoutStatusChange(previousCheckoutStatus);
        previousCheckoutStatus = $(this).val();
    });

    // Calculate late check-out fee when modal opens
    $(document).on('shown.bs.modal', '#modal-addbooking', function() {
        // Calculate late check-out fee after modal is fully shown
        setTimeout(() => {
            updateWeekendPriceUI();
            calculateLateCheckoutFee();
        }, 100);
    });

    // Sync late checkout fee input with hidden field
    $(document).on('input', '#lateCheckoutFeeInput', function() {
        const value = parseFloat($(this).val()) || 0;
        $('#lateCheckoutFee').val(value);
        computeTotal();
    });

    // Bind events after DOM is fully loaded
    $(document).on('input change', `
        #baseprice, #price, #manualPriceToggle, #weekendPriceToggle,
        #weekdayRate, #weekendRate,
        #diffindays,
        #breakfastAdultQty, #breakfastAdultPrice,
        #breakfastKidQty, #breakfastKidPrice,
        #pickupPrice, #dropoffPrice,
        #includePickup, #includeDropoff,
        #includeExtraBed, #extraBedQty, #extraBedPrice,
        #includeBreakfast, #extraBfSinglePrice, #extraBfSingleKidQty, #extraBfSingleKidPrice
    `, function (e) {
        computeTotal();
    });

    // the adult number of the extra breakfast: the kids are what is left of the extras (and the other way round, see getSingleExtraBreakfast)
    $(document).off('input.extraBfAdult', '#extraBfSingleAdultQty').on('input.extraBfAdult', '#extraBfSingleAdultQty', function () {
        const pax = $('#includeBreakfast').is(':checked') ? (parseInt($('#breakfastAdultQty').val(), 10) || 0) : 0;
        const extras = Math.max(0, pax - includedBreakfast());
        const a = Math.min(extras, Math.max(0, parseInt($(this).val(), 10) || 0));
        $('#extraBfSingleKidQty').val(extras - a);
        computeTotal();
    });

    // Explicitly bind for room change
    $('#addroom').on('change', function () {
        // console.log('🟡 Room selection changed — recomputing...');
        computeTotal();
    });
    $('#daterange').on('change', function () {
        updateWeekendPriceUI();
        refreshSeasonalPrice();
        computeTotal();
    });

    // Toggle voucher buttons - removed group voucher functionality
    // $('#groupBookingCheckbox').on('change', toggleVoucherButtons);
    // toggleVoucherButtons();

    // Voucher generation buttons
    $('#btnGenerateVoucherPreview').on('click', function () {
        // Determine if this is a direct reservation based on the flag
        const isDirectReservation = $('#directReservationFlag').val() === 'true';

        // Get the raw text values from the elements and remove commas
        let computedTotalRaw = $('#computedTotal').text().trim().replace(/,/g, '');
        let computedBalanceRaw = $('#computedBalance').text().trim().replace(/,/g, '');
        let computedPaidAmountRaw = $('#computedPaidAmount').text().trim().replace(/,/g, '');
        
        // Fallback: If values are empty, try to get from paidAmount field
        if (!computedPaidAmountRaw || computedPaidAmountRaw === '0.00') {
            const paidAmountValue = $('#paidAmount').val() || $('#paidAmountHidden').val() || '0';
            computedPaidAmountRaw = parseFloat(paidAmountValue.toString().replace(/,/g, '')).toFixed(2);
        }
        
        // If still empty or 0, use computed from total
        if (!computedTotalRaw || computedTotalRaw === '0.00') {
            const rateDetails = typeof getRoomRateDetails === 'function'
                ? getRoomRateDetails()
                : null;
            const subtotal = rateDetails
                ? rateDetails.roomCharges
                : (parseFloat($('#price').val().toString().replace(/,/g, '')) || 0) * (parseInt($('#diffindays').val()) || 1);
            computedTotalRaw = subtotal.toFixed(2);
        }
        
        // Always recalculate balance from total and paidAmount to ensure accuracy
        const totalValue = parseFloat(computedTotalRaw.replace(/,/g, '')) || 0;
        const paidValue = parseFloat(computedPaidAmountRaw.replace(/,/g, '')) || 0;
        const balance = totalValue - paidValue;
        computedBalanceRaw = Math.max(0, balance).toFixed(2);

      // Calculate room charges and services
      const rateDetails = typeof getRoomRateDetails === 'function'
          ? getRoomRateDetails()
          : null;
      const roomCharges = rateDetails
          ? Math.round(rateDetails.roomCharges * 100) / 100
          : Math.round(((parseFloat(($('#price').val() || '0').toString().replace(/[,\s₱₹$]/g, '')) || 0) * (parseInt($('#diffindays').val()) || 1)) * 100) / 100;
      const nights = rateDetails ? rateDetails.nights : (parseInt($('#diffindays').val()) || 1);
      const roomRate = rateDetails ? rateDetails.roomRate : (parseFloat(($('#price').val() || '0').toString().replace(/[,\s₱₹$]/g, '')) || 0);
      
      // Debug logging
      console.log('Voucher Calculation Debug:', {
        roomRate: roomRate,
        nights: nights,
        roomCharges: roomCharges
      });
      
      const breakfastAdultQty = parseInt($('#breakfastAdultQty').val()) || 0;
      const breakfastAdultPrice = parseFloat($('#breakfastAdultPrice').val().toString().replace(/,/g, '')) || 0;
      const breakfastKidQty = parseInt($('#breakfastKidQty').val()) || 0;
      const breakfastKidPrice = parseFloat($('#breakfastKidPrice').val().toString().replace(/,/g, '')) || 0;
      const breakfastTotal = parseFloat(((breakfastAdultQty * breakfastAdultPrice) + (breakfastKidQty * breakfastKidPrice)).toFixed(2));
      
      const pickup = $('#includePickup').is(':checked') ? (parseFloat($('#pickupPrice').val().toString().replace(/,/g, '')) || 0) : 0;
      const dropoff = $('#includeDropoff').is(':checked') ? (parseFloat($('#dropoffPrice').val().toString().replace(/,/g, '')) || 0) : 0;
      const lateCheckoutFee = parseFloat($('#lateCheckoutFee').val().toString().replace(/,/g, '')) || 0;
      // Exclude late checkout fee from servicesTotal as it's displayed separately
      const extraBedQtyNow = $('#includeExtraBed').is(':checked') ? Math.max(0, parseInt($('#extraBedQty').val(), 10) || 0) : 0;
      const extraBedPriceNow = $('#includeExtraBed').is(':checked') ? (parseFloat(($('#extraBedPrice').val() || '0').toString().replace(/,/g, '')) || 0) : 0;
      const extraBfNow = getSingleExtraBreakfast();
      const extraBedNightsNow = getStayNights();
      const servicesTotal = parseFloat((breakfastTotal + pickup + dropoff + extraBfNow.total + extraBedQtyNow * extraBedPriceNow * extraBedNightsNow).toFixed(2));

      const bookingData = {
        voucherNo: $('#voucherNo').val(),
        fullname: $('#bookingRoute').val() === 'agency' 
          ? $('#agencySelect option:selected').text() 
          : $('#txtFullNameAdd').val(),
        contactNumber: (window.ContactChannel
          ? window.ContactChannel.getValue('#contactChannel', '#txtNumber')
          : $('#txtNumber').val()),
        dateFrom: $('#daterange').val().split(' to ')[0],
        dateTo: $('#daterange').val().split(' to ')[1].split('(')[0].trim(),
        bedCount: $('#bedCount').val(),
        roomNumber: isDirectReservation ? 'NO ROOM ASSIGNED' : $('#addroom option:selected').text(),
        roomView: isDirectReservation ? 'N/A' : $('#room_type').val(),
        roomType: isDirectReservation ? 'NO ROOM ASSIGNED' : $('#room_type_hidden').val(),
        roomRate: $('#price').val(),
        breakfastAdult: $('#breakfastAdultQty').val(),
        breakfastAdultPrice: $('#breakfastAdultPrice').val(),
        breakfastKid: $('#breakfastKidQty').val(),
        breakfastKidPrice: $('#breakfastKidPrice').val(),
        pickup: $('#includePickup').is(':checked') ? $('#pickupPrice').val() : 0,
        dropoff: $('#includeDropoff').is(':checked') ? $('#dropoffPrice').val() : 0,
        remarks: $('#bookingRemarks').val(),
        total: computedTotalRaw,
        balance: computedBalanceRaw,
        paidAmount: computedPaidAmountRaw,
        checkInStatus: $('#checkInStatus').val(),
        checkOutStatus: $('#checkOutStatus').val(),
        lateCheckoutFee: $('#lateCheckoutFee').val(),
        reservationFee: $('#includeReservationFee').is(':checked') ? $('#reservationFeeAmount').val() : 0,
        discount: $('#includeDiscount').is(':checked') ? $('#discountAmount').val() : 0,
        roomCharges: roomCharges.toFixed(2),
        servicesTotal: servicesTotal.toFixed(2),
        extraBedQty: extraBedQtyNow,
        extraBedPrice: extraBedPriceNow,
        extraBedNights: extraBedNightsNow,
        extraBfQty: extraBfNow.qty,
        extraBfTotal: extraBfNow.total,
        extraBfAdultQty: extraBfNow.adultQty,
        extraBfAdultTotal: extraBfNow.adultTotal,
        extraBfKidQty: extraBfNow.kidQty,
        extraBfKidTotal: extraBfNow.kidTotal,
        directReservationFlag: isDirectReservation ? 'true' : 'false',
      };
        
        const form = $('<form>', {
            method: 'POST',
            action: '/booking/generate-voucher',
            target: '_blank'
        });

        for (let key in bookingData) {
            form.append($('<input>', {
                type: 'hidden',
                name: key,
                value: bookingData[key]
            }));
        }

        $('body').append(form);
        form.submit();
        form.remove();
    });

    // Group voucher button removed - functionality commented out
    // $('#btnGenerateGroupVoucherPreview').on('click', function () {
    //     // Collect group booking data
    //     const groupName = $('#groupName').val();
    //     const groupContact = $('#groupContact').val();
    //     const daterange = $('#daterange').val();
    //     const dateFrom = daterange.split(' to ')[0];
    //     const dateTo = daterange.split(' to ')[1].split('(')[0].trim();
    //     const selectedRooms = $('#selectedBlock').val();
    //     const selectedRoomPrice = $('#selectedRoomPrice').val();
    //     const roomNumbers = selectedRooms ? selectedRooms.split(',').map(r => r.trim()) : [];
    //     const roomTypes = $('#room_type_hidden').val(); // You may want to collect all types if per room
    //     const total = $('#computedTotal').text();
    //     const remarks = $('#bookingRemarks').val();
    //     const voucherNo = $('#voucherNo').val();
    //     // Add breakfast/pickup/dropoff fields
    //     const breakfastAdult = $('#breakfastAdultQty').val();
    //     const breakfastKid = $('#breakfastKidQty').val();
    //     const pickup = $('#includePickup').is(':checked') ? $('#pickupPrice').val() : 0;
    //     const dropoff = $('#includeDropoff').is(':checked') ? $('#dropoffPrice').val() : 0;
    //     const reservationFee = $('#includeReservationFee').is(':checked') ? $('#reservationFeeAmount').val() : 0;
    //     const discount = $('#includeDiscount').is(':checked') ? $('#discountAmount').val() : 0;
    //     const checkOutStatus = $('#checkOutStatus').val();
    //     const lateCheckoutFee = $('#lateCheckoutFee').val();

    //     // Compose a summary string for room numbers/types
    //     let roomSummary = '';
    //     if (roomNumbers.length > 0) {
    //         roomSummary = roomNumbers.join(', ');
    //     }

    //     // Compose group voucher data
    //     const groupVoucherData = {
    //         voucherNo,
    //         groupName,
    //         groupContact,
    //         dateFrom,
    //         dateTo,
    //         roomSummary,
    //         total,
    //         remarks,
    //         breakfastAdult,
    //         breakfastKid,
    //         pickup,
    //         dropoff,
    //         reservationFee,
    //         discount,
    //         checkOutStatus,
    //         lateCheckoutFee
    //     };

    //     // Submit to backend
    //     const form = $('<form>', {
    //         method: 'POST',
    //         action: '/booking/generate-group-voucher',
    //         target: '_blank'
    //     });

    //     for (let key in groupVoucherData) {
    //         form.append($('<input>', {
    //             type: 'hidden',
    //             name: key,
    //             value: groupVoucherData[key]
    //         }));
    //     }

    //     $('body').append(form);
    //     form.submit();
    //     form.remove();
    // });

    // Event listener for selected block changes
    $(document).on('change', 'input[name="selectedBlock"]', function () {
        // Hide lang, wag i-empty!
        $('#availableRoomsBlock').hide();
        computeGroupTotal;
    });
});
