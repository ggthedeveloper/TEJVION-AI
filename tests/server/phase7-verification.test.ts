import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";
import { defaultToolRegistry } from "../../server/src/tools/registry.js";
import { defaultPermissionManager } from "../../server/src/tools/permissions.js";
import { defaultMemoryStore } from "../../server/src/memory/store.js";
import { defaultIntegrationManager } from "../../server/src/integrations/manager.js";
import { defaultAutomationEngine } from "../../server/src/integrations/automations.js";

describe("Phase 7: Security Hardening, Boundary Enforcement & Release Readiness", () => {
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
  let originalMemoryStoragePath: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "phase7-test-"));
    tempSandboxDir = path.join(tempDir, "sandbox");
    fs.mkdirSync(tempSandboxDir, { recursive: true });

    // Seed an authorized file so file_assistant status is operational
    fs.writeFileSync(path.join(tempSandboxDir, "welcome.txt"), "Welcome guide content", "utf8");

    defaultToolRegistry.setSandboxDir(tempSandboxDir);
    defaultIntegrationManager.setSandboxDir(tempSandboxDir);

    tempMemoryFile = path.join(tempDir, "memories.json");
    originalMemoryStoragePath = defaultMemoryStore.storagePath;
    defaultMemoryStore.storagePath = tempMemoryFile;
    defaultMemoryStore.reset();

    defaultPermissionManager.reset();
    defaultPermissionManager.setPermission("file_assistant", "session");
    defaultAutomationEngine.reset();
  });

  afterEach(() => {
    defaultToolRegistry.resetSandboxDir();
    defaultIntegrationManager.resetSandboxDir();
    defaultMemoryStore.storagePath = originalMemoryStoragePath;
    defaultMemoryStore.reset();
    defaultPermissionManager.reset();
    defaultAutomationEngine.reset();

    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup errors
    }
    vi.restoreAllMocks();
  });

  // ==========================================
  // 1. HTTP Security Headers & Fingerprinting
  // ==========================================
  describe("1. HTTP Security Headers & Express Hardening", () => {
    it("disables X-Powered-By header to prevent Express fingerprinting", async () => {
      const res = await request(app).get("/api/health");
      expect(res.status).toBe(200);
      expect(res.headers["x-powered-by"]).toBeUndefined();
    });

    it("emits strict defense-in-depth security headers on API responses", async () => {
      const res = await request(app).get("/api/health");
      expect(res.status).toBe(200);
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("DENY");
      expect(res.headers["referrer-policy"]).toBe("no-referrer");
      expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
      expect(res.headers["cross-origin-opener-policy"]).toBe("same-origin");
      expect(res.headers["cross-origin-resource-policy"]).toBe("same-origin");
      expect(res.headers["x-permitted-cross-domain-policies"]).toBe("none");
    });
  });

  // ==========================================
  // 2. File Assistant Document Type & Dotfile Hardening
  // ==========================================
  describe("2. File Assistant File-Type Checks & Sandbox Boundaries", () => {
    it("rejects hidden dotfiles (.env, .bashrc) fail-closed with SECURITY_VIOLATION", async () => {
      fs.writeFileSync(path.join(tempSandboxDir, ".env"), "SECRET=true", "utf8");

      const res = await request(app)
        .post("/api/tools/execute")
        .send({
          toolId: "file_assistant",
          params: { documentName: ".env" },
        });

      expect(res.status).toBe(400);
      expect(res.body.status).toBe("rejected");
      expect(res.body.error).toContain("Hidden dotfiles or traversal sequences are not permitted");
    });

    it("rejects unsuitable executable or binary file types (.sh, .exe, .py) with INVALID_FILE_TYPE", async () => {
      fs.writeFileSync(path.join(tempSandboxDir, "malicious.sh"), "#!/bin/sh\necho evil", "utf8");

      const res = await request(app)
        .post("/api/tools/execute")
        .send({
          toolId: "file_assistant",
          params: { documentName: "malicious.sh" },
        });

      expect(res.status).toBe(400);
      expect(res.body.status).toBe("rejected");
      expect(res.body.error).toContain("INVALID_FILE_TYPE");
    });

    it("accepts authorized plain-text and Markdown document extensions (.txt, .md, .markdown, .json, .csv, .log)", async () => {
      const allowedDocs = [
        { name: "guide.txt", content: "Plain text documentation." },
        { name: "readme.md", content: "# Markdown heading" },
        { name: "notes.markdown", content: "Markdown notes" },
        { name: "data.json", content: '{"safe": true}' },
        { name: "table.csv", content: "a,b,c\n1,2,3" },
        { name: "audit.log", content: "2026-10-20 system active" },
      ];

      for (const doc of allowedDocs) {
        fs.writeFileSync(path.join(tempSandboxDir, doc.name), doc.content, "utf8");

        const res = await request(app)
          .post("/api/tools/execute")
          .send({
            toolId: "file_assistant",
            params: { documentName: doc.name },
          });

        expect(res.status).toBe(200);
        expect(res.body.status).toBe("executed");
        expect(res.body.result.data.content).toBe(doc.content);
        expect(res.body.result.isUntrustedData).toBe(true);
      }
    });

    it("truthfully evaluates file_assistant status as setup_required when sandbox only contains unpermitted or hidden files", async () => {
      // Create isolated sandbox with only unpermitted files
      const restrictedDir = fs.mkdtempSync(path.join(os.tmpdir(), "phase7-unpermitted-"));
      fs.writeFileSync(path.join(restrictedDir, ".env"), "SECRET=true", "utf8");
      fs.writeFileSync(path.join(restrictedDir, "script.sh"), "#!/bin/sh\nexit 0", "utf8");
      fs.writeFileSync(path.join(restrictedDir, "binary.exe"), "binary data", "utf8");
      fs.mkdirSync(path.join(restrictedDir, "subfolder.txt")); // Directory named with .txt

      defaultIntegrationManager.setSandboxDir(restrictedDir);
      defaultToolRegistry.setSandboxDir(restrictedDir);

      // Verify integration status is truthfully setup_required and NOT connected_verified
      const intg = defaultIntegrationManager.getIntegrationById("file_assistant");
      expect(intg?.status).toBe("setup_required");
      expect(intg?.configured).toBe(false);

      // Verify tool definition status is setup_required
      const toolDef = defaultToolRegistry.getDefinition("file_assistant");
      expect(toolDef?.status).toBe("setup_required");

      // Now add a valid text document
      fs.writeFileSync(path.join(restrictedDir, "valid_doc.md"), "# Heading", "utf8");

      const intgAfter = defaultIntegrationManager.getIntegrationById("file_assistant");
      expect(intgAfter?.status).toBe("connected_verified");
      expect(intgAfter?.configured).toBe(true);

      const toolDefAfter = defaultToolRegistry.getDefinition("file_assistant");
      expect(toolDefAfter?.status).toBe("enabled");

      try {
        fs.rmSync(restrictedDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    });

    it("regression test: symlink to an otherwise permitted document does not make File Assistant appear ready", async () => {
      const symlinkDir = fs.mkdtempSync(path.join(os.tmpdir(), "phase7-symlink-"));
      const outsideFile = path.join(tempDir, "real_outside.txt");
      fs.writeFileSync(outsideFile, "Real outside document content", "utf8");
      const symlinkTarget = path.join(symlinkDir, "linked_doc.txt");
      try {
        fs.symlinkSync(outsideFile, symlinkTarget);
      } catch {
        return; // Skip if OS lacks symlink privileges
      }

      defaultIntegrationManager.setSandboxDir(symlinkDir);
      defaultToolRegistry.setSandboxDir(symlinkDir);

      // 1. Verify integration status remains setup_required (not connected_verified)
      const intg = defaultIntegrationManager.getIntegrationById("file_assistant");
      expect(intg?.status).toBe("setup_required");
      expect(intg?.configured).toBe(false);

      // 2. Verify tool definition status remains setup_required (not enabled)
      const toolDef = defaultToolRegistry.getDefinition("file_assistant");
      expect(toolDef?.status).toBe("setup_required");

      // 3. Verify attempting to read via ToolExecutor fails closed
      const res = await request(app)
        .post("/api/tools/execute")
        .send({
          toolId: "file_assistant",
          params: { documentName: "linked_doc.txt" },
        });
      expect([400, 403]).toContain(res.status);
      expect(res.body.status).toBe("rejected");

      // 4. Verify attempting to read via Integration test endpoint also fails closed
      const intgRes = await request(app)
        .post("/api/integrations/file_assistant/test")
        .send({ params: { documentName: "linked_doc.txt" } });
      expect([400, 403]).toContain(intgRes.status);

      // 5. Even when sandbox has a legitimate file and becomes enabled, symlink reads are blocked
      fs.writeFileSync(path.join(symlinkDir, "legit.txt"), "Legitimate content", "utf8");
      defaultToolRegistry.updateFileAssistantStatus();
      expect(defaultToolRegistry.getDefinition("file_assistant")?.status).toBe("enabled");

      const directSymlinkAttempt = await request(app)
        .post("/api/tools/execute")
        .send({
          toolId: "file_assistant",
          params: { documentName: "linked_doc.txt" },
        });
      expect(directSymlinkAttempt.status).toBe(400);
      expect(directSymlinkAttempt.body.status).toBe("rejected");
      expect(directSymlinkAttempt.body.error).toContain("SECURITY_VIOLATION");

      try {
        fs.rmSync(symlinkDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    });
  });

  // ==========================================
  // 3. MemoryStore Transactional Atomic Persistence
  // ==========================================
  describe("3. MemoryStore Transactional Persistence & Error Propagation", () => {
    it("handles write failure during POST /api/memory: returns HTTP 500, cleans up .tmp, and does not mutate memory in store", async () => {
      // 1. Enable memory
      await request(app).post("/api/memory/status").send({ enabled: true });

      // Pre-seed an initial valid memory
      const initial = await request(app).post("/api/memory").send({ text: "Initial saved memory." });
      expect(initial.status).toBe(201);

      // Verify file on disk exists and contains initial memory
      expect(fs.existsSync(tempMemoryFile)).toBe(true);
      const diskContentBefore = fs.readFileSync(tempMemoryFile, "utf8");
      expect(diskContentBefore).toContain("Initial saved memory.");

      // 2. Mock writeFileSync to fail for candidate writes
      const realWrite = fs.writeFileSync.bind(fs);
      const writeSpy = vi.spyOn(fs, "writeFileSync").mockImplementation((p, data, opts) => {
        if (typeof p === "string" && p.includes(".tmp")) {
          throw new Error("ENOSPC: no space left on device, write");
        }
        return realWrite(p, data, opts);
      });

      // 3. Attempt adding a new memory during disk write failure
      const failRes = await request(app)
        .post("/api/memory")
        .send({ text: "Candidate memory that should fail durability." });

      expect(failRes.status).toBe(500);
      expect(failRes.body.code).toBe("PERSISTENCE_ERROR");
      expect(failRes.body.error).toBe("Internal Server Error: Failed to persist memory data.");

      // 4. Verify no dangling .tmp files remain
      const filesInDir = fs.readdirSync(tempDir);
      const tmpFiles = filesInDir.filter((f) => f.endsWith(".tmp"));
      expect(tmpFiles).toHaveLength(0);

      // 5. Verify in-memory state and disk state were NOT mutated
      expect(defaultMemoryStore.getAll()).toHaveLength(1);
      expect(defaultMemoryStore.getAll()[0].text).toBe("Initial saved memory.");

      const diskContentAfter = fs.readFileSync(tempMemoryFile, "utf8");
      expect(diskContentAfter).toBe(diskContentBefore);

      writeSpy.mockRestore();
    });

    it("handles rename failure during DELETE /api/memory/:id: returns HTTP 500 and leaves item untouched", async () => {
      await request(app).post("/api/memory/status").send({ enabled: true });
      const addRes = await request(app).post("/api/memory").send({ text: "Item to preserve on failure." });
      expect(addRes.status).toBe(201);
      const itemId = addRes.body.item.id;

      // Mock renameSync to fail
      const renameSpy = vi.spyOn(fs, "renameSync").mockImplementation(() => {
        throw new Error("EACCES: permission denied, rename");
      });

      const delRes = await request(app).delete(`/api/memory/${itemId}`);
      expect(delRes.status).toBe(500);
      expect(delRes.body.code).toBe("PERSISTENCE_ERROR");

      // Verify item still exists in store
      expect(defaultMemoryStore.getById(itemId)).toBeDefined();

      // Verify no dangling .tmp files
      const files = fs.readdirSync(tempDir).filter((f) => f.endsWith(".tmp"));
      expect(files).toHaveLength(0);

      renameSpy.mockRestore();
    });
  });

  // ==========================================
  // 4. Integration Endpoints Non-Existent ID Boundary
  // ==========================================
  describe("4. Integration Endpoints Non-Existent ID Fail-Closed", () => {
    it("returns HTTP 404 INTEGRATION_NOT_FOUND on POST /api/integrations/:id/disconnect for unknown ID", async () => {
      const res = await request(app).post("/api/integrations/non_existent_provider_xyz/disconnect");
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("INTEGRATION_NOT_FOUND");
      expect(res.body.error).toContain("non_existent_provider_xyz");
    });

    it("returns HTTP 404 INTEGRATION_NOT_FOUND on POST /api/integrations/:id/reconnect for unknown ID", async () => {
      const res = await request(app).post("/api/integrations/non_existent_provider_xyz/reconnect");
      expect(res.status).toBe(404);
      expect(res.body.code).toBe("INTEGRATION_NOT_FOUND");
      expect(res.body.error).toContain("non_existent_provider_xyz");
    });
  });

  // ==========================================
  // 5. Automations API Semantic 404 & Execution ID Validation
  // ==========================================
  describe("5. Automations API Semantic Status Codes & Input Validation", () => {
    it("returns HTTP 404 AUTOMATION_NOT_FOUND when executing unknown template", async () => {
      const res = await request(app)
        .post("/api/automations/execute")
        .send({ templateId: "unknown_pipeline_id" });

      expect(res.status).toBe(404);
      expect(res.body.code).toBe("AUTOMATION_NOT_FOUND");
    });

    it("rejects execution with malformed or oversized executionId with HTTP 400 INVALID_EXECUTION_ID", async () => {
      // 1. Oversized executionId
      const oversizedId = "a".repeat(150);
      const res1 = await request(app)
        .post("/api/automations/execute")
        .send({
          templateId: "daily_assistant_briefing",
          executionId: oversizedId,
        });

      expect(res1.status).toBe(400);
      expect(res1.body.code).toBe("INVALID_EXECUTION_ID");

      // 2. Control character in executionId
      const res2 = await request(app)
        .post("/api/automations/execute")
        .send({
          templateId: "daily_assistant_briefing",
          executionId: "exec\0evil",
        });

      expect(res2.status).toBe(400);
      expect(res2.body.code).toBe("INVALID_EXECUTION_ID");
    });

    it("rejects cancel with malformed executionId with HTTP 400 INVALID_EXECUTION_ID", async () => {
      const res = await request(app)
        .post("/api/automations/cancel")
        .send({ executionId: "   " });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_EXECUTION_ID");
    });

    it("returns HTTP 404 EXECUTION_NOT_FOUND when cancelling a non-existent execution", async () => {
      const res = await request(app)
        .post("/api/automations/cancel")
        .send({ executionId: "non_existent_exec_123" });

      expect(res.status).toBe(404);
      expect(res.body.code).toBe("EXECUTION_NOT_FOUND");
    });
  });
});
