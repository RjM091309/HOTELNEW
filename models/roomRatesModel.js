const { queryDatabasePromise } = require('../config/database');
const { isValidAxes } = require('../config/roomRates');

class RoomRatesModel {
  // Returns all rate cells as a nested map:
  //   rates[season][category][dayRange][roomTypeId][breakfast] = amount
  // room_rates has no PROPERTY_ID of its own - scoped transitively via
  // ROOM_TYPE_ID -> room_type.PROPERTY_ID (join below). propertyId is optional
  // since the Room Rates admin page's controller (c_room_rates.js) is outside
  // this slice's scope and hasn't been threaded yet; passing it engages the filter.
  static async getAll(propertyId) {
    const params = [];
    let propertyFilter = '';
    if (propertyId) {
      propertyFilter = 'WHERE rt.PROPERTY_ID = ?';
      params.push(propertyId);
    }
    const rows = await queryDatabasePromise(
      `SELECT rr.SEASON, rr.CATEGORY, rr.DAY_RANGE, rr.ROOM_TYPE_ID, rr.BREAKFAST, rr.AMOUNT
       FROM room_rates rr
       JOIN room_type rt ON rt.IDNo = rr.ROOM_TYPE_ID
       ${propertyFilter}`,
      params
    );

    const map = {};
    for (const r of rows) {
      const rt = String(r.ROOM_TYPE_ID);
      map[r.SEASON] = map[r.SEASON] || {};
      map[r.SEASON][r.CATEGORY] = map[r.SEASON][r.CATEGORY] || {};
      map[r.SEASON][r.CATEGORY][r.DAY_RANGE] = map[r.SEASON][r.CATEGORY][r.DAY_RANGE] || {};
      map[r.SEASON][r.CATEGORY][r.DAY_RANGE][rt] = map[r.SEASON][r.CATEGORY][r.DAY_RANGE][rt] || {};
      map[r.SEASON][r.CATEGORY][r.DAY_RANGE][rt][r.BREAKFAST] = Number(r.AMOUNT);
    }
    return map;
  }

  // Month-of-year (1-12) -> season ('lean'/'peak'), a fixed recurring
  // assignment (not tied to any specific year). Every missing month
  // defensively defaults to 'lean'. map[month] stays a plain season string
  // for backward compatibility with every existing caller (client-side
  // copies included) - the optional mid-month override lives in the
  // sibling `splits` object instead, so code that never learned about it
  // keeps working exactly as before (whole-month assignment only).
  // Per property: each property has its own 12 month rows. No propertyId falls
  // back to the default property (Main Hotel).
  static async getSeasonMonthMap(propertyId = null) {
    const rows = await queryDatabasePromise(
      `SELECT MONTH_NO, SEASON, SPLIT_DAY, SPLIT_SEASON FROM room_rate_season_months
       WHERE PROPERTY_ID = COALESCE(?, (SELECT IDNo FROM property WHERE IS_DEFAULT = 1 LIMIT 1))`,
      [propertyId || null]
    );
    const map = {};
    for (let m = 1; m <= 12; m++) map[m] = 'lean';
    const splits = {};
    for (const r of rows) {
      map[r.MONTH_NO] = r.SEASON;
      if (r.SPLIT_DAY && r.SPLIT_SEASON) {
        splits[r.MONTH_NO] = { day: Number(r.SPLIT_DAY), season: r.SPLIT_SEASON };
      }
    }
    map.splits = splits;
    return map;
  }

  // Which season a given date falls under, per the admin-assigned map - the
  // month's base SEASON, unless that month has a split (see
  // getSeasonMonthMap) and this date's day-of-month has reached the split
  // day, in which case the split's season takes over for the rest of the
  // month.
  static seasonForDate(date, monthSeasonMap) {
    const month = date.getMonth() + 1;
    const split = monthSeasonMap && monthSeasonMap.splits && monthSeasonMap.splits[month];
    if (split && date.getDate() >= split.day) return split.season;
    return (monthSeasonMap && monthSeasonMap[month]) || 'lean';
  }

  // ---- custom rate categories (per property), amounts stored in room_rates as CATEGORY 'custom_<id>'
  static async listCustom(propertyId) {
    if (!propertyId) return [];
    const rows = await queryDatabasePromise(
      `SELECT IDNo, LABEL FROM rate_category WHERE PROPERTY_ID = ? AND ACTIVE = 1 ORDER BY IDNo`, [propertyId]);
    return rows.map((r) => ({ id: r.IDNo, key: `custom_${r.IDNo}`, label: r.LABEL, custom: true }));
  }

