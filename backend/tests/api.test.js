const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const User = require("../src/models/User");
const Event = require("../src/models/Event");
const Booking = require("../src/models/Booking");

process.env.JWT_SECRET = "test-only-signing-secret-that-is-long-enough";

let mongo;
let admin;
let user;
let otherUser;
let adminToken;
let userToken;
let otherToken;
const startsAt = "2028-06-20T18:30:00.000Z";

function tokenFor(account) {
  return jwt.sign({ sub: account._id.toString() }, process.env.JWT_SECRET, {
    expiresIn: "1h",
  });
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

async function createEvent(overrides = {}) {
  return Event.create({
    eventCode: `EVT-${new mongoose.Types.ObjectId().toString()}`,
    name: "Summer Concert",
    venue: "City Arena",
    category: "concert",
    startsAt: new Date(startsAt),
    ticketPriceRupees: 2500,
    totalSeats: 10,
    availableSeats: 10,
    createdBy: admin._id,
    ...overrides,
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Event.deleteMany({}),
    Booking.deleteMany({}),
  ]);
  const passwordHash = await bcrypt.hash("correct-horse-battery", 4);
  [admin, user, otherUser] = await User.create([
    {
      name: "Admin",
      email: "admin@example.com",
      passwordHash,
      role: "admin",
    },
    {
      name: "Asha Rao",
      email: "asha@example.com",
      passwordHash,
      role: "user",
    },
    {
      name: "Other User",
      email: "other@example.com",
      passwordHash,
      role: "user",
    },
  ]);
  adminToken = tokenFor(admin);
  userToken = tokenFor(user);
  otherToken = tokenFor(otherUser);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("API infrastructure", () => {
  test("keeps the health endpoint and uses a consistent not-found response", async () => {
    await request(app).get("/health").expect(200, { status: "ok" });
    const response = await request(app).get("/no-such-route").expect(404);
    expect(response.body.error).toMatchObject({
      code: "NOT_FOUND",
      message: expect.any(String),
      requestId: expect.any(String),
    });
    expect(response.headers["x-request-id"]).toBe(response.body.error.requestId);
  });

  test("reports malformed JSON without leaking implementation details", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send('{"name":');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_JSON");
    expect(response.body.error).not.toHaveProperty("stack");
  });
});

describe("authentication", () => {
  test("registers a normalized standard user and never returns a password hash", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        name: "New User",
        email: " New.User@Example.com ",
        password: "correct-horse-battery",
        role: "admin",
        userId: new mongoose.Types.ObjectId().toString(),
      })
      .expect(201);
    expect(response.body.user).toMatchObject({
      name: "New User",
      email: "new.user@example.com",
      role: "user",
    });
    expect(response.body.user.userId).toBeTruthy();
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|correct-horse/);
    const saved = await User.findById(response.body.user.userId);
    expect(saved.role).toBe("user");
    expect(saved.passwordHash).not.toBe("correct-horse-battery");
  });

  test.each([
    [{ name: "", email: "valid@example.com", password: "correct-horse-battery" }],
    [{ name: "Valid", email: "invalid", password: "correct-horse-battery" }],
    [{ name: "Valid", email: "valid@example.com", password: "short" }],
  ])("rejects invalid registration data", async (body) => {
    await request(app).post("/api/auth/register").send(body).expect(400);
  });

  test("rejects duplicate normalized email addresses", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        name: "Duplicate",
        email: " ASHA@EXAMPLE.COM ",
        password: "correct-horse-battery",
      })
      .expect(409);
  });

  test("logs in with a JWT and uses a generic response for invalid credentials", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: " ASHA@example.com ", password: "correct-horse-battery" })
      .expect(200);
    expect(response.body.accessToken).toBeTruthy();
    expect(response.body.user.role).toBe("user");
    await request(app)
      .post("/api/auth/login")
      .send({ email: "missing@example.com", password: "wrong-password" })
      .expect(401, {
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Invalid email or password.",
          requestId: expect.any(String),
        },
      });
  });

  test.each([
    undefined,
    "not-a-token",
    jwt.sign({ sub: "invalid" }, "wrong-signing-secret"),
  ])("rejects missing or invalid bearer credentials", async (token) => {
    const req = request(app).get("/api/events");
    if (token) req.set(auth(token));
    const response = await req.expect(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  test("accepts a user token for user routes but does not grant admin access", async () => {
    await request(app).get("/api/events").set(auth(userToken)).expect(200);
    await request(app)
      .post("/api/events")
      .set(auth(userToken))
      .send({})
      .expect(403);
  });
});

describe("event management and discovery", () => {
  const eventInput = {
    name: "Summer Concert",
    venue: "City Arena",
    category: "concert",
    startsAt,
    ticketPriceRupees: 2500,
    totalSeats: 10,
  };

  test("creates events only for admins and initializes inventory server-side", async () => {
    await request(app).post("/api/events").send(eventInput).expect(401);
    await request(app)
      .post("/api/events")
      .set(auth(userToken))
      .send(eventInput)
      .expect(403);
    const response = await request(app)
      .post("/api/events")
      .set(auth(adminToken))
      .send({ ...eventInput, eventCode: "CLIENT-CODE", availableSeats: 999 })
      .expect(201);
    expect(response.body.event.eventCode).not.toBe("CLIENT-CODE");
    expect(response.body.event).toMatchObject({
      ticketPriceRupees: 2500,
      totalSeats: 10,
      availableSeats: 10,
      currency: "INR",
    });
  });

  test.each([
    [{ ...eventInput, category: "other" }],
    [{ ...eventInput, startsAt: "not-a-date" }],
    [{ ...eventInput, startsAt: "2020-01-01T00:00:00.000Z" }],
    [{ ...eventInput, ticketPriceRupees: 2.501 }],
    [{ ...eventInput, totalSeats: 0 }],
    [{ ...eventInput, name: "" }],
  ])("rejects invalid event creation values", async (body) => {
    await request(app)
      .post("/api/events")
      .set(auth(adminToken))
      .send(body)
      .expect(400);
  });

  test("combines search filters, paginates, and omits past and deleted events", async () => {
    await createEvent({ name: "Summer Concert", ticketPriceRupees: 2500 });
    await createEvent({
      name: "Winter Concert",
      category: "theatre",
      ticketPriceRupees: 5000,
      startsAt: new Date("2028-07-20T18:30:00.000Z"),
    });
    await createEvent({
      name: "Past Concert",
      startsAt: new Date("2020-01-01T00:00:00.000Z"),
    });
    await createEvent({ name: "Deleted Concert", deletedAt: new Date() });
    const response = await request(app)
      .get("/api/events/search?name=concert&category=concert&from=2028-06-01T00%3A00%3A00.000Z&to=2028-07-01T00%3A00%3A00.000Z&minPriceRupees=2000&page=1&limit=1")
      .set(auth(userToken))
      .expect(200);
    expect(response.body).toMatchObject({ page: 1, limit: 1, total: 1 });
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0].name).toBe("Summer Concert");
    await request(app).get("/api/events").expect(401);
  });

  test("rejects invalid search bounds", async () => {
    await request(app)
      .get("/api/events/search?from=not-a-date")
      .set(auth(userToken))
      .expect(400);
    await request(app)
      .get("/api/events/search?minPriceRupees=5&maxPriceRupees=2")
      .set(auth(userToken))
      .expect(400);
    await request(app)
      .get("/api/events/search?minPriceRupees=1.001")
      .set(auth(userToken))
      .expect(400);
  });

  test("updates allowed fields, preserves event code, adds seats atomically, and soft-deletes", async () => {
    const event = await createEvent();
    const code = event.eventCode;
    await request(app)
      .put(`/api/events/${event.id}`)
      .set(auth(adminToken))
      .send({ name: "Updated Concert", eventCode: "CHANGED", totalSeats: 100 })
      .expect(200);
    await request(app)
      .put(`/api/events/${event.id}`)
      .set(auth(adminToken))
      .send({ startsAt: "2020-01-01T00:00:00.000Z" })
      .expect(400);
    const updated = await Event.findById(event.id);
    expect(updated.name).toBe("Updated Concert");
    expect(updated.eventCode).toBe(code);
    expect(updated.totalSeats).toBe(10);

    await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set(auth(adminToken))
      .send({ seats: 5 })
      .expect(200);
    expect(await Event.findById(event.id)).toMatchObject({
      totalSeats: 15,
      availableSeats: 15,
    });
    await request(app)
      .delete(`/api/events/${event.id}`)
      .set(auth(adminToken))
      .expect(200);
    expect(await Event.findById(event.id)).not.toBeNull();
    expect((await Event.findById(event.id)).deletedAt).toBeInstanceOf(Date);
    const listing = await request(app).get("/api/events").set(auth(userToken));
    expect(listing.body.items).toHaveLength(0);
    await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set(auth(adminToken))
      .send({ seats: 1 })
      .expect(404);
  });

  test("rejects zero, decimal, and negative seat additions", async () => {
    const event = await createEvent();
    for (const seats of [0, -1, 1.5]) {
      await request(app)
        .post(`/api/events/${event.id}/add-seats`)
        .set(auth(adminToken))
        .send({ seats })
        .expect(400);
    }
  });
});

