const path = require("path");
const dotenv = require("dotenv");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/User");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

async function seedAdmin() {
  const name = process.env.ADMIN_NAME;
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!name || !email || !password || password.length < 12) {
    throw new Error("Set ADMIN_NAME, ADMIN_EMAIL, and an ADMIN_PASSWORD of at least 12 characters.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("ADMIN_EMAIL must be a valid email address.");
  }
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    if (await User.exists({ email })) {
      throw new Error("An account with ADMIN_EMAIL already exists; no account was changed.");
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await User.create({ name: name.trim(), email, passwordHash, role: "admin" });
    console.log(`Admin account created: ${admin.email}`);
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin().catch((error) => {
  console.error("Admin seed failed:", error.message);
  process.exitCode = 1;
});
