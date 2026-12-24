import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

describe("GET /api/mac/context", () => {
  it("returns platform, runningApps, and installedApps arrays", async () => {
    const app = createApp(loadServerConfig());
    const res = await request(app).get("/api/mac/context");
    expect(res.status).toBe(200);
    expect(typeof res.body.platform).toBe("string");
    expect(Array.isArray(res.body.runningApps)).toBe(true);
    expect(Array.isArray(res.body.installedApps)).toBe(true);
    expect(typeof res.body.timestamp).toBe("string");
  });
});
