import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

describe("Backend Health Endpoint (GET /api/health)", () => {
  const config = loadServerConfig({
    NODE_ENV: "test",
    PORT: "3001",
    HOST: "127.0.0.1",
    CLIENT_ORIGIN: "http://127.0.0.1:5173",
  });
  const app = createApp(config);

  it("returns HTTP 200 with expected safe JSON payload", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/application\/json/);

    expect(response.body).toEqual({
      status: "ok",
      timestamp: expect.any(String),
      version: "0.1.0",
      service: "tejvion-core",
    });

    // Ensure timestamp is valid ISO string
    const parsedDate = new Date(response.body.timestamp);
    expect(parsedDate.toISOString()).toBe(response.body.timestamp);
  });

  it("does not leak environment variables, system paths, or secret properties", async () => {
    const response = await request(app).get("/api/health");

    // Strictly ensure only the 4 expected fields are present
    const keys = Object.keys(response.body);
    expect(keys.sort()).toEqual(["service", "status", "timestamp", "version"].sort());
  });

  it("includes basic security headers on response", async () => {
    const response = await request(app).get("/api/health");

    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
  });

  it("returns HTTP 404 for nonexistent routes with safe JSON", async () => {
    const response = await request(app).get("/api/unrecognized-endpoint");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: "Not Found",
      code: "ROUTE_NOT_FOUND",
      requestId: expect.any(String),
    });
  });
});
