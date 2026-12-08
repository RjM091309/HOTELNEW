const express = require('express');
const router = express.Router();
const ActivityLogController = require('../controller/c_activity_log');

// The audit trail (who did what, amounts, IP addresses, locations) is for Admin (PERMISSIONS === 1) only.
const isAdmin = (req) => !!(req.user && Number(req.user.PERMISSIONS) === 1);
function requireAdminPage(req, res, next) {
  if (isAdmin(req)) return next();
  return res.redirect('/dashboard');
}
function requireAdminApi(req, res, next) {
  if (isAdmin(req)) return next();
  return res.status(403).json({ success: false, message: 'Access denied. Admin only.' });
}

// Landing page
router.get('/', requireAdminPage, ActivityLogController.renderPage);

// Data endpoints
router.get('/data', requireAdminApi, ActivityLogController.getData);
router.get('/filter-options', requireAdminApi, ActivityLogController.getFilterOptions);

module.exports = router;
