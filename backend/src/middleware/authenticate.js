const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { ApiError, asyncHandler } = require("../utils/errors");

const authenticate = asyncHandler(async (req, res, next) => {
  const authorization = req.get("authorization");
  const match = authorization && authorization.match(/^Bearer ([^\s]+)$/);
  if (!match) throw new ApiError(401, "UNAUTHORIZED", "Authentication is required.");

  let claims;
  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error("JWT_SECRET is not configured.");
    claims = jwt.verify(match[1], secret, { algorithms: ["HS256"] });
  } catch {
    throw new ApiError(401, "UNAUTHORIZED", "The access token is invalid or expired.");
  }
  if (typeof claims.sub !== "string") {
    throw new ApiError(401, "UNAUTHORIZED", "The access token is invalid or expired.");
  }
  const user = await User.findById(claims.sub);
  if (!user) throw new ApiError(401, "UNAUTHORIZED", "The access token is invalid or expired.");
  req.user = user;
  next();
});

function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") {
    return next(new ApiError(403, "FORBIDDEN", "Administrator access is required."));
  }
  next();
}

module.exports = { authenticate, requireAdmin };
