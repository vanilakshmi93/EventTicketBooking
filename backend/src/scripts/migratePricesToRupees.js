const path = require("path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const Event = require("../models/Event");
const Booking = require("../models/Booking");
const { isRupeeAmount } = require("../utils/validation");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

async function migrateCollection(collection, priceFields) {
  const legacyFields = priceFields.map(([legacyField]) => legacyField);
  const cursor = collection.find({
    $or: legacyFields.map((field) => ({ [field]: { $exists: true } })),
  }, {
    projection: { _id: 1, ...Object.fromEntries(legacyFields.map((field) => [field, 1])) },
  });
  let operations = [];
  let modifiedCount = 0;

  while (await cursor.hasNext()) {
    const document = await cursor.next();
    const hasLegacyPrice = legacyFields.some((field) => document[field] !== undefined);
    if (!hasLegacyPrice) continue;

    const update = { $set: {}, $unset: {} };
    const filter = { _id: document._id };
    for (const [legacyField, rupeeField] of priceFields) {
      const paise = document[legacyField];
      if (!Number.isSafeInteger(paise) || paise <= 0) {
        throw new Error(`Cannot migrate ${collection.collectionName}: invalid ${legacyField} value.`);
      }
      if (document[rupeeField] !== undefined) {
        throw new Error(`Cannot migrate ${collection.collectionName}: both legacy and rupee price fields exist.`);
      }
      const rupees = paise / 100;
      if (!isRupeeAmount(rupees)) {
        throw new Error(`Cannot migrate ${collection.collectionName}: ${legacyField} is out of range.`);
      }
      filter[legacyField] = paise;
      update.$set[rupeeField] = rupees;
      update.$unset[legacyField] = "";
    }

    operations.push({ updateOne: { filter, update } });
    if (operations.length === 500) {
      const result = await collection.bulkWrite(operations, { ordered: true });
      modifiedCount += result.modifiedCount;
      operations = [];
    }
  }

  if (operations.length) {
    const result = await collection.bulkWrite(operations, { ordered: true });
    modifiedCount += result.modifiedCount;
  }
  return modifiedCount;
}

async function migratePrices() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI must be configured.");
  }
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const events = await migrateCollection(Event.collection, [["ticketPricePaise", "ticketPriceRupees"]]);
    const bookings = await migrateCollection(Booking.collection, [
      ["unitPrice", "unitPriceRupees"],
      ["totalPrice", "totalPriceRupees"],
    ]);
    console.log(`Migrated ${events} events and ${bookings} bookings from paise to rupees.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  migratePrices().catch((error) => {
    console.error("Price migration failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { migrateCollection, migratePrices };
