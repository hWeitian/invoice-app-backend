const { initializeApp, cert } = require("firebase-admin/app");
const { getStorage } = require("firebase-admin/storage");

const FOLDERS = ["invoices", "insertion-orders", "payments"];

// Outside production, PDFs are saved in a separate folder. A test invoice can
// have the same number as a real one, and must never replace the real PDF.
const TEST_PREFIX = "local-test/";
const isProduction = () => process.env.NODE_ENV === "production";

const PATH_PATTERN = new RegExp(
  `^(${TEST_PREFIX})?(${FOLDERS.join("|")})/[A-Za-z0-9_-]+\\.pdf$`,
);

// How long the PDF links in an exported Excel file work. Google allows at most
// 7 days.
// TODO: 2 minutes is for testing on staging. Change to 24 * 60 * 60 * 1000 (1 day)
// before using this on the live app.
const PDF_LINK_LIFETIME_MS = 2 * 60 * 1000;

let bucket;

/**
 * Connect to Firebase Storage the first time it is needed
 * @returns {object} Firebase Storage bucket
 */
function getBucket() {
  if (bucket) return bucket;

  const { FIREBASE_SERVICE_ACCOUNT_BASE64, FIREBASE_STORAGE_BUCKET } =
    process.env;
  if (!FIREBASE_SERVICE_ACCOUNT_BASE64 || !FIREBASE_STORAGE_BUCKET) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_BASE64 and FIREBASE_STORAGE_BUCKET must be set",
    );
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(
      Buffer.from(FIREBASE_SERVICE_ACCOUNT_BASE64, "base64").toString("utf8"),
    );
  } catch (err) {
    // Do not include the original error, it can contain parts of the key
    throw new Error("FIREBASE_SERVICE_ACCOUNT_BASE64 is not a valid key");
  }

  const app = initializeApp({
    credential: cert(serviceAccount),
    storageBucket: FIREBASE_STORAGE_BUCKET,
  });
  bucket = getStorage(app).bucket();
  return bucket;
}

/**
 * Work out where a PDF is stored from the value in the "url" column.
 * New records hold a path (invoices/123.pdf). Old records hold a full Firebase
 * link (https://firebasestorage.googleapis.com/v0/b/<bucket>/o/<path>?...).
 * @param {string} storedValue
 * @returns {string|null} path, or null if it is not one of our PDFs
 */
function getPdfPath(storedValue) {
  if (!storedValue) return null;

  let path = storedValue;
  if (/^https?:\/\//.test(storedValue)) {
    try {
      const encodedPath = new URL(storedValue).pathname.split("/o/")[1];
      path = decodeURIComponent(encodedPath || "");
    } catch (err) {
      return null;
    }
  }
  return PATH_PATTERN.test(path) ? path : null;
}

/**
 * Save a PDF, replacing any existing PDF with the same name
 * @param {string} folder
 * @param {string|number} name file name without .pdf
 * @param {Buffer} content
 * @returns {Promise<string>} path to save in the database
 */
async function savePdf(folder, name, content) {
  const path = `${isProduction() ? "" : TEST_PREFIX}${folder}/${name}.pdf`;
  if (!PATH_PATTERN.test(path)) throw new Error("Invalid PDF path");

  await getBucket().file(path).save(content, {
    contentType: "application/pdf",
    resumable: false,
  });
  return path;
}

/**
 * Read a PDF
 * @param {string} path
 * @returns {Promise<Buffer>}
 */
async function readPdf(path) {
  const [content] = await getBucket().file(path).download();
  return content;
}

/**
 * Create a link that opens a PDF without logging in, until it expires
 * @param {string} storedValue value in the "url" column
 * @returns {Promise<string|null>} link, or null if there is no PDF
 */
async function createPdfLink(storedValue) {
  const path = getPdfPath(storedValue);
  if (!path) return null;

  const [link] = await getBucket()
    .file(path)
    .getSignedUrl({
      version: "v4",
      action: "read",
      expires: Date.now() + PDF_LINK_LIFETIME_MS,
    });
  return link;
}

/**
 * Delete a PDF. Outside production, only test PDFs can be deleted.
 * @param {string} path
 */
async function deletePdf(path) {
  if (!isProduction() && !path.startsWith(TEST_PREFIX)) {
    console.log(`Not production, so the PDF was kept: ${path}`);
    return;
  }
  await getBucket().file(path).delete({ ignoreNotFound: true });
}

module.exports = {
  FOLDERS,
  getBucket,
  getPdfPath,
  savePdf,
  readPdf,
  createPdfLink,
  deletePdf,
};
