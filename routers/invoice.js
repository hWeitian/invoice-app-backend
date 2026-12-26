const express = require("express");
const invoices = require("../controllers/invoice");
const { receivePdf, openPdf } = require("../controllers/pdf");
const { db } = require("../db/models/index");

// Set router object from express
const router = express.Router();

router.get("/", invoices.getAll);
// Get the latest inv number
router.get("/latest-number", invoices.getLatestInvNum);

router.get("/table-data/:page/:size", invoices.getTableData);
router.get("/:companyId", invoices.getAllFromCompany);
router.get(
  "/search/company/:searchText/:page/:size",
  invoices.searchInvoiceByCopmpany
);
router.get("/search/id/:searchText/:page/:size", invoices.searchInvoiceById);

// Open the PDF of an invoice
router.get("/:id/pdf", openPdf(db.Invoice));

router.post("/add-empty", invoices.insertEmptyRow);
// Save an invoice together with its PDF
router.put("/:id", receivePdf, invoices.updateRow);
router.delete("/:invoiceId", invoices.deleteInvoice);

module.exports = router;
