const express = require('express');
const router = express.Router();
const AgencyController = require('../controller/c_agency');

// Render agency management page
router.get('/', AgencyController.renderAgencyPage);

// API endpoint to get agencies data
router.get('/data', AgencyController.getAgenciesData);

// The totals at the top of the page for a period: agency sales collected, all sales collected, the agencies' share
router.get('/summary', AgencyController.getSummary);

// One agency's figures for a period in its bookings window: collected, rank among the agencies, share of the agencies' total
router.get('/standing/:id', AgencyController.getStanding);

// Get bookings for an agency
router.get('/bookings/:id', AgencyController.getAgencyBookings);

// Agency-wide voucher (PDF)
router.get('/voucher/:id', AgencyController.generateAgencyVoucherPDF);

// Add a new agency
router.post('/add', AgencyController.addAgency);

// Fetch specific agency by ID
router.get('/edit_agency', AgencyController.getAgencyById);

// Update an existing agency
router.post('/edit_agency/:id', AgencyController.updateAgency);

// Soft delete an agency
router.delete('/delete/:id', AgencyController.deleteAgency);

// Bulk payment receipt
router.get('/:id/bulk-payment/receipt', AgencyController.downloadBulkPaymentReceipt);

// Bulk payment across agency bookings
router.post('/:id/bulk-payment', AgencyController.bulkPayment);

module.exports = router;

