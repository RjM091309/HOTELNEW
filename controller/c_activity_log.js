const ActivityLogModel = require('../models/activityLogModel');

// A calendar day picked on the page ("YYYY-MM-DD") is a day in Manila, wherever the admin's browser is.
// Returned as the Date of that day's 00:00 in Manila (+08:00, no daylight saving); addDays moves it.
function manilaDay(value, addDays = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00+08:00`);
  if (isNaN(d)) return null;
  return new Date(d.getTime() + addDays * 86400000);
}

const text = (v, max = 100) => (v == null ? '' : String(v).trim().slice(0, max));

// The filters the page sends (query string), checked and trimmed.
function readFilters(req) {
  const q = req.query || {};
  return {
    propertyId: req.propertyId,
    module: text(q.module, 50) || undefined,
    action: text(q.action, 60) || undefined,
    status: text(q.status, 10) || undefined,
    user: text(q.user, 150) || undefined,
    country: text(q.country, 80) || undefined,
    ip: text(q.ip, 45) || undefined,
    bookingId: text(q.bookingId, 12) || undefined,
    search: text(q.search, 100) || undefined,
    dateFrom: manilaDay(q.dateFrom) || undefined,
    dateTo: manilaDay(q.dateTo, 1) || undefined      // the whole last day: before the next day's 00:00
  };
}

const ActivityLogController = {
  // Render the Activity Log page (Management menu, Admin only)
  renderPage: async (req, res) => {
    try {
      const user = req.user || null;
      res.render('activity_log/activity_log', {
        title: 'Activity Log',
        subTitle: 'Audit Trail',
        activePage: 'activity_log',
        user
      });
    } catch (error) {
      console.error('Error rendering activity log page:', error);
      res.status(500).send('Error loading activity log page.');
    }
  },

  // One page of rows for the DataTable (server-side paging, sorting and filtering).
  // DataTables sends draw / start / length / order; the filters come from the page's own fields.
  getData: async (req, res) => {
    try {
      const q = req.query || {};
      const f = readFilters(req);
      const exportAll = q.export === '1';
      f.limit = exportAll ? 20000 : Math.min(Math.max(parseInt(q.length, 10) || 25, 1), 100);
      f.offset = exportAll ? 0 : Math.max(parseInt(q.start, 10) || 0, 0);
      f.orderBy = text(q.orderBy, 20) || 'date';
      f.orderDir = q.orderDir === 'asc' ? 'asc' : 'desc';

      const page = await ActivityLogModel.getLogPage(f);
      res.json({
        success: true,
        draw: parseInt(q.draw, 10) || 0,
        recordsTotal: page.total,
        recordsFiltered: page.filtered,
        data: page.rows,
        truncated: exportAll && page.filtered > page.rows.length
      });
    } catch (error) {
      console.error('Error fetching activity log data:', error);
      res.status(500).json({ success: false, message: 'Error retrieving activity log data.' });
    }
  },

  // Filter dropdown options (this property's rows only)
  getFilterOptions: async (req, res) => {
    try {
      const options = await ActivityLogModel.getFilterOptions(req.propertyId);
      res.json({ success: true, ...options });
    } catch (error) {
      console.error('Error fetching activity log filter options:', error);
      res.status(500).json({ success: false, message: 'Error retrieving filter options.' });
    }
  }
};

module.exports = ActivityLogController;
