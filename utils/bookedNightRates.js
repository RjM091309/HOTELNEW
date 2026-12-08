// The price of each night of a booking. A bill only saves one price per night (the average of the stay), so the
// weekday / weekend (and season) prices are read back from Room Rates: they are used only when one rate of the room
// adds up exactly to the saved price. A price that was typed or edited matches none, and then the saved price stands.
const { queryDatabasePromise } = require('../config/database');
const RoomRatesModel = require('../models/roomRatesModel');

const CONTRACTED_OFF = 200;   // the "Contracted Rate" tick takes this off every night

const dateOf = (text) => {
  const [y, m, d] = String(text).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);

const fitsPrice = (prices, rate) => Math.abs(prices.reduce((a, b) => a + b, 0) / prices.length - rate) <= 0.011;
// 'YYYY-MM-DD' of a check-in given as a date or as 'YYYY-MM-DD hh:mm:ss'
const dayText = (value) => (value instanceof Date
  ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  : String(value || '').slice(0, 10));

// What a booking keeps of the prices sent by the form: JSON { from, prices }, or null when they do not add up.
function nightRatesToSave(sent, checkIn, nights, rate) {
  let prices = sent;
  if (typeof prices === 'string') {
    try { prices = JSON.parse(prices); } catch (_) { return null; }
  }
  const count = parseInt(nights, 10);
  if (!Array.isArray(prices) || prices.length !== count || count > 400) return null;
  prices = prices.map(Number);
  if (!prices.every((p) => p > 0) || !fitsPrice(prices, Number(rate))) return null;
  return JSON.stringify({ from: dayText(checkIn), prices });
}

// The saved prices of a booking, while they still describe it (same check-in date and same price per night).
function savedNightRates(text, checkIn, nights, rate) {
  let saved;
  try { saved = JSON.parse(text || 'null'); } catch (_) { return null; }
  if (!saved || saved.from !== dayText(checkIn) || !Array.isArray(saved.prices) || saved.prices.length < nights) return null;
  const prices = saved.prices.slice(0, nights).map(Number);   // a shortened stay keeps the first nights
  return fitsPrice(prices, rate) ? prices : null;
}

// Returns one price per night (from the check-in date), or null when neither the saved prices nor Room Rates explain
// the saved price.
async function bookedNightRates({ bookingId, propertyId, checkIn, nights, rate }) {
  if (!(nights > 0) || !(rate > 0)) return null;
  const [kept] = await queryDatabasePromise('SELECT NIGHT_RATES FROM billing WHERE BOOKING_ID = ? AND ACTIVE = 1 ORDER BY IDNo LIMIT 1', [bookingId]);
  const typed = savedNightRates(kept && kept.NIGHT_RATES, checkIn, nights, rate);
  if (typed) return typed;
  const [booking] = await queryDatabasePromise(
    `SELECT b.BOOKING_CHANNEL, b.IS_CONTRACTED_RATE, b.GUESTS_COUNT, b.PROPERTY_ID, r.ROOM_TYPE_ID, p.GUEST_PRICING,
            (SELECT COALESCE(SUM(bs.QTY), 0) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1 AND bs.SERVICE_ID IN (74, 75)) AS BREAKFASTS
       FROM booking b
       LEFT JOIN room r ON r.IDNo = b.ROOM_ID
       LEFT JOIN property p ON p.IDNo = b.PROPERTY_ID
      WHERE b.IDNo = ?`, [bookingId]);
  if (!booking) return null;

  const seasons = await RoomRatesModel.getSeasonMonthMap(propertyId || booking.PROPERTY_ID);
  const days = Array.from({ length: nights }, (_, i) => addDays(dateOf(checkIn), i))
    .map((date) => ({ season: RoomRatesModel.seasonForDate(date, seasons), dayRange: RoomRatesModel.dayRangeForDate(date) }));

  const channel = String(booking.BOOKING_CHANNEL || '').toLowerCase().replace(/-/g, '_').replace(/^senior$/, 'senior_special') || 'walk_in';
  const candidates = [];   // { score, prices }
  if (Number(booking.GUEST_PRICING) === 1) {
    // Pool Villa: season x walk-in / agency x number of guests
    const rows = await queryDatabasePromise('SELECT SEASON, CATEGORY, GUEST_COUNT, AMOUNT FROM pool_villa_rates');
    const table = new Map(rows.map((r) => [`${r.SEASON}|${r.CATEGORY}|${r.GUEST_COUNT}`, Number(r.AMOUNT)]));
    for (const key of new Set(rows.map((r) => `${r.CATEGORY}|${r.GUEST_COUNT}`))) {
      const [category, guests] = key.split('|');
      candidates.push({
        score: (category === channel ? 2 : 0) + (Number(guests) === Number(booking.GUESTS_COUNT) ? 1 : 0),
        prices: days.map((d) => table.get(`${d.season}|${category}|${guests}`))
      });
    }
  } else if (booking.ROOM_TYPE_ID) {
    const rows = await queryDatabasePromise('SELECT SEASON, CATEGORY, DAY_RANGE, BREAKFAST, AMOUNT FROM room_rates WHERE ROOM_TYPE_ID = ?', [booking.ROOM_TYPE_ID]);
    const table = new Map(rows.map((r) => [`${r.SEASON}|${r.CATEGORY}|${r.DAY_RANGE}|${r.BREAKFAST}`, Number(r.AMOUNT)]));
    const breakfasts = Number(booking.BREAKFASTS) || 0;
    const tier = breakfasts >= 2 ? 'two' : breakfasts === 1 ? 'one' : 'no';
    const offsets = Number(booking.IS_CONTRACTED_RATE) === 1 ? [CONTRACTED_OFF, 0] : [0];
    for (const key of new Set(rows.map((r) => `${r.CATEGORY}|${r.BREAKFAST}`))) {
      const [category, breakfast] = key.split('|');
      for (const off of offsets) {
        candidates.push({
          score: (category === channel ? 2 : 0) + (breakfast === tier ? 1 : 0),
          prices: days.map((d) => {
            const amount = table.get(`${d.season}|${category}|${d.dayRange}|${breakfast}`);
            return amount === undefined ? undefined : amount - off;
          })
        });
      }
    }
  }

  const fits = candidates.filter((c) => c.prices.every((p) => p > 0) && Math.abs(c.prices.reduce((a, b) => a + b, 0) / nights - rate) <= 0.011);
  if (!fits.length) return null;
  const best = Math.max(...fits.map((c) => c.score));
  const top = fits.filter((c) => c.score === best);
  // two equally likely rates that price the nights differently: not certain, so the saved price stands
  return top.every((c) => c.prices.join() === top[0].prices.join()) ? top[0].prices : null;
}

module.exports = { bookedNightRates, nightRatesToSave, savedNightRates, dateOf, addDays };
