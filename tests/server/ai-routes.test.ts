import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

describe("AI Neural Core Routes (/api/ai)", () => {
  const config = loadServerConfig({
    NODE_ENV: "test",
    PORT: "3001",
    HOST: "127.0.0.1",
    CLIENT_ORIGIN: "http://127.0.0.1:5173",
  });
  const app = createApp(config);

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET /api/ai/status returns provider connection status and setup details", async () => {
    const res = await request(app).get("/api/ai/status");

    expect(res.status).toBe(200);
    expect(res.body).toBeDefined();
    expect(res.body.provider).toBe("ollama");
    expect(typeof res.body.status).toBe("string");
    expect(typeof res.body.baseUrl).toBe("string");
    expect(Array.isArray(res.body.availableModels)).toBe(true);
    expect(res.body.cloudProviders).toBeDefined();
  });

  it("GET /api/ai/models returns installed models list", async () => {
    const res = await request(app).get("/api/ai/models");

    expect([200, 502, 503]).toContain(res.status);
    expect(Array.isArray(res.body.models)).toBe(true);
  });

  it("GET /api/ai/models does not expose upstream connection details", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new Error("connect ECONNREFUSED 127.0.0.1:11434 with secret-token")
    );

    const res = await request(app).get("/api/ai/models");

    expect(res.status).toBe(503);
    expect(res.body.message).toBe("Failed to reach Ollama provider. Please verify service connection.");
    expect(res.body.message).not.toContain("secret-token");
    expect(res.body.message).not.toContain("127.0.0.1");
  });

  it("POST /api/ai/chat rejects request with empty prompt", async () => {
    const res = await request(app).post("/api/ai/chat").send({});

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AI_REQUEST");
  });

  it("POST /api/ai/chat handles Ollama chat response with mocked fetch", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/chat")) {
        return new Response(
          JSON.stringify({
            model: "qwen3:4b",
            message: { role: "assistant", content: "Good evening, Sir. All systems nominal." },
            done: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const res = await request(app).post("/api/ai/chat").send({
      provider: "ollama",
      prompt: "Hello",
      userTitle: "Sir",
      persona: "jarvis",
    });

    expect(res.status).toBe(200);
    expect(res.body.text).toBe("Good evening, Sir. All systems nominal.");
    expect(res.body.provider).toBe("ollama");
  });

  it("POST /api/ai/chat/stream sets text/event-stream headers and emits SSE events", async () => {
    const fakeStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            JSON.stringify({
              model: "qwen3:4b",
              message: { role: "assistant", content: "Hello Sir" },
              done: true,
            }) + "\n"
          )
        );
        controller.close();
      },
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/chat")) {
        return new Response(fakeStream, {
          status: 200,
          headers: { "Content-Type": "application/x-ndjson" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const res = await request(app)
      .post("/api/ai/chat/stream")
      .send({
        provider: "ollama",
        prompt: "Hello",
        userTitle: "Sir",
      });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.text).toContain("event: chunk");
    expect(res.text).toContain("Hello Sir");
    expect(res.text).toContain("event: done");
  });

  it("POST /api/ai/chat/stream rejects unsupported providers before opening SSE", async () => {
    const res = await request(app)
      .post("/api/ai/chat/stream")
      .send({ provider: "unknown-provider", prompt: "Hello" });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("INVALID_AI_PROVIDER");
    expect(res.headers["content-type"]).not.toContain("text/event-stream");
  });

  it("POST /api/ai/chat/stream streams SSE chunks when Gemini upstream succeeds", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    const encoder = new TextEncoder();
    const ssePayload =
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Hello " }] } }] })}\n\n` +
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Gaurav" }] } }] })}\n\n`;

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(ssePayload));
          controller.close();
        },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await request(app)
      .post("/api/ai/chat/stream")
      .send({ provider: "gemini", prompt: "Hi" });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.text).toContain("event: chunk");
    expect(res.text).toContain("Hello ");
    expect(res.text).toContain("Gaurav");
    expect(res.text).toContain("event: done");
  });
});
