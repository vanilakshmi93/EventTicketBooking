const { Types } = require("mongoose");
const { invalid } = require("./errors");

const categories = new Set(["concert", "conference", "sports", "theatre"]);

function isNonEmptyString(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= maxLength;
}

function requireString(value, field, maxLength) {
  if (!isNonEmptyString(value, maxLength)) {
    throw invalid(`${field} must be a non-empty string of at most ${maxLength} characters.`);
  }
  return value.trim();
}

function requireInteger(value, field, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw invalid(`${field} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function isRupeeAmount(value) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isSafeInteger(Math.round(value * 100)) &&
    Math.round(value * 100) / 100 === value
  );
}

function requireRupees(value, field, { min = 0.01 } = {}) {
  if (!isRupeeAmount(value) || value < min) {
    throw invalid(`${field} must be an INR amount with at most two decimal places.`);
  }
  return Math.round(value * 100) / 100;
}

function requireUtcDate(value, field) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    throw invalid(`${field} must be a valid ISO 8601 UTC timestamp.`);
  }
  return new Date(value);
}

function requireCategory(value) {
  if (typeof value !== "string" || !categories.has(value)) {
    throw invalid("category must be concert, conference, sports, or theatre.");
  }
  return value;
}

function requireObjectId(value, field) {
  if (!Types.ObjectId.isValid(value) || new Types.ObjectId(value).toString() !== value) {
    throw invalid(`${field} must be a valid ID.`);
  }
  return value;
}

function parsePagination(query) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isSafeInteger(page) || page < 1) throw invalid("page must be a positive integer.");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw invalid("limit must be an integer between 1 and 100.");
  }
  return { page, limit, skip: (page - 1) * limit };
}

module.exports = {
  categories,
  isNonEmptyString,
  isRupeeAmount,
  requireCategory,
  requireInteger,
  requireObjectId,
  requireRupees,
  requireString,
  requireUtcDate,
  parsePagination,
};
