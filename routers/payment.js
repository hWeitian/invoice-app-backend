const express = require("express");
const payments = require("../controllers/payment");
const { receivePdf, openPdf } = require("../controllers/pdf");
const { db } = require("../db/models/index");

// Set router object from express
const router = express.Router();

router.get("/", payments.getAll);
router.get("/:id", payments.getForOneInvoice);
// Open the PDF of a payment
router.get("/:id/pdf", openPdf(db.Payment));

// Save a payment together with its PDF
router.post("/", receivePdf, payments.addOne);
router.delete("/:id", payments.deleteOne);

module.exports = router;
