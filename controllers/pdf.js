const multer = require("multer");
const { getPdfPath, readPdf, createPdfLink } = require("../utils/pdfStorage");

// Reads a request that holds a PDF ("pdf") and the details of its record
// ("data"). The PDF is kept in memory, not saved on the server.
const readForm = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
}).single("pdf");

function isPdf(content) {
  // The PDF marker can appear slightly after the start of the file
  return (
    Buffer.isBuffer(content) &&
    content.subarray(0, 1024).includes(Buffer.from("%PDF-"))
  );
}

/**
 * Check the uploaded PDF and details before the controller saves them.
 * Afterwards, req.file.buffer is the PDF and req.body holds the details.
 */
function receivePdf(req, res, next) {
  readForm(req, res, (err) => {
    if (err) {
      const tooBig = err.code === "LIMIT_FILE_SIZE";
      return res.status(tooBig ? 413 : 400).json({
        error: true,
        msg: tooBig ? "PDF is larger than 25 MB" : "Upload could not be read",
      });
    }
    if (!isPdf(req.file?.buffer)) {
      return res.status(400).json({ error: true, msg: "File is not a PDF" });
    }
    try {
      req.body = JSON.parse(req.body.data);
    } catch (e) {
      return res.status(400).json({ error: true, msg: "Details are missing" });
    }
    return next();
  });
}

/**
 * Create a handler that sends back the PDF belonging to a record
 * @param {object} model Sequelize model with a "url" column
 */
function openPdf(model) {
  return async (req, res) => {
    const { id } = req.params;
    if (!/^\d+$/.test(id)) {
      return res.status(400).json({ error: true, msg: "Invalid number" });
    }

    try {
      const record = await model.findByPk(id);
      const path = record && getPdfPath(record.url);
      if (!path) {
        return res.status(404).json({ error: true, msg: "PDF not found" });
      }

      const content = await readPdf(path);
      res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${path.split("/").pop()}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      });
      return res.send(content);
    } catch (err) {
      if (err.code === 404) {
        return res.status(404).json({ error: true, msg: "PDF not found" });
      }
      console.error("PDF download failed:", err.message);
      return res.status(500).json({ error: true, msg: "PDF download failed" });
    }
  };
}

/**
 * Replace the stored "Link" of each exported row with one that opens the PDF
 * @param {object[]} records Sequelize records with a "Link" column
 * @returns {Promise<object[]>} plain rows
 */
function withPdfLinks(records) {
  return Promise.all(
    records.map(async (record) => {
      const row = record.toJSON();
      return { ...row, Link: await createPdfLink(row.Link) };
    })
  );
}

module.exports = { receivePdf, openPdf, withPdfLinks };
