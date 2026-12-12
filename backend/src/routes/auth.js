const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const User = require("../models/User");
const { ApiError, asyncHandler, invalid } = require("../utils/errors");
const { isNonEmptyString } = require("../utils/validation");

const router = express.Router();
const passwordPattern = /^[^\s].{6,70}[^\s]$/;
const dummyPasswordHash = bcrypt.hashSync("invalid-credential-placeholder", 10);
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (req, res, next) => {
    next(new ApiError(429, "RATE_LIMITED", "Too many attempts. Please try again later."));
  },
});

function safeUser(user) {
  return {
    userId: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

router.post(
  "/register",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body || {};
    if (!isNonEmptyString(name, 100)) throw invalid("name must be a non-empty string.");
    if (
      typeof email !== "string" ||
      email.trim().length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      throw invalid("email must be a valid email address.");
    }
    if (typeof password !== "string" || !passwordPattern.test(password)) {
      throw invalid("password must be between 8 and 72 characters and cannot start or end with whitespace.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) {
      throw new ApiError(409, "EMAIL_TAKEN", "An account with this email already exists.");
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: "user",
    });
    res.status(201).json({ user: safeUser(user) });
  }),
);

router.post(
  "/login",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || typeof password !== "string") {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");
    const passwordMatches = await bcrypt.compare(password, user?.passwordHash || dummyPasswordHash);
    if (!user || !passwordMatches) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error("JWT_SECRET is not configured.");
    const accessToken = jwt.sign({ sub: user._id.toString() }, secret, {
      algorithm: "HS256",
      expiresIn: "1h",
      issuer: "event-ticket-booking",
      audience: "event-ticket-booking-users",
    });
    res.json({ accessToken, user: safeUser(user) });
  }),
);

module.exports = router;
