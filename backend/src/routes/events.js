const crypto = require("crypto");
const express = require("express");
const Booking = require("../models/Booking");
const Event = require("../models/Event");
const { authenticate, requireAdmin } = require("../middleware/authenticate");
const { ApiError, asyncHandler, invalid } = require("../utils/errors");
const {
  requireCategory,
  requireInteger,
  requireObjectId,
  requireRupees,
  requireString,
  requireUtcDate,
  parsePagination,
} = require("../utils/validation");

const router = express.Router();

function eventView(event) {
  return {
    eventId: event._id.toString(),
    eventCode: event.eventCode,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: event.startsAt.toISOString(),
    ticketPriceRupees: event.ticketPriceRupees,
    currency: event.currency,
    totalSeats: event.totalSeats,
    availableSeats: event.availableSeats,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePrice(value, field) {
  const parsed = Number(value);
  return requireRupees(parsed, field, { min: 0 });
}

function searchQuery(query) {
  const now = new Date();
  const filter = { deletedAt: null, startsAt: { $gt: now } };
  if (query.name !== undefined) {
    const name = requireString(query.name, "name", 120);
    filter.name = { $regex: escapeRegex(name), $options: "i" };
  }
  if (query.venue !== undefined) {
    const venue = requireString(query.venue, "venue", 160);
    filter.venue = { $regex: escapeRegex(venue), $options: "i" };
  }
  if (query.category !== undefined) filter.category = requireCategory(query.category);
  if (query.from !== undefined) filter.startsAt.$gte = requireUtcDate(query.from, "from");
  if (query.to !== undefined) filter.startsAt.$lt = requireUtcDate(query.to, "to");
  if (filter.startsAt.$gte && filter.startsAt.$lt && filter.startsAt.$gte >= filter.startsAt.$lt) {
    throw invalid("from must be earlier than to.");
  }

  const minPrice = query.minPriceRupees === undefined
    ? undefined
    : parsePrice(query.minPriceRupees, "minPriceRupees");
  const maxPrice = query.maxPriceRupees === undefined
    ? undefined
    : parsePrice(query.maxPriceRupees, "maxPriceRupees");
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw invalid("minPriceRupees cannot exceed maxPriceRupees.");
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.ticketPriceRupees = {};
    if (minPrice !== undefined) filter.ticketPriceRupees.$gte = minPrice;
    if (maxPrice !== undefined) filter.ticketPriceRupees.$lte = maxPrice;
  }
  return filter;
}

router.use(authenticate);

router.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const startsAt = requireUtcDate(body.startsAt, "startsAt");
    if (startsAt <= new Date()) throw invalid("startsAt must be in the future.");
    const event = await Event.create({
      eventCode: `EVT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
      name: requireString(body.name, "name", 120),
      venue: requireString(body.venue, "venue", 160),
      category: requireCategory(body.category),
      startsAt,
      ticketPriceRupees: requireRupees(body.ticketPriceRupees, "ticketPriceRupees"),
      totalSeats: requireInteger(body.totalSeats, "totalSeats", { min: 1 }),
      availableSeats: requireInteger(body.totalSeats, "totalSeats", { min: 1 }),
      createdBy: req.user._id,
    });
    res.status(201).json({ event: eventView(event) });
  }),
);

router.get(
  "/search",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = searchQuery(req.query);
    const [events, total] = await Promise.all([
      Event.find(filter).sort({ startsAt: 1, _id: 1 }).skip(skip).limit(limit),
      Event.countDocuments(filter),
    ]);
    res.json({ items: events.map(eventView), page, limit, total });
  }),
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { deletedAt: null, startsAt: { $gt: new Date() } };
    const [events, total] = await Promise.all([
      Event.find(filter).sort({ startsAt: 1, _id: 1 }).skip(skip).limit(limit),
      Event.countDocuments(filter),
    ]);
    res.json({ items: events.map(eventView), page, limit, total });
  }),
);

router.put(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = requireObjectId(req.params.id, "event ID");
    const body = req.body || {};
    const update = {};
    if (body.name !== undefined) update.name = requireString(body.name, "name", 120);
    if (body.venue !== undefined) update.venue = requireString(body.venue, "venue", 160);
    if (body.category !== undefined) update.category = requireCategory(body.category);
    if (body.startsAt !== undefined) {
      const startsAt = requireUtcDate(body.startsAt, "startsAt");
      if (startsAt <= new Date()) throw invalid("startsAt must be in the future.");
      update.startsAt = startsAt;
    }
    if (body.ticketPriceRupees !== undefined) {
      update.ticketPriceRupees = requireRupees(body.ticketPriceRupees, "ticketPriceRupees");
    }
    if (!Object.keys(update).length) throw invalid("At least one editable event field is required.");
    const event = await Event.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { $set: update },
      { new: true, runValidators: true },
    );
    if (!event) throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
    res.json({ event: eventView(event) });
  }),
);

router.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = requireObjectId(req.params.id, "event ID");
    const event = await Event.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { $set: { deletedAt: new Date() } },
      { new: true },
    );
    if (!event) throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
    res.json({ eventId: event._id.toString(), deleted: true });
  }),
);

router.post(
  "/:id/add-seats",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = requireObjectId(req.params.id, "event ID");
    const seats = requireInteger(req.body?.seats, "seats", { min: 1 });
    const event = await Event.findOneAndUpdate(
      { _id: id, deletedAt: null },
      { $inc: { totalSeats: seats, availableSeats: seats } },
      { new: true, runValidators: true },
    );
    if (!event) throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
    if (event.availableSeats > event.totalSeats) {
      throw new Error("Event seat invariant was violated.");
    }
    res.json({ event: eventView(event) });
  }),
);

router.post(
  "/:id/book",
  asyncHandler(async (req, res) => {
    const eventId = requireObjectId(req.params.id, "event ID");
    const tickets = requireInteger(req.body?.tickets, "tickets", { min: 1 });
    const session = await Event.startSession();
    let booking;
    try {
      await session.withTransaction(async () => {
        const now = new Date();
        const event = await Event.findOneAndUpdate(
          {
            _id: eventId,
            deletedAt: null,
            startsAt: { $gt: now },
            availableSeats: { $gte: tickets },
          },
          { $inc: { availableSeats: -tickets } },
          { new: true, session },
        );
        if (!event) {
          const current = await Event.findById(eventId).session(session);
          if (!current || current.deletedAt) {
            throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
          }
          if (current.startsAt <= now) {
            throw new ApiError(409, "EVENT_STARTED", "Tickets cannot be booked after the event starts.");
          }
          throw new ApiError(409, "INSUFFICIENT_SEATS", "Not enough seats are available.");
        }
        const totalPriceCents = Math.round(event.ticketPriceRupees * 100) * tickets;
        if (!Number.isSafeInteger(totalPriceCents)) {
          throw invalid("The requested ticket total exceeds the supported amount.");
        }
        const totalPriceRupees = totalPriceCents / 100;
        [booking] = await Booking.create(
          [{
            userId: req.user._id,
            eventId: event._id,
            tickets,
            unitPriceRupees: event.ticketPriceRupees,
            totalPriceRupees,
            status: "confirmed",
            bookedAt: now,
          }],
          { session },
        );
      });
    } finally {
      await session.endSession();
    }
    res.status(201).json({ booking: bookingView(booking) });
  }),
);

function bookingView(booking) {
  const eventId = booking.eventId
    ? (booking.eventId._id || booking.eventId).toString()
    : null;
  const userId = booking.userId
    ? (booking.userId._id || booking.userId).toString()
    : null;
  return {
    bookingId: booking._id.toString(),
    userId,
    eventId,
    tickets: booking.tickets,
    unitPriceRupees: booking.unitPriceRupees,
    totalPriceRupees: booking.totalPriceRupees,
    currency: "INR",
    status: booking.status,
    bookedAt: booking.bookedAt.toISOString(),
    cancelledAt: booking.cancelledAt ? booking.cancelledAt.toISOString() : null,
  };
}

module.exports = { router, bookingView };
