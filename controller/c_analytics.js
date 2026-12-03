// The Analytics page's data (views/telegram/analytics.ejs): one call per period shown.
//   GET /telegram/analytics/data?from=&to=&prevFrom=&prevTo=[&roomsFrom=&roomsTo=][&all=1]   (yyyy-mm-dd)
// from..to is the period shown, prevFrom..prevTo the one before (the cards compare with it). Sales and expenses cover
// prevFrom..to; bookings cover the period, the next 7 nights (tonight, the week ahead) and roomsFrom..roomsTo (the Room
// Revenue card's own week / month / year), plus every bill still owed; cancellations cover the period.
// &all=1 (Analytics of All properties): the same figures for every property this account may see, put together; each
// room is shown with its property's initials (CC 418) so rooms of different properties never mix.
const analyticsModel = require('../models/analyticsModel');
const PropertyModel = require('../models/propertyModel');
const OverviewModel = require('../models/overviewModel');   // logoOf: a property's logo, as the All properties cards show it

const isDateKey = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(String(v)));
const MAX_DAYS = 800; // a year and the year before, with room to spare

function addDays(key, n) {
  const d = new Date(key + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return analyticsModel.ymd(d);
}

// One property's figures for the period.
async function figuresOf(propertyId, w) {
  const [sales, expenses, booked, cancellations, rooms] = await Promise.all([
    analyticsModel.sales(w.prevFrom, w.to, propertyId),
    analyticsModel.expenses(w.prevFrom, w.to, propertyId),
    analyticsModel.bookings(w.first, w.last, propertyId),
    analyticsModel.cancellations(w.from, w.to, propertyId),
    analyticsModel.rooms(propertyId)
  ]);
  return { sales, expenses, bookings: booked.bookings, unpaid: booked.unpaid, cancellations, rooms: rooms.total, closedRooms: rooms.closed };
}

// A property's initials for its rooms (MAIN STAY HOTEL -> MS, CLARK CENTRAL HOTEL -> CC, POOL VILLA -> PV).
function tagOf(p) {
  const words = String(p.DISPLAY_NAME || p.NAME || '').toUpperCase().split(/[^A-Z0-9]+/).filter((x) => x && x !== 'HOTEL');
  return words.map((x) => x[0]).join('') || String(p.CODE || '').toUpperCase();
}

const AnalyticsController = {
  data: async (req, res) => {
    try {
      const { from, to, prevFrom, prevTo, roomsFrom, roomsTo } = req.query;
      if (![from, to, prevFrom, prevTo].every(isDateKey) || from > to || prevFrom > prevTo || prevFrom > from) {
        return res.status(400).json({ success: false, message: 'Pick a valid period.' });
      }
      const hasRooms = roomsFrom !== undefined || roomsTo !== undefined;
      if (hasRooms && (!isDateKey(roomsFrom) || !isDateKey(roomsTo) || roomsFrom > roomsTo)) {
        return res.status(400).json({ success: false, message: 'Pick a valid period.' });
      }
      const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
      if (days(prevFrom, to) > MAX_DAYS || (hasRooms && days(roomsFrom, roomsTo) > MAX_DAYS)) {
        return res.status(400).json({ success: false, message: 'The period is too long.' });
      }
      const today = analyticsModel.ymd(new Date());
      const ahead = addDays(today, 7);
      const first = [from, today].concat(hasRooms ? [roomsFrom] : []).sort()[0];
      const last = [to, ahead].concat(hasRooms ? [roomsTo] : []).sort().pop();

      const w = { from, to, prevFrom, first, last };

      if (String(req.query.all || '') !== '1') {
        return res.json({ success: true, today, ...(await figuresOf(req.propertyId, w)) });
      }
      // every property of this account (the same list as the All properties page)
      const properties = (await PropertyModel.getAllActive()).filter((p) => !req.allowedPropertyIds || req.allowedPropertyIds.includes(p.IDNo));
      const parts = await Promise.all(properties.map((p) => figuresOf(p.IDNo, w)));
      const out = { success: true, today, sales: [], expenses: [], bookings: [], unpaid: [], cancellations: [], rooms: 0, closedRooms: [] };
      parts.forEach((f, i) => {
        const p = properties[i], tag = tagOf(p);
        const mark = (x) => Object.assign(x, { property: p.CODE, room: x.room ? tag + ' ' + x.room : x.room });
        ['sales', 'expenses', 'bookings', 'unpaid', 'cancellations'].forEach((k) => { out[k] = out[k].concat(f[k].map(mark)); });
        out.rooms += f.rooms;
        out.closedRooms = out.closedRooms.concat(f.closedRooms.map((r) => tag + ' ' + r));
      });
      out.unpaid.sort((a, b) => b.balance - a.balance);
      out.properties = properties.map((p) => ({ code: p.CODE, name: p.DISPLAY_NAME || p.NAME, tag: tagOf(p), color: p.COLOR || '', logo: OverviewModel.logoOf(p.CODE) }));
      res.json(out);
    } catch (err) {
      console.error('Error loading analytics:', err);
      res.status(500).json({ success: false, message: 'Failed to load the analytics' });
    }
  }
};

module.exports = AnalyticsController;