describe("ticket bookings and cancellation", () => {
  test("books atomically with the authenticated identity and a price snapshot", async () => {
    const event = await createEvent({ ticketPriceRupees: 250.55 });
    const response = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set(auth(userToken))
      .send({ tickets: 3, userId: otherUser.id })
      .expect(201);
    expect(response.body.booking).toMatchObject({
      userId: user.id,
      eventId: event.id,
      tickets: 3,
      unitPriceRupees: 250.55,
      totalPriceRupees: 751.65,
      status: "confirmed",
      currency: "INR",
    });
    expect((await Event.findById(event.id)).availableSeats).toBe(7);
    await request(app)
      .put(`/api/events/${event.id}`)
      .set(auth(adminToken))
      .send({ ticketPriceRupees: 5000 })
      .expect(200);
    const bookings = await request(app)
      .get("/api/bookings/me?userId=" + otherUser.id)
      .set(auth(userToken))
      .expect(200);
    expect(bookings.body.items).toHaveLength(1);
    expect(bookings.body.items[0].totalPriceRupees).toBe(751.65);
    expect(bookings.body.items[0].event.name).toBe("Summer Concert");
  });

  test("does not oversell when concurrent requests compete for the last seat", async () => {
    const event = await createEvent({ totalSeats: 1, availableSeats: 1 });
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post(`/api/events/${event.id}/book`)
          .set(auth(userToken))
          .send({ tickets: 1 }),
      ),
    );
    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(responses.filter((response) => response.status === 409)).toHaveLength(4);
    expect(await Booking.countDocuments({ status: "confirmed" })).toBe(1);
    expect((await Event.findById(event.id)).availableSeats).toBe(0);
  });

  test.each([0, -1, 1.5])("rejects invalid ticket count %s without changing inventory", async (tickets) => {
    const event = await createEvent();
    await request(app)
      .post(`/api/events/${event.id}/book`)
      .set(auth(userToken))
      .send({ tickets })
      .expect(400);
    expect((await Event.findById(event.id)).availableSeats).toBe(10);
    expect(await Booking.countDocuments()).toBe(0);
  });

  test("rejects started, deleted, missing, and sold-out events", async () => {
    for (const overrides of [
      { startsAt: new Date("2020-01-01T00:00:00.000Z") },
      { deletedAt: new Date() },
      { availableSeats: 0 },
    ]) {
      const event = await createEvent(overrides);
      await request(app)
        .post(`/api/events/${event.id}/book`)
        .set(auth(userToken))
        .send({ tickets: 1 })
        .expect(409);
    }
    await request(app)
      .post(`/api/events/${new mongoose.Types.ObjectId()}/book`)
      .set(auth(userToken))
      .send({ tickets: 1 })
      .expect(404);
  });

  test("cancels once for the owner and forbids other users", async () => {
    const event = await createEvent();
    const booking = await Booking.create({
      userId: user._id,
      eventId: event._id,
      tickets: 2,
      unitPriceRupees: 2500,
      totalPriceRupees: 5000,
      status: "confirmed",
      bookedAt: new Date(),
    });
    await Event.updateOne({ _id: event._id }, { $inc: { availableSeats: -2 } });
    await request(app)
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(auth(otherToken))
      .expect(403);
    await request(app)
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(auth(userToken))
      .expect(200);
    await request(app)
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(auth(userToken))
      .expect(409);
    expect((await Event.findById(event.id)).availableSeats).toBe(10);
    expect((await Booking.findById(booking.id)).cancelledAt).toBeInstanceOf(Date);
  });

  test("allows cancellation of a booking for a soft-deleted event", async () => {
    const event = await createEvent({ deletedAt: new Date() });
    const booking = await Booking.create({
      userId: user._id,
      eventId: event._id,
      tickets: 1,
      unitPriceRupees: 2500,
      totalPriceRupees: 2500,
      status: "confirmed",
    });
    await Event.updateOne({ _id: event._id }, { $inc: { availableSeats: -1 } });
    await request(app)
      .post(`/api/bookings/${booking.id}/cancel`)
      .set(auth(userToken))
      .expect(200);
    expect((await Event.findById(event.id)).availableSeats).toBe(10);
  });
});
