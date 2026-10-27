import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

describe("Browser New Tab Permission & Confirmation Gate (<browser_open_tab />)", () => {
  const config = loadServerConfig({});
  const app = createApp(config);

  it("browser_open_tab strictly requires explicit user confirmation before opening any website", async () => {
    // 1. Initiate execute request -> MUST halt and require confirmation
    const res = await request(app)
      .post("/api/tools/execute")
      .send({
        toolId: "browser_open_tab",
        params: { url: "https://google.com" },
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("confirmation_required");
    expect(res.body.pendingAction).toBeDefined();
    expect(res.body.pendingAction.toolId).toBe("browser_open_tab");
    expect(res.body.pendingAction.canonicalHash).toBeTruthy();

    const pending = res.body.pendingAction;

    // 2. Before user confirms, nothing executes
    // User confirms -> Executes and returns normalized URL for client tab opening
    const confirmRes = await request(app)
      .post(`/api/tools/actions/${pending.id}/confirm`)
      .send({ canonicalHash: pending.canonicalHash });

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.status).toBe("executed");
    expect(confirmRes.body.result).toBeDefined();
    expect(confirmRes.body.result.data.action).toBe("open_browser_tab");
    expect(confirmRes.body.result.data.url).toBe("https://google.com/");
  });

  it("cancelling browser_open_tab aborts the action without opening anything", async () => {
    const res = await request(app)
      .post("/api/tools/execute")
      .send({
        toolId: "browser_open_tab",
        params: { url: "https://youtube.com" },
      });

    const pending = res.body.pendingAction;

    // Cancel action
    const cancelRes = await request(app)
      .post(`/api/tools/actions/${pending.id}/cancel`)
      .send({ reason: "User cancelled request" });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.success).toBe(true);

    // Attempting to confirm after cancellation fails
    const confirmRes = await request(app)
      .post(`/api/tools/actions/${pending.id}/confirm`)
      .send({ canonicalHash: pending.canonicalHash });

    expect(confirmRes.status).toBe(400);
    expect(confirmRes.body.code).toBe("ACTION_CANCELLED");
  });
});