  // copyFrom: an existing category key whose amounts start the new one off (so it is not an empty table)
  static async createCustom(propertyId, label, userId = null, copyFrom = '') {
    const name = String(label || '').trim().slice(0, 60);
    if (!name) throw new Error('Give the rate a name.');
    const dupe = await queryDatabasePromise(
      `SELECT IDNo FROM rate_category WHERE PROPERTY_ID = ? AND ACTIVE = 1 AND LOWER(LABEL) = LOWER(?) LIMIT 1`, [propertyId, name]);
    if (dupe.length) throw new Error('A rate with that name already exists.');
    const ins = await queryDatabasePromise(
      `INSERT INTO rate_category (PROPERTY_ID, LABEL, CREATED_BY) VALUES (?, ?, ?)`, [propertyId, name, userId]);
    const key = `custom_${ins.insertId}`;
    if (copyFrom && /^[a-z_0-9]+$/.test(copyFrom)) {
      await queryDatabasePromise(
        `INSERT INTO room_rates (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT, UPDATED_BY)
         SELECT rr.SEASON, ?, rr.DAY_RANGE, rr.ROOM_TYPE_ID, rr.BREAKFAST, rr.AMOUNT, ?
           FROM room_rates rr JOIN room_type rt ON rt.IDNo = rr.ROOM_TYPE_ID
          WHERE rr.CATEGORY = ? AND rt.PROPERTY_ID = ?`, [key, userId, copyFrom, propertyId]);
    }
    return { id: ins.insertId, key, label: name };
  }

  static async renameCustom(propertyId, id, label) {
    const name = String(label || '').trim().slice(0, 60);
    if (!name) throw new Error('Give the rate a name.');
    const r = await queryDatabasePromise(`UPDATE rate_category SET LABEL = ? WHERE IDNo = ? AND PROPERTY_ID = ? AND ACTIVE = 1`, [name, id, propertyId]);
    return r.affectedRows > 0;
  }

  // Removed from every dropdown; bookings already made keep the price they were saved with.
  static async removeCustom(propertyId, id) {
    const r = await queryDatabasePromise(`UPDATE rate_category SET ACTIVE = 0 WHERE IDNo = ? AND PROPERTY_ID = ?`, [id, propertyId]);
    return r.affectedRows > 0;
  }

  // Booking source / route -> room_rates.CATEGORY. Unknown -> walk_in.
  static categoryFromBookingRoute(route) {
    const r = String(route || '').toLowerCase();
    if (/^custom_\d+$/.test(r)) return r;
    if (r === 'agency') return 'agency';
    if (r === 'contracted') return 'contracted';
    if (r === 'tenant') return 'tenant';
    if (r === 'vip') return 'vip';
    if (r === 'employee') return 'employee';
    if (r === 'senior' || r === 'senior_special' || r === 'special') return 'senior_special';
    return 'walk_in';
  }

  // Breakfast persons -> room_rates.BREAKFAST key
  static breakfastKey(persons) {
    const n = Number(persons) || 0;
    if (n >= 2) return 'two';
    if (n === 1) return 'one';
    return 'no';
  }

  // The rate slice for one room type, so the client can pick weekday/weekend +
  // breakfast without another round-trip:
  //   slice.rates[season][category][dayRange][breakfast] = amount
  // room_rates is keyed by the FK room_rates.ROOM_TYPE_ID -> room_type.IDNo.
  static async getRatesForRoomType(roomTypeId) {
    const rows = await queryDatabasePromise(
      `SELECT SEASON, CATEGORY, DAY_RANGE, BREAKFAST, AMOUNT
         FROM room_rates
        WHERE ROOM_TYPE_ID = ?`,
      [roomTypeId]
    );
    const map = {};
    for (const r of rows) {
      map[r.SEASON] = map[r.SEASON] || {};
      map[r.SEASON][r.CATEGORY] = map[r.SEASON][r.CATEGORY] || {};
      map[r.SEASON][r.CATEGORY][r.DAY_RANGE] = map[r.SEASON][r.CATEGORY][r.DAY_RANGE] || {};
      map[r.SEASON][r.CATEGORY][r.DAY_RANGE][r.BREAKFAST] = Number(r.AMOUNT);
    }
    return { roomTypeId, rates: map };
  }

