const { db, sequelize } = require("../db/models/index");
const { getPdfPath, savePdf, deletePdf } = require("../utils/pdfStorage");

const { Payment, InvoicePayment, Invoice } = db;

async function getAll(req, res) {
  try {
    const newPayment = await Payment.findAll();
    return res.json(newPayment);
  } catch (err) {
    return res.status(400).json({ error: true, msg: err });
  }
}

async function addOne(req, res) {
  const data = req.body;
  let url;
  try {
    url = await savePdf("payments", Date.now(), req.file.buffer);
    const payments = data.paymentItems.map((item) => {
      return {
        payee: data.payee,
        paymentDate: data.date,
        amount: item.amount,
        url: url,
      };
    });

    // Save the payments and their links to invoices together, or not at all
    const addedPayment = await sequelize.transaction(async (transaction) => {
      const newPayments = await Payment.bulkCreate(payments, { transaction });
      const newInvoicePayments = newPayments.map((payment, index) => {
        return {
          invoiceId: data.paymentItems[index].invoices.id,
          paymentId: payment.dataValues.id,
        };
      });
      return InvoicePayment.bulkCreate(newInvoicePayments, { transaction });
    });
    return res.json(addedPayment);
  } catch (err) {
    console.error("Could not save payment:", err.message);
    // Nothing was saved in the database, so do not leave the PDF behind
    if (url) {
      await deletePdf(url).catch((e) =>
        console.error("Could not delete PDF:", url, e.message)
      );
    }
    return res
      .status(400)
      .json({ error: true, msg: "Payment could not be saved" });
  }
}

async function getForOneInvoice(req, res) {
  const { id } = req.params;
  try {
    const allPayments = await Payment.findAll({
      include: [{ model: Invoice, where: { id: id } }],
    });
    return res.json(allPayments);
  } catch (err) {
    return res.status(400).json({ error: true, msg: err });
  }
}

async function deleteOne(req, res) {
  const { id } = req.params;
  try {
    const payment = await Payment.findByPk(id);
    if (!payment) {
      return res.status(404).json({ error: true, msg: "Payment not found" });
    }
    await payment.destroy();

    // One PDF can be shared by several payments, so only delete the PDF
    // when no other payment is using it
    const path = getPdfPath(payment.url);
    if (path) {
      const others = await Payment.count({ where: { url: payment.url } });
      if (others === 0) {
        try {
          await deletePdf(path);
        } catch (err) {
          // The payment is already deleted, so do not report a failure
          console.error("Could not delete PDF:", path, err.message);
        }
      }
    }
    return res.json({ msg: "Delete Successful" });
  } catch (err) {
    return res.status(400).json({ error: true, msg: err });
  }
}

module.exports = {
  getAll,
  addOne,
  getForOneInvoice,
  deleteOne,
};
