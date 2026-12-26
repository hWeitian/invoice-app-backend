const { db, sequelize } = require("../db/models/index");
const { Op } = require("sequelize");

const { Order, orderRegion, Region, Invoice, Company, Product, Payment } = db;

async function getAll(req, res) {
  try {
    const newOrder = await Order.findAll();
    return res.json(newOrder);
  } catch (err) {
    return res.status(400).json({ error: true, msg: err });
  }
}

async function addOrders(req, res) {
  const data = req.body;
  try {
    const orders = data.orderItems.map((item, index) => ({
      magazineId: data.magazine.id,
      productId: item.products.id,
      colour: item.colour,
      position: item.position,
      pages: null,
      invDescription: null,
      salesNote: data.notes,
      cost: item.amount,
      insertionOrderId: data.insertionId,
      invoiceId: null,
      index: index,
    }));

    // Save the orders and their regions together, or not at all.
    // This way, a retry after a failure does not create duplicate orders.
    const addedOrderRegions = await sequelize.transaction(
      async (transaction) => {
        const newOrders = await Order.bulkCreate(orders, { transaction });
        const newOrderRegions = newOrders.flatMap((order, index) =>
          data.orderItems[index].regions.map((region) => ({
            regionId: region.id,
            orderId: order.id,
          }))
        );
        return orderRegion.bulkCreate(newOrderRegions, { transaction });
      }
    );
    return res.json(addedOrderRegions);
  } catch (err) {
    console.error("Could not save orders:", err.message);
    return res
      .status(400)
      .json({ error: true, msg: "Orders could not be saved" });
  }
}

async function addOrUpdate(req, res) {
  const data = req.body;
  let dataToCreate = [];
  let newDataToCreate = [];
  let idToUpdate = [];
  let idToUpdateData = [];

  // console.log(data);

  // Separate the invoiceItems into 2 categories
  // idToUpdate are items that already exist in the database
  // dataToCreate are items that do not exist in the database
  data.invoiceItems.forEach((item) => {
    if (item.id !== "") {
      idToUpdate.push(item.id);
      idToUpdateData.push(item);
    } else {
      dataToCreate.push(item);
    }
  });

  // console.log(dataToCreate);

  // If there are new items to be added to the database,
  // create each row according to the fields
  if (dataToCreate.length > 0) {
    newDataToCreate = dataToCreate.map((item) => {
      return {
        magazineId: null,
        productId: null,
        colour: null,
        position: null,
        pages: null,
        invDescription: item.description,
        salesNote: null,
        cost: item.amount,
        insertionOrderId: null,
        invoiceId: data.invoiceNum,
        index: 0,
      };
    });
  }

  try {
    // Save the updated and new items together, or not at all
    await sequelize.transaction(async (transaction) => {
      // If there are items to update, do the following
      if (idToUpdate.length > 0) {
        const toUpdate = await Order.findAll({
          where: { id: idToUpdate },
          transaction,
        });
        const dataToUpdate = toUpdate.map((item) => item.dataValues);

        const updatedData = dataToUpdate.map((item, index) => {
          item.invoiceId = data.invoiceNum;
          if (item.id === idToUpdateData[index].id) {
            item.invDescription = idToUpdateData[index].description;
          }
          return item;
        });

        await Order.bulkCreate(updatedData, {
          updateOnDuplicate: ["invoiceId", "invDescription"],
          where: { id: ["id"] },
          transaction,
        });
      }

      // If there are new items to be added into the database, do the following
      if (newDataToCreate.length > 0) {
        await Order.bulkCreate(newDataToCreate, { transaction });
      }
    });
    return res.json({ message: "update successfull" });
  } catch (err) {
    console.error("Could not save invoice items:", err.message);
    return res
      .status(400)
      .json({ error: true, msg: "Invoice items could not be saved" });
  }
}

async function getDataForOverview(req, res) {
  const { id } = req.params;
  try {
    const tableData = await Order.findAll({
      where: { magazineId: id },
      include: [
        {
          model: Invoice,
          where: { isDraft: false },
          include: [{ model: Company }, { model: Payment }],
        },
      ],
    });

    for (let i = 0; i < tableData.length; i++) {
      let paidAmount = 0;

      for (
        let j = 0;
        j < tableData[i].dataValues.invoice.payments.length;
        j++
      ) {
        paidAmount += Number(
          tableData[i].dataValues.invoice.payments[j].dataValues.amount
        );
      }
      tableData[i].dataValues.invoice.amountPaid = paidAmount;
    }

    return res.json(tableData);
  } catch (err) {
    return res.status(400).json({ error: true, msg: err });
  }
}

async function getDataforPagination(req, res) {
  const { page, size, id, regions } = req.params;
  const regionsArray = splitRegions(regions);
  try {
    const tableData = await Order.findAndCountAll({
      where: { magazineId: id },
      include: [
        {
          model: Region,
          where: {
            name: {
              [Op.or]: regionsArray,
            },
          },
        },
        {
          model: Invoice,
          where: { isDraft: false },
          include: [{ model: Company }, { model: Payment }],
        },
        { model: Product },
      ],
      limit: size,
      offset: page * size,
      distinct: true,
    });

    for (let i = 0; i < tableData.rows.length; i++) {
      let paidAmount = 0;

      for (
        let j = 0;
        j < tableData.rows[i].dataValues.invoice.payments.length;
        j++
      ) {
        paidAmount += Number(
          tableData.rows[i].dataValues.invoice.payments[j].dataValues.amount
        );
      }
      tableData.rows[i].dataValues.invoice.amountPaid = paidAmount;
    }

    tableData.rows.forEach((data) => {
      if (Number(data.dataValues.invoice.amountPaid) == 0) {
        data.dataValues["status"] = "Pending";
      } else if (
        Number(data.dataValues.invoice.amountPaid) <
        Number(data.dataValues.invoice.totalAmount)
      ) {
        data.dataValues["status"] = "Partial Paid";
      } else if (
        Number(data.dataValues.invoice.amountPaid) ===
        Number(data.dataValues.invoice.totalAmount)
      ) {
        data.dataValues["status"] = "Paid";
      }
    });

    return res.json(tableData);
  } catch (err) {
    return res.status(400).json({ error: true, msg: err });
  }
}

async function updateOrder(req, res) {
  const { orderId, newMagId } = req.params;
  try {
    const updatedOrder = await Order.update(
      { magazineId: newMagId },
      {
        where: { id: orderId },
      }
    );
    return res.json(updatedOrder);
  } catch (e) {
    return res.status(400).json({ error: true, msg: err });
  }
}

function splitRegions(regions) {
  return regions.split("&");
}

/**
 * Delete an order
 * @async
 * @param {array} insertionOrderId An array of the order IDs to be deleted
 * @returns {promise}
 */
async function deleteOrderByInsertionOrder(insertionOrderId) {
  return Order.destroy({
    where: { insertionOrderId: insertionOrderId },
  });
}

module.exports = {
  getAll,
  addOrders,
  addOrUpdate,
  getDataforPagination,
  getDataForOverview,
  updateOrder,
  deleteOrderByInsertionOrder,
};
