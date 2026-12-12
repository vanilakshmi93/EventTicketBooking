const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const app = require("./app");
const { connectDatabase } = require("./config/database");

const port = Number(process.env.PORT) || 3000;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be configured with at least 32 characters.");
  process.exitCode = 1;
} else {
connectDatabase()
  .then(() => {
    const server = app.listen(port, () => {
      console.log(`Server listening on port ${port}`);
    });
    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.once(signal, () => {
        server.close(async () => {
          await require("mongoose").disconnect();
          process.exit(0);
        });
      });
    }
  })
  .catch((error) => {
    console.error("Failed to connect to MongoDB:", error.name);
    process.exitCode = 1;
  });
}
