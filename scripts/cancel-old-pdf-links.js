// One-time script: cancels the old public Firebase links of every saved PDF.
// The PDFs themselves are not changed or deleted.
//
// Run it only after the new backend and frontend are live, because the old
// version of the website opens PDFs through these links.
//
//   node scripts/cancel-old-pdf-links.js           counts the links only
//   node scripts/cancel-old-pdf-links.js --apply   cancels the links
require("dotenv").config();
const { FOLDERS, getBucket } = require("../utils/pdfStorage");

const apply = process.argv.includes("--apply");

async function run() {
  let count = 0;
  for (const folder of FOLDERS) {
    const [files] = await getBucket().getFiles({ prefix: `${folder}/` });
    for (const file of files) {
      if (!file.metadata.metadata?.firebaseStorageDownloadTokens) continue;
      if (apply) {
        await file.setMetadata({
          metadata: { firebaseStorageDownloadTokens: null },
        });
      }
      count++;
    }
  }
  console.log(
    apply
      ? `Cancelled the links of ${count} PDFs.`
      : `${count} PDFs have an old link. Nothing was changed.`
  );
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