  // Single nightly amount from the matrix. Returns null when the cell is unknown.
  static async resolveNightlyRate({ roomTypeId, category, dayRange, breakfast, breakfastPersons, season }) {
    const se = season || 'lean';
    const cat = category || 'walk_in';
    const dr = dayRange === 'weekend' ? 'weekend' : 'weekday';
    const bf = breakfast || this.breakfastKey(breakfastPersons);
    const rows = await queryDatabasePromise(
      `SELECT AMOUNT FROM room_rates
       WHERE SEASON = ? AND CATEGORY = ? AND DAY_RANGE = ? AND ROOM_TYPE_ID = ? AND BREAKFAST = ?
       LIMIT 1`,
      [se, cat, dr, roomTypeId, bf]
    );
    return rows.length ? Number(rows[0].AMOUNT) : null;
  }

  // Resolves which room_type is "king" / "queen" by name - same heuristic the
  // startup migration uses to seed ROOM_TYPE_ID (see startupMigrations.js) -
  // so a King/Queen bed-type aggregate (Room Checker only tracks counts, not
  // specific room types) can look up a rate keyed by ROOM_TYPE_ID.
  // Previously scanned ALL room_types system-wide with no property filter -
  // once Pool Villa room_types exist this would blend both properties' king/
  // queen rates into one. propertyId is optional since the only caller chain
  // (bookingModel.js's Room Checker, outside this slice's scope) hasn't been
  // threaded yet; passing it scopes the scan to one property.
  static async getBedRoomTypeIds(propertyId) {
    const params = [];
    let propertyFilter = '';
    if (propertyId) {
      propertyFilter = 'AND PROPERTY_ID = ?';
      params.push(propertyId);
    }
    const rows = await queryDatabasePromise(`SELECT IDNo, NAME FROM room_type WHERE ACTIVE = 1 ${propertyFilter} ORDER BY IDNo`, params);
    let kingTypeId = null;
    let queenTypeId = null;
    for (const t of rows) {
      const n = String(t.NAME || '').toLowerCase();
      if (n.includes('queen') && queenTypeId == null) queenTypeId = t.IDNo;
      else if (n.includes('king') && kingTypeId == null) kingTypeId = t.IDNo;
    }
    return { kingTypeId, queenTypeId };
  }

  // Monday-Thursday = weekday, Friday-Sunday = weekend (config/roomRates.js DAY_RANGES).
  static dayRangeForDate(date) {
    const day = date.getDay();
    return (day >= 1 && day <= 4) ? 'weekday' : 'weekend';
  }

  // Total for ONE room of roomTypeId across every night from startDate
  // (inclusive) to endDate (exclusive) - splits weekday/weekend AND
  // lean/peak season PER NIGHT instead of one flat rate for the whole stay,
  // since a stay crossing e.g. Wed into Fri (day-range) or Oct 31 into Nov 1
  // (season) needs each night billed at its own actual rate.
  static async getStayTotalForRoomType({ startDate, endDate, roomTypeId, category, breakfast, monthSeasonMap }) {
    if (!roomTypeId) {
      return {
        total: 0, nights: 0, nightlyRate: 0, weekdayRate: 0, weekendRate: 0, weekdayNights: 0, weekendNights: 0,
        leanNights: 0, peakNights: 0
      };
    }
    const seasonMap = monthSeasonMap || await this.getSeasonMonthMap();
    const [leanWeekday, leanWeekend, peakWeekday, peakWeekend] = await Promise.all([
      this.resolveNightlyRate({ roomTypeId, category, dayRange: 'weekday', breakfast, season: 'lean' }),
      this.resolveNightlyRate({ roomTypeId, category, dayRange: 'weekend', breakfast, season: 'lean' }),
      this.resolveNightlyRate({ roomTypeId, category, dayRange: 'weekday', breakfast, season: 'peak' }),
      this.resolveNightlyRate({ roomTypeId, category, dayRange: 'weekend', breakfast, season: 'peak' })
    ]);
    const ratesBySeasonDay = {
      lean: { weekday: leanWeekday || 0, weekend: leanWeekend || 0 },
      peak: { weekday: peakWeekday || 0, weekend: peakWeekend || 0 }
    };
    let total = 0;
    let weekdayNights = 0;
    let weekendNights = 0;
    let leanNights = 0;
    let peakNights = 0;
    const cursor = new Date(startDate);
    const end = new Date(endDate);
    let startSeason = null;
    while (cursor < end) {
      const dayRange = this.dayRangeForDate(cursor);
      const season = this.seasonForDate(cursor, seasonMap);
      if (startSeason === null) startSeason = season;
      if (dayRange === 'weekend') weekendNights++; else weekdayNights++;
      if (season === 'peak') peakNights++; else leanNights++;
      total += ratesBySeasonDay[season][dayRange];
      cursor.setDate(cursor.getDate() + 1);
    }
    const nights = weekdayNights + weekendNights;
    // Single "reference" weekday/weekend rate for backward-compatible display
    // (e.g. Room Checker's summary text) - the stay's start-date season, same
    // convention used for group booking's check-in-date season resolution.
    const refSeason = startSeason || 'lean';
    return {
      total,
      nights,
      nightlyRate: nights > 0 ? total / nights : 0,
      weekdayRate: ratesBySeasonDay[refSeason].weekday,
      weekendRate: ratesBySeasonDay[refSeason].weekend,
      weekdayNights,
      weekendNights,
      leanNights,
      peakNights,
      leanWeekdayRate: ratesBySeasonDay.lean.weekday,
      leanWeekendRate: ratesBySeasonDay.lean.weekend,
      peakWeekdayRate: ratesBySeasonDay.peak.weekday,
      peakWeekendRate: ratesBySeasonDay.peak.weekend
    };
  }

