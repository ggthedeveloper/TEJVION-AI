import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

describe("Safe Server Error Handling & Sentinel Leak Prevention", () => {
  const config = loadServerConfig({
    NODE_ENV: "test",
    PORT: "3001",
    HOST: "127.0.0.1",
  });

  const FAKE_SENTINEL_SECRET = "SENTINEL_SECRET_TEST_TOKEN_12345_DO_NOT_LEAK";

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("handles unexpected errors with HTTP 500 and sanitized response without leaking sentinel", async () => {
    const app = createApp(config, (testApp) => {
      // Register a test route that throws an error containing a sensitive secret
      testApp.get("/api/test-error", () => {
        throw new Error(`Database connection failed for token ${FAKE_SENTINEL_SECRET}`);
      });
    });

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(app).get("/api/test-error");

    expect(response.status).toBe(500);
    expect(response.headers["content-type"]).toMatch(/application\/json/);

    // Assert response body does NOT leak the secret
    expect(response.body).toEqual({
      error: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
      requestId: expect.any(String),
    });

    // Verify response string serialization never contains the sentinel
    const serializedResponse = JSON.stringify(response.body) + JSON.stringify(response.headers);
    expect(serializedResponse).not.toContain(FAKE_SENTINEL_SECRET);
    expect(serializedResponse).not.toContain("Database connection failed");

    // Assert console logs NEVER contain the raw error message or the sentinel secret
    expect(consoleErrorSpy).toHaveBeenCalled();
    const loggedMessages = consoleErrorSpy.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(loggedMessages).not.toContain(FAKE_SENTINEL_SECRET);
    expect(loggedMessages).not.toContain("Database connection failed");

    // Verify structured safe log format
    expect(loggedMessages).toMatch(
      /\[ServerError\] category=INTERNAL_SERVER_ERROR type=Error requestId=/
    );
  });

  it("assigns and propagates X-Request-ID header", async () => {
    const app = createApp(config);

    const customRequestId = "custom-test-trace-id-9999";
    const response = await request(app)
      .get("/api/health")
      .set("X-Request-ID", customRequestId);

    expect(response.status).toBe(200);
    expect(response.headers["x-request-id"]).toBe(customRequestId);
  });
});
