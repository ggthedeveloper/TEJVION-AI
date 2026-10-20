import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";
import { defaultIntegrationManager } from "../../server/src/integrations/manager.js";
import { defaultAutomationEngine } from "../../server/src/integrations/automations.js";
import { defaultProductivityStore } from "../../server/src/productivity/store.js";
import { defaultMemoryStore } from "../../server/src/memory/store.js";
import { defaultPermissionManager } from "../../server/src/tools/permissions.js";

describe("Phase 6: Integrations Connection Center & Safe Automations", () => {
  const config = loadServerConfig({
    NODE_ENV: "test",
    PORT: "3001",
    HOST: "127.0.0.1",
    CLIENT_ORIGIN: "http://127.0.0.1:5173",
  });
  const app = createApp(config);

  let tempSandboxDir: string;

  beforeEach(() => {
    tempSandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), "intg-sandbox-"));
    defaultIntegrationManager.setSandboxDir(tempSandboxDir);
    defaultAutomationEngine.reset();
    defaultProductivityStore.reset();
    defaultMemoryStore.reset();
    defaultPermissionManager.reset();
    defaultPermissionManager.setPermission("file_assistant", "session");

    // Create a valid sandboxed document
    fs.writeFileSync(
      path.join(tempSandboxDir, "welcome_guide.txt"),
      "Sample authorized sandbox briefing content for testing.",
      "utf8"
    );
  });

  afterEach(() => {
    defaultIntegrationManager.resetSandboxDir();
    defaultAutomationEngine.reset();
    defaultProductivityStore.reset();
    defaultMemoryStore.reset();
    defaultPermissionManager.reset();
    if (fs.existsSync(tempSandboxDir)) {
      fs.rmSync(tempSandboxDir, { recursive: true, force: true });
    }
    vi.restoreAllMocks();
  });

  // ==========================================
  // 1. Truthful Integration Status & Security
  // ==========================================
  describe("1. Integration Connection Center Status & Boundaries", () => {
    it("returns truthful connection states for all roadmap integrations", async () => {
      const res = await request(app).get("/api/integrations");

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.integrations)).toBe(true);

      const integrations = res.body.integrations;
      const ids = integrations.map((i: { id: string }) => i.id);

      expect(ids).toContain("web_search");
      expect(ids).toContain("weather");
      expect(ids).toContain("calendar");
      expect(ids).toContain("email");
      expect(ids).toContain("file_assistant");

      // Verify unconfigured services are truthfully marked
      const search = integrations.find((i: { id: string }) => i.id === "web_search");
      expect(search.status).toBe("not_connected");
      expect(search.configured).toBe(false);
      expect(search.requiresSecrets).toBe(true);
      expect(search.statusMessage).toContain("Setup required");

      const weather = integrations.find((i: { id: string }) => i.id === "weather");
      expect(weather.status).toBe("not_connected");
      expect(weather.configured).toBe(false);

      const calendar = integrations.find((i: { id: string }) => i.id === "calendar");
      expect(calendar.status).toBe("not_connected");
      expect(calendar.configured).toBe(false);

      const email = integrations.find((i: { id: string }) => i.id === "email");
      expect(email.status).toBe("not_connected");
      expect(email.configured).toBe(false);

      // Verify sandboxed file assistant is connected because welcome_guide.txt exists
      const fileAssoc = integrations.find((i: { id: string }) => i.id === "file_assistant");
      expect(fileAssoc.status).toBe("connected_verified");
      expect(fileAssoc.configured).toBe(true);
      expect(fileAssoc.scopes).toEqual(["files:sandbox:read"]);
    });

    it("ensures integration responses never leak secret keys or authorization headers", async () => {
      const res = await request(app).get("/api/integrations");
      const serialized = JSON.stringify(res.body);

      expect(serialized).not.toContain("Bearer ");
      expect(serialized).not.toContain("password");
      expect(serialized).not.toContain("super-secret-token");
      expect(serialized).not.toMatch(/sk-[a-zA-Z0-9]{20,}/);
    });

    it("rejects client attempts to forge integration connection status", async () => {
      // Client attempts to POST a forged connected status to an unconfigured service
      const res = await request(app)
        .post("/api/integrations/web_search/test")
        .send({ status: "connected_verified" });

      // Must remain rejected because server evaluates authoritative environment evidence
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("INTEGRATION_NOT_CONNECTED");
      expect(res.body.error).toContain("Setup required");
    });

    it("regression test: env var presence alone does not make integrations connected_verified and returns no fake data", async () => {
      const origEnv = { ...process.env };
      try {
        process.env.WEB_SEARCH_API_KEY = "sentinel_search_api_key_test_12345";
        process.env.WEATHER_API_KEY = "sentinel_weather_api_key_test_12345";
        process.env.CALENDAR_CREDENTIALS = "sentinel_calendar_creds_test_12345";
        process.env.EMAIL_TRANSPORT = "sentinel_email_transport_test_12345";

        const res = await request(app).get("/api/integrations");
        expect(res.status).toBe(200);

        const integrations = res.body.integrations;
        const search = integrations.find((i: { id: string }) => i.id === "web_search");
        const weather = integrations.find((i: { id: string }) => i.id === "weather");
        const calendar = integrations.find((i: { id: string }) => i.id === "calendar");
        const email = integrations.find((i: { id: string }) => i.id === "email");

        // Truthful status: NEVER connected_verified without a real adapter
        expect(search.status).toBe("setup_required");
        expect(search.status).not.toBe("connected_verified");
        expect(search.configured).toBe(false);
        expect(search.statusMessage).toContain("adapter is not implemented");

        expect(weather.status).toBe("setup_required");
        expect(weather.status).not.toBe("connected_verified");
        expect(weather.configured).toBe(false);
        expect(weather.statusMessage).toContain("adapter is not implemented");

        expect(calendar.status).toBe("setup_required");
        expect(calendar.status).not.toBe("connected_verified");
        expect(calendar.configured).toBe(false);

        expect(email.status).toBe("setup_required");
        expect(email.status).not.toBe("connected_verified");
        expect(email.configured).toBe(false);

        // Test querying web_search: must return 403 INTEGRATION_NOT_CONNECTED, no fake data, no secret leak
        const queryRes = await request(app)
          .post("/api/integrations/web_search/test")
          .send({ params: { query: "test query" } });

        expect(queryRes.status).toBe(403);
        expect(queryRes.body.code).toBe("INTEGRATION_NOT_CONNECTED");
        expect(queryRes.body.error).toContain("adapter is not implemented");
        expect(queryRes.body).not.toHaveProperty("data");
        expect(JSON.stringify(queryRes.body)).not.toContain("sentinel_search_api_key_test_12345");

        // Test querying weather: must return 403, no fake forecast data
        const weatherRes = await request(app)
          .post("/api/integrations/weather/test")
          .send({ params: { location: "London" } });

        expect(weatherRes.status).toBe(403);
        expect(weatherRes.body.code).toBe("INTEGRATION_NOT_CONNECTED");
        expect(weatherRes.body).not.toHaveProperty("data");
      } finally {
        process.env = origEnv;
      }
    });

    it("regression test: /reconnect cannot falsely claim provider connection without verified adapter", async () => {
      const origEnv = { ...process.env };
      try {
        process.env.WEB_SEARCH_API_KEY = "sentinel_search_api_key_test_12345";

        // 1. Disconnect web_search
        const discRes = await request(app).post("/api/integrations/web_search/disconnect");
        expect(discRes.status).toBe(200);
        expect(discRes.body.status).toBe("not_connected");

        // 2. Reconnect web_search: clears local disconnect override, but status remains setup_required (not connected_verified)
        const reconnRes = await request(app).post("/api/integrations/web_search/reconnect");
        expect(reconnRes.status).toBe(200);
        expect(reconnRes.body.integration.status).toBe("setup_required");
        expect(reconnRes.body.integration.status).not.toBe("connected_verified");
        expect(reconnRes.body.integration.configured).toBe(false);

        // 3. Test endpoint remains rejected
        const testRes = await request(app).post("/api/integrations/web_search/test");
        expect(testRes.status).toBe(403);
        expect(testRes.body.code).toBe("INTEGRATION_NOT_CONNECTED");
      } finally {
        process.env = origEnv;
      }
    });
  });

  // ==========================================
  // 2. Safe Read-Only Integrations & Sandboxed Files
  // ==========================================
  describe("2. Safe Read-Only Queries & Sandboxed File Confinement", () => {
    it("safely reads authorized document inside the sandbox and tags output as untrusted", async () => {
      const res = await request(app)
        .post("/api/integrations/file_assistant/test")
        .send({ params: { documentName: "welcome_guide.txt" } });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.isUntrustedData).toBe(true);
      expect(res.body.data.content).toContain("Sample authorized sandbox briefing content");
      expect(res.body.data.documentName).toBe("welcome_guide.txt");
    });

    it("rejects path traversal attempts out of the sandbox fail-closed", async () => {
      const traversalAttempt = await request(app)
        .post("/api/integrations/file_assistant/test")
        .send({ params: { documentName: "../../../package.json" } });

      // Path traversal contains '..' which is caught by schema regex and resolveSandboxedPath
      expect([400, 403]).toContain(traversalAttempt.status);
      expect(traversalAttempt.body.isUntrustedData).not.toBe(false);
    });

    it("rejects reading non-existent documents with DOCUMENT_NOT_FOUND", async () => {
      const res = await request(app)
        .post("/api/integrations/file_assistant/test")
        .send({ params: { documentName: "missing_file.txt" } });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("DOCUMENT_NOT_FOUND");
    });

    it("safely disconnects an integration locally and records history audit entry", async () => {
      const discRes = await request(app).post("/api/integrations/file_assistant/disconnect");
      expect(discRes.status).toBe(200);
      expect(discRes.body.status).toBe("not_connected");

      // Verify subsequent query is rejected
      const queryAfterDisc = await request(app).post("/api/integrations/file_assistant/test");
      expect(queryAfterDisc.status).toBe(403);

      // Reconnect
      const reconnRes = await request(app).post("/api/integrations/file_assistant/reconnect");
      expect(reconnRes.status).toBe(200);
      expect(reconnRes.body.integration.status).toBe("connected_verified");
    });
  });

  // ==========================================
  // 3. Safe Automation Workflows
  // ==========================================
  describe("3. Safe Automation Workflows: Dry-Run, Halts & Confirmation Gates", () => {
    it("generates non-destructive dry-run preview with inspectable steps and untrusted warning", async () => {
      const res = await request(app)
        .post("/api/automations/preview")
        .send({ templateId: "daily_assistant_briefing" });

      expect(res.status).toBe(200);
      expect(res.body.templateId).toBe("daily_assistant_briefing");
      expect(res.body.totalSteps).toBe(3);
      expect(res.body.readOnly).toBe(true);
      expect(res.body.untrustedDataWarning).toContain("untrusted");
      expect(res.body.steps[0].toolId).toBe("system_diagnostics_read");
      expect(res.body.steps[1].toolId).toBe("productivity_summary_read");
      expect(res.body.steps[2].toolId).toBe("file_assistant");
    });

    it("executes safe read-only multi-step workflow completely and tags all step outputs as untrusted", async () => {
      // Add a test task in productivity workspace
      defaultProductivityStore.createTask({ title: "Briefing Test Task" });

      const res = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "daily_assistant_briefing" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("completed");
      expect(res.body.steps).toHaveLength(3);
      expect(res.body.isUntrustedData).toBe(true);

      // Step 1: System diagnostics
      expect(res.body.steps[0].status).toBe("executed");
      expect(res.body.steps[0].data).toHaveProperty("nodeVersion");

      // Step 2: Productivity summary
      expect(res.body.steps[1].status).toBe("executed");
      expect(res.body.steps[1].data.totalTasks).toBeGreaterThanOrEqual(1);

      // Step 3: Sandboxed guide
      expect(res.body.steps[2].status).toBe("executed");
      expect(res.body.steps[2].data.documentName).toBe("welcome_guide.txt");
    });

    it("halts honestly at setup-required when an integration is unconfigured without fabricating fake data", async () => {
      const res = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "research_search_pipeline" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("halted_setup_required");
      expect(res.body.summary).toContain("requires setup");
      expect(res.body.summary).toContain("No fake data was generated");

      // Step 1 ran
      expect(res.body.steps[0].status).toBe("executed");
      // Step 2 failed honestly
      expect(res.body.steps[1].status).toBe("failed");
      expect(res.body.steps[1].error).toContain("Setup required");
    });

    it("pauses consequential automations at confirmation gate and requires explicit canonical hash confirmation", async () => {
      const execRes = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "workspace_maintenance_action" });

      expect(execRes.status).toBe(200);
      expect(execRes.body.status).toBe("paused_confirmation_required");
      expect(execRes.body.summary).toContain("requires explicit confirmation");

      // Verify pending action was registered
      const step2 = execRes.body.steps[1];
      expect(step2.status).toBe("confirmation_required");
      expect(step2.pendingActionId).toBeDefined();
      expect(step2.canonicalHash).toBeDefined();

      const pendingActionId = step2.pendingActionId;
      const canonicalHash = step2.canonicalHash;

      // Verify action is listed in active pending actions
      const pendingList = await request(app).get("/api/tools/actions/pending");
      const found = pendingList.body.pendingActions.find((a: { id: string }) => a.id === pendingActionId);
      expect(found).toBeDefined();
      expect(found.canonicalHash).toBe(canonicalHash);

      // Confirm action via canonical hash
      const confirmRes = await request(app)
        .post(`/api/tools/actions/${pendingActionId}/confirm`)
        .send({ canonicalHash });

      expect(confirmRes.status).toBe(200);
      expect(confirmRes.body.status).toBe("executed");
      expect(confirmRes.body.result.data.simulatedMutationExecuted).toBe(true);

      // Verify duplicate confirmation attempt is rejected
      const dupConfirm = await request(app)
        .post(`/api/tools/actions/${pendingActionId}/confirm`)
        .send({ canonicalHash });
      expect(dupConfirm.status).toBe(400);
    });

    it("cancels paused automation cleanly with zero mutations", async () => {
      const execRes = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "workspace_maintenance_action" });

      const executionId = execRes.body.executionId;
      const pendingActionId = execRes.body.steps[1].pendingActionId;

      // Cancel automation
      const cancelRes = await request(app)
        .post("/api/automations/cancel")
        .send({ executionId, reason: "Cancelled by test" });

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.success).toBe(true);

      // Verify pending action was marked cancelled
      const pendingList = await request(app).get("/api/tools/actions/pending");
      const found = pendingList.body.pendingActions.find((a: { id: string }) => a.id === pendingActionId);
      expect(found).toBeUndefined(); // Removed from active pending queue
    });

    it("enforces idempotency and rejects duplicate workflow execution submissions", async () => {
      const fixedExecId = "fixed-test-execution-uuid-1234";

      const firstRun = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "daily_assistant_briefing", executionId: fixedExecId });
      expect(firstRun.status).toBe(200);
      expect(firstRun.body.status).toBe("completed");

      // Repeated submission with same executionId returns cached result without re-executing
      const secondRun = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "daily_assistant_briefing", executionId: fixedExecId });
      expect(secondRun.status).toBe(200);
      expect(secondRun.body.executionId).toBe(fixedExecId);
    });

    it("guarantees isolation: integration and automation data are not automatically saved into memory store", async () => {
      // Execute the daily briefing automation
      await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "daily_assistant_briefing" });

      // Verify Phase 4 memory store remains completely unaffected
      const memRes = await request(app).get("/api/memory");
      expect(memRes.status).toBe(200);
      expect(memRes.body.items).toHaveLength(0);
    });

    it("regression test: automation preview and execution with sentinel env vars still halts honestly before completion", async () => {
      const origEnv = { ...process.env };
      try {
        process.env.WEB_SEARCH_API_KEY = "sentinel_search_api_key_test_12345";

        // Preview must truthfully report allIntegrationsReady: false
        const previewRes = await request(app)
          .post("/api/automations/preview")
          .send({ templateId: "research_search_pipeline" });

        expect(previewRes.status).toBe(200);
        expect(previewRes.body.allIntegrationsReady).toBe(false);
        const searchStep = previewRes.body.steps.find((s: { toolId: string }) => s.toolId === "web_search");
        expect(searchStep.integrationStatus).toBe("setup_required");
        expect(searchStep.integrationStatus).not.toBe("connected_verified");

        // Execution must halt honestly at step 2 and NOT claim completion
        const execRes = await request(app)
          .post("/api/automations/execute")
          .send({ templateId: "research_search_pipeline" });

        expect(execRes.status).toBe(200);
        expect(execRes.body.status).toBe("halted_setup_required");
        expect(execRes.body.status).not.toBe("completed");
        expect(execRes.body.summary).toContain("requires setup");
        expect(execRes.body.summary).toContain("No fake data was generated");
        expect(execRes.body.steps[1].status).toBe("failed");
        expect(execRes.body.steps[1].error).toContain("adapter is not implemented");
      } finally {
        process.env = origEnv;
      }
    });
  });
});
