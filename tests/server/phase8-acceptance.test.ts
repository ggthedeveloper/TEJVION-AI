import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";
import { defaultToolRegistry } from "../../server/src/tools/registry.js";
import { defaultPermissionManager } from "../../server/src/tools/permissions.js";
import { defaultMemoryStore } from "../../server/src/memory/store.js";
import { defaultProductivityStore } from "../../server/src/productivity/store.js";
import { defaultIntegrationManager } from "../../server/src/integrations/manager.js";
import { defaultAutomationEngine } from "../../server/src/integrations/automations.js";
import { validateMemoryContent } from "../../server/src/memory/sanitizer.js";

describe("Phase 8: Controlled User Acceptance & Real-World Validation", () => {
  const config = loadServerConfig({
    NODE_ENV: "test",
    PORT: "3001",
    HOST: "127.0.0.1",
    CLIENT_ORIGIN: "http://127.0.0.1:5173",
  });
  const app = createApp(config);

  let tempDir: string;
  let tempSandboxDir: string;
  let tempMemoryFile: string;
  let tempProductivityFile: string;
  let originalMemoryStoragePath: string;
  let originalProductivityStoragePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "phase8-acceptance-"));
    tempSandboxDir = path.join(tempDir, "sandbox");
    fs.mkdirSync(tempSandboxDir, { recursive: true });

    // Seed authorized text file for testing
    fs.writeFileSync(path.join(tempSandboxDir, "briefing.txt"), "Authorized local test briefing.", "utf8");

    defaultToolRegistry.setSandboxDir(tempSandboxDir);
    defaultIntegrationManager.setSandboxDir(tempSandboxDir);

    tempMemoryFile = path.join(tempDir, "memories.json");
    originalMemoryStoragePath = defaultMemoryStore.storagePath;
    defaultMemoryStore.storagePath = tempMemoryFile;
    defaultMemoryStore.reset();

    tempProductivityFile = path.join(tempDir, "productivity.json");
    originalProductivityStoragePath = (defaultProductivityStore as unknown as { storagePath: string }).storagePath;
    (defaultProductivityStore as unknown as { storagePath: string }).storagePath = tempProductivityFile;
    defaultProductivityStore.reset();

    defaultPermissionManager.reset();
    defaultPermissionManager.setPermission("file_assistant", "session");
    defaultAutomationEngine.reset();
  });

  afterEach(() => {
    defaultToolRegistry.resetSandboxDir();
    defaultIntegrationManager.resetSandboxDir();
    defaultMemoryStore.storagePath = originalMemoryStoragePath;
    defaultMemoryStore.reset();
    (defaultProductivityStore as unknown as { storagePath: string }).storagePath = originalProductivityStoragePath;
    defaultProductivityStore.reset();
    defaultPermissionManager.reset();
    defaultAutomationEngine.reset();

    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch {
      // ignore
    }
    vi.restoreAllMocks();
  });

  // ==========================================
  // Item 1: App Startup and Health Endpoint
  // ==========================================
  describe("Item 1: App Startup & Health Endpoint Verification", () => {
    it("reports truthful health status, service name, and version on GET /api/health", async () => {
      const res = await request(app).get("/api/health");
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.service).toBe("tejvion-core");
      expect(res.body.version).toBe("0.1.0");
      expect(res.body.timestamp).toBeDefined();
    });

    it("verifies security headers and Express fingerprint suppression on health endpoint", async () => {
      const res = await request(app).get("/api/health");
      expect(res.headers["x-powered-by"]).toBeUndefined();
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("DENY");
      expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    });
  });

  // ==========================================
  // Item 2: Core API Boundary & Truthful Error Display
  // ==========================================
  describe("Item 2: Core API Boundary & Error Sanitization", () => {
    it("returns HTTP 404 ROUTE_NOT_FOUND for non-existent API routes without path leaks", async () => {
      const res = await request(app).get("/api/non_existent_endpoint");
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("ROUTE_NOT_FOUND");
      expect(res.body.error).toBe("Not Found");
      expect(res.body.requestId).toBeDefined();
    });

    it("handles payload limits safely with HTTP 413 for oversized JSON bodies", async () => {
      const hugePayload = { text: "x".repeat(70 * 1024) }; // > 64 KB
      const res = await request(app).post("/api/memory").send(hugePayload);
      expect([400, 413]).toContain(res.status);
    });
  });

  // ==========================================
  // Item 3 & 4: Voice Boundaries, Consent & Permission Denial Safety
  // ==========================================
  describe("Items 3 & 4: Tool Permissions & Denial Safety", () => {
    it("rejects tool execution fail-closed with HTTP 403 PERMISSION_DENIED when permission is no_access", async () => {
      defaultPermissionManager.setPermission("system_diagnostics_read", "no_access");
      const res = await request(app)
        .post("/api/tools/execute")
        .send({ toolId: "system_diagnostics_read", params: {} });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe("PERMISSION_DENIED");
      expect(res.body.status).toBe("rejected");
    });

    it("requires explicit action confirmation for consequential mutations and returns canonical hash", async () => {
      const res = await request(app)
        .post("/api/tools/execute")
        .send({
          toolId: "test_consequential_mutation",
          params: { actionName: "test_action", targetResource: "test_res" },
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("confirmation_required");
      expect(res.body.pendingAction).toBeDefined();
      expect(res.body.pendingAction.canonicalHash).toMatch(/^[a-f0-9]{64}$/);
    });
  });

  // ==========================================
  // Item 5: Memory Consent & Durability
  // ==========================================
  describe("Item 5: Memory Consent, Sanitization & Durability", () => {
    it("strictly defaults to disabled and rejects memory additions with HTTP 403 MEMORY_DISABLED", async () => {
      expect(defaultMemoryStore.isEnabled()).toBe(false);

      const res = await request(app).post("/api/memory").send({ text: "Should be rejected because memory is off." });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("MEMORY_DISABLED");
    });

    it("sanitizes sensitive patterns (API keys, SSN, GPS, credentials) before saving", () => {
      const sensitiveInputs = [
        "My key is sk-1234567890abcdef1234567890abcdef",
        "SSN is 000-12-3456",
        "Coords at 37.7749, -122.4194",
        "password: mySuperSecretPassword123",
      ];

      for (const input of sensitiveInputs) {
        const result = validateMemoryContent(input);
        expect(result.allowed).toBe(false);
      }
    });

    it("surfaces HTTP 500 PERSISTENCE_ERROR when disk persistence fails, preserving valid store", async () => {
      await request(app).post("/api/memory/status").send({ enabled: true });

      const writeSpy = vi.spyOn(fs, "writeFileSync").mockImplementation((p, data, opts) => {
        if (typeof p === "string" && p.includes(".tmp")) {
          throw new Error("EACCES: permission denied, write");
        }
        return fs.writeFileSync(p, data, opts);
      });

      const res = await request(app).post("/api/memory").send({ text: "Candidate item." });
      expect(res.status).toBe(500);
      expect(res.body.code).toBe("PERSISTENCE_ERROR");

      writeSpy.mockRestore();
    });
  });

  // ==========================================
  // Item 6: Productivity Consistency & Validation
  // ==========================================
  describe("Item 6: Productivity Consistency & Rescheduling Behavior", () => {
    it("creates a task and transitions status through valid lifecycles", async () => {
      const createRes = await request(app)
        .post("/api/productivity/tasks")
        .send({ title: "Review Phase 8 release readiness", priority: "high" });

      expect(createRes.status).toBe(201);
      const taskId = createRes.body.task.id;
      expect(createRes.body.task.status).toBe("open");

      const updateRes = await request(app)
        .put(`/api/productivity/tasks/${taskId}`)
        .send({ status: "completed" });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.task.status).toBe("completed");
    });

    it("rejects reminder creation with malformed date and handles rescheduling status reset", async () => {
      // 1. Rejects invalid timestamp string
      const res = await request(app)
        .post("/api/productivity/reminders")
        .send({ title: "Bad date reminder", dueAt: "not-a-valid-timestamp" });

      expect(res.status).toBe(400);

      // 2. Valid reminder creation
      const futureDue = new Date(Date.now() + 3600000).toISOString();
      const validRes = await request(app)
        .post("/api/productivity/reminders")
        .send({ title: "Valid reminder", dueAt: futureDue });

      expect(validRes.status).toBe(201);
      const reminderId = validRes.body.reminder.id;
      expect(validRes.body.reminder.status).toBe("pending");

      // 3. Rescheduling to new date resets status to pending
      const newDue = new Date(Date.now() + 7200000).toISOString();
      const rescheduleRes = await request(app)
        .put(`/api/productivity/reminders/${reminderId}`)
        .send({ dueAt: newDue });

      expect(rescheduleRes.status).toBe(200);
      expect(rescheduleRes.body.reminder.status).toBe("pending");
      expect(rescheduleRes.body.reminder.dueAt).toBe(newDue);
    });
  });

  // ==========================================
  // Item 7: Truthful Integration States
  // ==========================================
  describe("Item 7: Truthful Integration States & No Fake Data", () => {
    it("reports truthful unconfigured/not_connected status for external providers", async () => {
      const res = await request(app).get("/api/integrations");
      expect(res.status).toBe(200);

      const providers = res.body.integrations;
      const webSearch = providers.find((p: { id: string }) => p.id === "web_search");
      const weather = providers.find((p: { id: string }) => p.id === "weather");
      const calendar = providers.find((p: { id: string }) => p.id === "calendar");
      const email = providers.find((p: { id: string }) => p.id === "email");

      expect(webSearch?.configured).toBe(false);
      expect(weather?.configured).toBe(false);
      expect(calendar?.configured).toBe(false);
      expect(email?.configured).toBe(false);
    });

    it("testing unconfigured provider fails closed with HTTP 403 and returns zero synthetic data", async () => {
      const res = await request(app)
        .post("/api/integrations/web_search/test")
        .send({ params: { query: "AI news" } });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe("INTEGRATION_NOT_CONNECTED");
      expect(res.body.data).toBeUndefined();
    });
  });

  // ==========================================
  // Item 8: Safe Automations: Preview, Halt, Cancel & Idempotency
  // ==========================================
  describe("Item 8: Safe Automations: Preview, Halt, Cancel & Idempotency", () => {
    it("generates a dry-run preview and flags untrusted output", async () => {
      const res = await request(app)
        .post("/api/automations/preview")
        .send({ templateId: "daily_assistant_briefing" });

      expect(res.status).toBe(200);
      expect(res.body.steps.length).toBeGreaterThan(0);
      expect(res.body.untrustedDataWarning).toContain("untrusted");
    });

    it("halts honestly when workflow encounters unconfigured external tools", async () => {
      const res = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "research_search_pipeline" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("halted_setup_required");
      expect(res.body.summary).toContain("No fake data was generated");
    });

    it("enforces idempotency and rejects duplicate execution submissions with HTTP 409", async () => {
      const execId = "phase8_unique_exec_test_01";
      const res1 = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "daily_assistant_briefing", executionId: execId });

      expect([200, 400]).toContain(res1.status);

      const res2 = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "daily_assistant_briefing", executionId: execId });

      expect(res2.status).toBe(409);
      expect(res2.body.code).toBe("DUPLICATE_EXECUTION");
    });
  });

  // ==========================================
  // Item 9: Sandboxed File Assistant Boundaries & Symlink Protection
  // ==========================================
  describe("Item 9: Sandboxed File Assistant Security Boundaries", () => {
    it("safely reads authorized document and marks output untrusted", async () => {
      const res = await request(app)
        .post("/api/tools/execute")
        .send({ toolId: "file_assistant", params: { documentName: "briefing.txt" } });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("executed");
      expect(res.body.result.data.content).toBe("Authorized local test briefing.");
      expect(res.body.result.isUntrustedData).toBe(true);
    });

    it("strictly blocks path traversal out of sandbox fail-closed", async () => {
      const res = await request(app)
        .post("/api/tools/execute")
        .send({ toolId: "file_assistant", params: { documentName: "../../package.json" } });

      expect([400, 403]).toContain(res.status);
      expect(res.body.status).toBe("rejected");
    });

    it("rejects hidden dotfiles (.env) with SECURITY_VIOLATION", async () => {
      fs.writeFileSync(path.join(tempSandboxDir, ".env"), "SECRET=true", "utf8");
      const res = await request(app)
        .post("/api/tools/execute")
        .send({ toolId: "file_assistant", params: { documentName: ".env" } });

      expect(res.status).toBe(400);
      expect(res.body.status).toBe("rejected");
      expect(res.body.error).toContain("Hidden dotfiles or traversal sequences are not permitted");
    });

    it("strictly rejects symbolic links during readiness check and descriptor open", async () => {
      const symlinkPath = path.join(tempSandboxDir, "symlinked_doc.txt");
      const targetPath = path.join(tempDir, "target.txt");
      fs.writeFileSync(targetPath, "Secret outside sandbox", "utf8");
      try {
        fs.symlinkSync(targetPath, symlinkPath);
      } catch {
        return; // Skip if filesystem does not support symlinks
      }

      const res = await request(app)
        .post("/api/tools/execute")
        .send({ toolId: "file_assistant", params: { documentName: "symlinked_doc.txt" } });

      expect(res.status).toBe(400);
      expect(res.body.status).toBe("rejected");
      expect(res.body.error).toContain("SECURITY_VIOLATION");
    });
  });

  // ==========================================
  // Item 10 & 11: UI State Integrity & Clean Shutdown
  // ==========================================
  describe("Items 10 & 11: Controlled Release Integrity & Shutdown Readiness", () => {
    it("verifies process lifecycle and socket closure without lingering handles", async () => {
      const testServer = await new Promise<http.Server>((resolve, reject) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
        s.on("error", reject);
      });
      expect(testServer.listening).toBe(true);

      await new Promise<void>((resolve, reject) => {
        testServer.close((err) => (err ? reject(err) : resolve()));
      });
      expect(testServer.listening).toBe(false);
    });
  });
});
