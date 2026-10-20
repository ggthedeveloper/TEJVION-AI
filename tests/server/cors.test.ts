import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe("CORS Security & Deliberate Origin Rejection", () => {
  const config = loadServerConfig({
    NODE_ENV: "test",
    PORT: "3001",
    HOST: "127.0.0.1",
    CLIENT_ORIGIN: "http://127.0.0.1:5173",
  });
  const app = createApp(config);

  it("permits requests from the configured allowed origin", async () => {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "http://127.0.0.1:5173");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:5173");
    expect(response.body.status).toBe("ok");
  });

  it("permits requests from alternative local development origins", async () => {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "http://localhost:5173");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
  });

  it("permits requests from local build preview origins (port 4173)", async () => {
    const response1 = await request(app)
      .get("/api/health")
      .set("Origin", "http://127.0.0.1:4173");
    expect(response1.status).toBe(200);
    expect(response1.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:4173");

    const response2 = await request(app)
      .get("/api/health")
      .set("Origin", "http://localhost:4173");
    expect(response2.status).toBe(200);
    expect(response2.headers["access-control-allow-origin"]).toBe("http://localhost:4173");
  });

  it("regression check: verifies client Vite preview config is aligned to port 4173, loopback host, and API proxy", () => {
    const viteConfigPath = path.resolve(__dirname, "../../client/vite.config.ts");
    const content = fs.readFileSync(viteConfigPath, "utf8");

    expect(content).toContain("preview:");
    expect(content).toMatch(/preview:\s*\{[\s\S]*?port:\s*4173/);
    expect(content).toMatch(/preview:\s*\{[\s\S]*?host:\s*["']127\.0\.0\.1["']/);
    expect(content).toMatch(/preview:\s*\{[\s\S]*?target:\s*["']http:\/\/127\.0\.0\.1:3001["']/);
    expect(content).toMatch(/server:\s*\{[\s\S]*?port:\s*5173/);
  });

  it("permits requests with no Origin header (same-origin, curl, server-to-server)", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });

  it("deliberately rejects requests from disallowed origins with HTTP 403 Forbidden (not 500)", async () => {
    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await request(app)
      .get("/api/health")
      .set("Origin", "https://malicious-unauthorized-site.com");

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: "Origin not allowed",
      code: "CORS_FORBIDDEN",
      requestId: expect.any(String),
    });

    // Ensure the disallowed origin is NOT set in CORS allow header
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();

    // Verify intentional warning log
    expect(consoleWarnSpy).toHaveBeenCalled();
    const logOutput = consoleWarnSpy.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logOutput).toContain("[Security] CORS origin rejected");
  });

  it("rejects preflight OPTIONS requests from disallowed origins with HTTP 403", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const response = await request(app)
      .options("/api/health")
      .set("Origin", "https://attacker.example.org");

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CORS_FORBIDDEN");
  });
});
