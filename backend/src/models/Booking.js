const mongoose = require("mongoose");
const { isRupeeAmount } = require("../utils/validation");

const bookingSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: "Event", required: true },
    tickets: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    unitPriceRupees: { type: Number, required: true, min: 0.01, validate: isRupeeAmount },
    totalPriceRupees: { type: Number, required: true, min: 0.01, validate: isRupeeAmount },
    status: { type: String, enum: ["confirmed", "cancelled"], default: "confirmed" },
    bookedAt: { type: Date, required: true, default: Date.now },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: false },
);

bookingSchema.index({ userId: 1, bookedAt: -1 });
bookingSchema.index({ eventId: 1, status: 1 });

module.exports = mongoose.models.Booking || mongoose.model("Booking", bookingSchema);