  // King + Queen stay totals together - what Room Checker's Summary quotes.
  // breakfast is now baked into which rate column gets used (no/one/two),
  // not a separate add-on charge - see room_checker.js/recomputeRateSummaryTotals.
  // Also returns the weekday/weekend rate + night-count breakdown behind
  // each total, so the UI can show staff how the (possibly mixed) average
  // was actually arrived at instead of just the blended number.
  static async getRoomCheckerRates({ startDate, endDate, category, breakfast, propertyId }) {
    const [{ kingTypeId, queenTypeId }, monthSeasonMap] = await Promise.all([
      this.getBedRoomTypeIds(propertyId),
      this.getSeasonMonthMap(propertyId)
    ]);
    // Also fetch the "no breakfast" baseline for the same room/category/range
    // regardless of which tier is actually selected - the difference between
    // it and the selected tier's total is exactly how much of that tier's
    // rate is breakfast, baked into the room rate rather than billed
    // separately (see recomputeRateSummaryTotals's bakedInBreakfastTotal).
    // No extra query when "no" is already what's selected - same call, reused.
    const noBreakfastCalls = breakfast === 'no' || !breakfast
      ? null
      : Promise.all([
        this.getStayTotalForRoomType({ startDate, endDate, roomTypeId: kingTypeId, category, breakfast: 'no', monthSeasonMap }),
        this.getStayTotalForRoomType({ startDate, endDate, roomTypeId: queenTypeId, category, breakfast: 'no', monthSeasonMap })
      ]);
    const [king, queen, noBreakfastPair] = await Promise.all([
      this.getStayTotalForRoomType({ startDate, endDate, roomTypeId: kingTypeId, category, breakfast, monthSeasonMap }),
      this.getStayTotalForRoomType({ startDate, endDate, roomTypeId: queenTypeId, category, breakfast, monthSeasonMap }),
      noBreakfastCalls
    ]);
    const [kingNoBreakfast, queenNoBreakfast] = noBreakfastPair || [king, queen];
    // the other categories of the property (the VIP ones of Clark Central) priced the same way, from their own rate cards
    let extra = [];
    if (kingTypeId != null && queenTypeId != null) {
      const cats = await require('../helpers/roomCategory').extraCategories(propertyId, kingTypeId, queenTypeId);
      extra = await Promise.all(cats.map(async (c) => {
        const sel = await this.getStayTotalForRoomType({ startDate, endDate, roomTypeId: c.id, category, breakfast, monthSeasonMap });
        const nb = (breakfast === 'no' || !breakfast) ? sel
          : await this.getStayTotalForRoomType({ startDate, endDate, roomTypeId: c.id, category, breakfast: 'no', monthSeasonMap });
        return {
          id: c.id, name: c.name, short: c.short, bed: c.bed,
          total: sel.total, nightlyRate: sel.nightlyRate, weekdayRate: sel.weekdayRate, weekendRate: sel.weekendRate,
          weekdayNights: sel.weekdayNights, weekendNights: sel.weekendNights,
          noBreakfastTotal: nb.total, noBreakfastWeekdayRate: nb.weekdayRate, noBreakfastWeekendRate: nb.weekendRate
        };
      }));
    }
    return {
      extra,
      kingTotal: king.total,
      kingNightlyRate: king.nightlyRate,
      kingWeekdayRate: king.weekdayRate,
      kingWeekendRate: king.weekendRate,
      kingWeekdayNights: king.weekdayNights,
      kingWeekendNights: king.weekendNights,
      kingNoBreakfastTotal: kingNoBreakfast.total,
      kingNoBreakfastWeekdayRate: kingNoBreakfast.weekdayRate,
      kingNoBreakfastWeekendRate: kingNoBreakfast.weekendRate,
      queenTotal: queen.total,
      queenNightlyRate: queen.nightlyRate,
      queenWeekdayRate: queen.weekdayRate,
      queenWeekendRate: queen.weekendRate,
      queenWeekdayNights: queen.weekdayNights,
      queenWeekendNights: queen.weekendNights,
      queenNoBreakfastTotal: queenNoBreakfast.total,
      queenNoBreakfastWeekdayRate: queenNoBreakfast.weekdayRate,
      queenNoBreakfastWeekendRate: queenNoBreakfast.weekendRate,
      nights: king.nights || queen.nights
    };
  }

