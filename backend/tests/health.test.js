const request = require("supertest");
const app = require("../src/app");

describe("GET /health", () => {
  test("returns an OK status and JSON health response", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });
});
