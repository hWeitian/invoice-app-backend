const express = require("express");
const insertionOrders = require("../controllers/insertionOrder");
const { receivePdf, openPdf } = require("../controllers/pdf");
const { db } = require("../db/models/index");

// Set router object from express
const router = express.Router();

router.get("/", insertionOrders.getAll);
router.get("/table-data/:page/:size", insertionOrders.getTableData);
router.get("/invoice-data", insertionOrders.getDataForInvoice);
router.get(
  "/search/company/:searchText/:page/:size",
  insertionOrders.searchIoByCopmpany
);
router.get("/search/id/:searchText/:page/:size", insertionOrders.searchIoById);

// Insert an empty row to get insertion order number
router.post("/", insertionOrders.insertEmptyRow);

// Get the latest IO number
router.get("/latest", insertionOrders.getLatestIoNum);

// Open the PDF of an insertion order
router.get("/:id/pdf", openPdf(db.InsertionOrder));

// Save an insertion order together with its PDF
router.put("/:id", receivePdf, insertionOrders.updateRow);
// Save the signed PDF and mark the insertion order as signed
router.put("/status/:id", receivePdf, insertionOrders.updateStatus);

//Create an insertion order
router.post("/", insertionOrders.createInsertionOrder);
router.delete("/:insertionOrderId", insertionOrders.deleteIO);

module.exports = router;
