const mongoose = require("mongoose");
const { categories, isRupeeAmount } = require("../utils/validation");

const eventSchema = new mongoose.Schema(
  {
    eventCode: { type: String, required: true, unique: true, immutable: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    venue: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, required: true, enum: [...categories] },
    startsAt: { type: Date, required: true },
    ticketPriceRupees: { type: Number, required: true, min: 0.01, validate: isRupeeAmount },
    currency: { type: String, required: true, default: "INR", immutable: true },
    totalSeats: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    availableSeats: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    deletedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

eventSchema.index({ startsAt: 1, deletedAt: 1 });
eventSchema.index({ name: 1 });

module.exports = mongoose.models.Event || mongoose.model("Event", eventSchema);
