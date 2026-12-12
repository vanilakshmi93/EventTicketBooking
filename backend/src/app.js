const express = require("express");
const crypto = require("crypto");
const authRoutes = require("./routes/auth");
const { router: eventRoutes } = require("./routes/events");
const bookingRoutes = require("./routes/bookings");
const { ApiError } = require("./utils/errors");

const app = express();

app.disable("x-powered-by");
app.use((req, res, next) => {
  const requestId = crypto.randomUUID();
  req.requestId = requestId;
  res.set("X-Request-ID", requestId);
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "no-referrer");

  const allowedOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const origin = req.get("origin");
  if (origin && allowedOrigins.includes(origin)) {
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  }
  if (req.method === "OPTIONS") return res.sendStatus(origin && !allowedOrigins.includes(origin) ? 403 : 204);
  next();
});
app.use(express.json({ limit: "1mb" }));

app.get("/health", (req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/bookings", bookingRoutes);

app.use((req, res, next) => {
  next(new ApiError(404, "NOT_FOUND", "The requested resource was not found."));
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  let apiError = error;
  if (error?.type === "entity.parse.failed") {
    apiError = new ApiError(400, "INVALID_JSON", "Request body must contain valid JSON.");
  } else if (error?.type === "entity.too.large") {
    apiError = new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
  } else if (error?.name === "ValidationError") {
    apiError = new ApiError(400, "INVALID_INPUT", "Request data failed validation.");
  } else if (error?.name === "CastError") {
    apiError = new ApiError(400, "INVALID_INPUT", "A supplied identifier is invalid.");
  } else if (error?.code === 11000) {
    apiError = new ApiError(409, "DUPLICATE_RESOURCE", "A resource with these details already exists.");
  } else if (!(error instanceof ApiError)) {
    console.error("Unhandled API error", { requestId: req.requestId, name: error?.name || "Error" });
    apiError = new ApiError(500, "INTERNAL_ERROR", "An unexpected error occurred.");
  }

  res.status(apiError.status).json({
    error: {
      code: apiError.code,
      message: apiError.message,
      requestId: req.requestId,
    },
  });
});

module.exports = app;
