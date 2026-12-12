const express = require("express");
const Booking = require("../models/Booking");
const Event = require("../models/Event");
const { authenticate } = require("../middleware/authenticate");
const { ApiError, asyncHandler } = require("../utils/errors");
const { requireObjectId } = require("../utils/validation");
const { bookingView } = require("./events");

const router = express.Router();
router.use(authenticate);

router.get(
  "/me",
  asyncHandler(async (req, res) => {
    const bookings = await Booking.find({ userId: req.user._id })
      .sort({ bookedAt: -1, _id: -1 })
      .populate("eventId", "eventCode name venue category startsAt deletedAt");
    const items = bookings.map((booking) => ({
      ...bookingView(booking),
      event: booking.eventId
        ? {
            eventId: booking.eventId._id.toString(),
            eventCode: booking.eventId.eventCode,
            name: booking.eventId.name,
            venue: booking.eventId.venue,
            category: booking.eventId.category,
            startsAt: booking.eventId.startsAt.toISOString(),
          }
        : null,
    }));
    res.json({ items });
  }),
);

router.post(
  "/:id/cancel",
  asyncHandler(async (req, res) => {
    const bookingId = requireObjectId(req.params.id, "booking ID");
    const session = await Booking.startSession();
    let cancelledBooking;
    try {
      await session.withTransaction(async () => {
        const booking = await Booking.findById(bookingId).session(session);
        if (!booking) throw new ApiError(404, "BOOKING_NOT_FOUND", "Booking not found.");
        if (!booking.userId.equals(req.user._id)) {
          throw new ApiError(403, "FORBIDDEN", "You can only cancel your own bookings.");
        }
        if (booking.status !== "confirmed") {
          throw new ApiError(409, "BOOKING_NOT_CANCELLABLE", "This booking has already been cancelled.");
        }

        const now = new Date();
        const updatedBooking = await Booking.findOneAndUpdate(
          { _id: bookingId, userId: req.user._id, status: "confirmed" },
          { $set: { status: "cancelled", cancelledAt: now } },
          { new: true, session },
        );
        if (!updatedBooking) {
          throw new ApiError(409, "BOOKING_NOT_CANCELLABLE", "This booking has already been cancelled.");
        }
        const event = await Event.findOneAndUpdate(
          {
            _id: booking.eventId,
            startsAt: { $gt: now },
            $expr: { $lte: [{ $add: ["$availableSeats", booking.tickets] }, "$totalSeats"] },
          },
          { $inc: { availableSeats: booking.tickets } },
          { new: true, session },
        );
        if (!event) {
          const currentEvent = await Event.findById(booking.eventId).session(session);
          if (!currentEvent) {
            throw new ApiError(404, "EVENT_NOT_FOUND", "The booked event no longer exists.");
          }
          if (currentEvent.startsAt <= now) {
            throw new ApiError(409, "EVENT_STARTED", "A booking cannot be cancelled after the event starts.");
          }
          throw new Error("Event seat invariant was violated during cancellation.");
        }
        cancelledBooking = updatedBooking;
      });
    } finally {
      await session.endSession();
    }
    res.json({ booking: bookingView(cancelledBooking) });
  }),
);

module.exports = router;