  // updates: [{ season, category, dayRange, roomTypeId, breakfast, amount }]
  static async updateMany(updates, userId = null) {
    const clean = (Array.isArray(updates) ? updates : [])
      .map((u) => ({
        season: String(u.season || 'lean'),
        category: String(u.category || ''),
        dayRange: String(u.dayRange || ''),
        roomTypeId: parseInt(u.roomTypeId, 10),
        breakfast: String(u.breakfast || ''),
        amount: Number(u.amount)
      }))
      .filter((u) =>
        isValidAxes(u.season, u.category, u.dayRange, u.breakfast)
        && Number.isInteger(u.roomTypeId) && u.roomTypeId > 0
        && Number.isFinite(u.amount)
        && u.amount >= 0
      );

    if (!clean.length) return { updated: 0 };

    // Upsert every changed cell in one statement.
    const placeholders = clean.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params = [];
    clean.forEach((u) => params.push(u.season, u.category, u.dayRange, u.roomTypeId, u.breakfast, u.amount, userId));

    await queryDatabasePromise(
      `INSERT INTO room_rates (SEASON, CATEGORY, DAY_RANGE, ROOM_TYPE_ID, BREAKFAST, AMOUNT, UPDATED_BY)
       VALUES ${placeholders}
       ON DUPLICATE KEY UPDATE
         AMOUNT = VALUES(AMOUNT),
         UPDATED_BY = VALUES(UPDATED_BY),
         UPDATED_DT = CURRENT_TIMESTAMP`,
      params
    );

    return { updated: clean.length };
  }

  // Assigns each of the 12 calendar months to a season, with an optional
  // mid-month split (from splitDay onward, the month's days belong to
  // splitSeason instead - e.g. Peak starting Oct 27 instead of the whole
  // month). pairs: [{ month, season, splitDay?, splitSeason? }]. Every month
  // is always written (1-12 required elsewhere), so this always upserts all
  // 12 rows. splitDay/splitSeason are cleared (set NULL) whenever not given
  // or invalid, so removing a split is just omitting it on the next save.
  static async saveSeasonMonths(pairs, userId = null, propertyId = null) {
    const { SEASON_KEYS } = require('../config/roomRates');
    const clean = (Array.isArray(pairs) ? pairs : [])
      .map((p) => {
        const splitDay = parseInt(p.splitDay, 10);
        const splitSeason = String(p.splitSeason || '');
        const hasValidSplit = Number.isInteger(splitDay) && splitDay >= 1 && splitDay <= 31 && SEASON_KEYS.has(splitSeason);
        return {
          month: parseInt(p.month, 10),
          season: String(p.season || 'lean'),
          splitDay: hasValidSplit ? splitDay : null,
          splitSeason: hasValidSplit ? splitSeason : null
        };
      })
      .filter((p) =>
        Number.isInteger(p.month) && p.month >= 1 && p.month <= 12
        && SEASON_KEYS.has(p.season)
      );

    if (!clean.length) return { updated: 0 };
    if (!propertyId) throw new Error('saveSeasonMonths needs a propertyId');

    const placeholders = clean.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
    const params = [];
    clean.forEach((p) => params.push(propertyId, p.month, p.season, p.splitDay, p.splitSeason, userId));

    await queryDatabasePromise(
      `INSERT INTO room_rate_season_months (PROPERTY_ID, MONTH_NO, SEASON, SPLIT_DAY, SPLIT_SEASON, UPDATED_BY)
       VALUES ${placeholders}
       ON DUPLICATE KEY UPDATE
         SEASON = VALUES(SEASON),
         SPLIT_DAY = VALUES(SPLIT_DAY),
         SPLIT_SEASON = VALUES(SPLIT_SEASON),
         UPDATED_BY = VALUES(UPDATED_BY),
         UPDATED_DT = CURRENT_TIMESTAMP`,
      params
    );

    return { updated: clean.length };
  }
}

module.exports = RoomRatesModel;
