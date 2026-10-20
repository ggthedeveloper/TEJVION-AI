import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig, ConfigError, isLoopbackHost } from "../../server/src/config.js";
import { ToolRegistry } from "../../server/src/tools/registry.js";
import { PermissionManager } from "../../server/src/tools/permissions.js";
import { PendingActionManager } from "../../server/src/tools/actions.js";
import { ActionHistoryManager } from "../../server/src/tools/history.js";
import { ToolExecutor } from "../../server/src/tools/executor.js";
import {
  resolveSandboxedPath,
  openSandboxedFileForRead,
  SandboxPathError,
} from "../../server/src/tools/sandbox.js";
import { createRateLimiter } from "../../server/src/middleware/rateLimiter.js";
import type { RequestWithId } from "../../server/src/app.js";

describe("Phase 3 Final Adversarial Verification Suite", () => {
  // --------------------------------------------------------------------------
  // CHECK 1: File Sandbox TOCTOU & Symlink Safety
  // --------------------------------------------------------------------------
  describe("Check 1: File Sandbox TOCTOU & Symlink Safety", () => {
    let tempDir: string;
    let allowedSandbox: string;
    let outsideDir: string;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "tejvion-adversarial-sandbox-"));
      allowedSandbox = path.join(tempDir, "allowed");
      outsideDir = path.join(tempDir, "outside");
      fs.mkdirSync(allowedSandbox, { recursive: true });
      fs.mkdirSync(outsideDir, { recursive: true });
    });

    afterEach(() => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // cleanup
      }
    });

    it("strictly rejects dangling symlinks whose targets do not exist (lstat vs existsSync)", () => {
      const danglingSymlink = path.join(allowedSandbox, "dangling.txt");
      const nonexistentTarget = path.join(outsideDir, "nonexistent-secret.txt");

      try {
        fs.symlinkSync(nonexistentTarget, danglingSymlink);
      } catch {
        return; // Platform symlink skip
      }

      // fs.existsSync(danglingSymlink) would return false, but resolveSandboxedPath must catch it
      expect(() => resolveSandboxedPath(allowedSandbox, "dangling.txt")).toThrowError(
        SandboxPathError
      );
      expect(() => resolveSandboxedPath(allowedSandbox, "dangling.txt")).toThrowError(
        /Symbolic links are prohibited/
      );
    });

    it("strictly rejects symlinks in intermediate / ancestor path components", () => {
      const symlinkedParent = path.join(allowedSandbox, "symlinked_dir");
      try {
        fs.symlinkSync(outsideDir, symlinkedParent);
      } catch {
        return;
      }

      // Target file inside symlinked directory does not exist yet
      expect(() =>
        resolveSandboxedPath(allowedSandbox, "symlinked_dir/target.txt")
      ).toThrowError(SandboxPathError);
      expect(() =>
        resolveSandboxedPath(allowedSandbox, "symlinked_dir/target.txt")
      ).toThrowError(/Symbolic links are prohibited/);
    });

    it("provides race-minimized descriptor-based file opener with O_NOFOLLOW verification", () => {
      const safeFile = path.join(allowedSandbox, "safe.txt");
      fs.writeFileSync(safeFile, "hello secure world", "utf8");

      const opened = openSandboxedFileForRead(allowedSandbox, "safe.txt");
      expect(opened.fd).toBeGreaterThan(0);
      expect(opened.realPath).toBe(safeFile);

      // Verify content through descriptor
      const buffer = Buffer.alloc(18);
      fs.readSync(opened.fd, buffer, 0, 18, 0);
      expect(buffer.toString("utf8")).toBe("hello secure world");

      opened.cleanup();
    });

    it("verifies that the runtime file_assistant tool remains disabled (setup_required)", () => {
      const registry = new ToolRegistry();
      const def = registry.getDefinition("file_assistant");
      expect(def).toBeDefined();
      expect(def?.status).toBe("setup_required");

      const tool = registry.getTool("file_assistant");
      expect(() => tool?.handler({ documentName: "test.txt" })).toThrowError(
        /SETUP_REQUIRED/
      );
    });
  });

  // --------------------------------------------------------------------------
  // CHECK 2: Rate Limiter Identity, Bypass, Memory Growth & Cleanup
  // --------------------------------------------------------------------------
  describe("Check 2: Rate Limiter Identity, Bypass & Memory Growth", () => {
    it("uses socket remoteAddress and ignores spoofed X-Forwarded-For headers", async () => {
      const limiter = createRateLimiter({
        windowMs: 10000,
        maxRequests: 2,
        message: "Rate limit reached",
      });

      const config = loadServerConfig();
      const app = createApp(config, (subApp) => {
        subApp.post("/api/identity-test", limiter.middleware, (_req, res) => {
          res.status(200).json({ success: true });
        });
      });

      // Request 1 with spoofed header
      const res1 = await request(app)
        .post("/api/identity-test")
        .set("X-Forwarded-For", "203.0.113.195")
        .send({});
      expect(res1.status).toBe(200);

      // Request 2 with different spoofed header from same socket
      const res2 = await request(app)
        .post("/api/identity-test")
        .set("X-Forwarded-For", "198.51.100.42")
        .send({});
      expect(res2.status).toBe(200);

      // Request 3: Even with a different spoofed IP, same socket is recognized and blocked!
      const res3 = await request(app)
        .post("/api/identity-test")
        .set("X-Forwarded-For", "192.0.2.1")
        .send({});
      expect(res3.status).toBe(429);
      expect(res3.body.code).toBe("RATE_LIMIT_EXCEEDED");
    });

    it("enforces memory bounds (maxTrackedKeys) and prevents unbounded map growth", () => {
      const virtualTime = 100000;
      const limiter = createRateLimiter({
        windowMs: 5000,
        maxRequests: 10,
        maxTrackedKeys: 5,
        clock: () => virtualTime,
        keyGenerator: (req) => String(req.headers["x-client-key"]),
      });

      const mockRes = {
        setHeader: () => {},
        status: () => ({ json: () => {} }),
      } as unknown as import("express").Response;
      const mockNext = () => {};

      // Send requests from 10 distinct keys when maxTrackedKeys is 5
      for (let i = 1; i <= 10; i++) {
        const mockReq = {
          headers: { "x-client-key": `client-ip-${i}` },
        } as unknown as RequestWithId;
        limiter.middleware(mockReq, mockRes, mockNext);
      }

      // Memory must be bounded: tracked keys must not exceed maxTrackedKeys
      expect(limiter.getTrackedKeyCount()).toBeLessThanOrEqual(5);
    });

    it("purges stale entries when the sliding window elapses", () => {
      let virtualTime = 10000;
      const limiter = createRateLimiter({
        windowMs: 2000,
        maxRequests: 5,
        clock: () => virtualTime,
        keyGenerator: (req) => String(req.headers["x-key"]),
      });

      const mockRes = {
        setHeader: () => {},
        status: () => ({ json: () => {} }),
      } as unknown as import("express").Response;
      const mockNext = () => {};

      limiter.middleware({ headers: { "x-key": "ip-a" } } as unknown as RequestWithId, mockRes, mockNext);
      limiter.middleware({ headers: { "x-key": "ip-b" } } as unknown as RequestWithId, mockRes, mockNext);
      expect(limiter.getTrackedKeyCount()).toBe(2);

      // Advance virtual time beyond windowMs (2500ms later)
      virtualTime += 2500;
      limiter.cleanup();

      // All stale keys must have been pruned from memory
      expect(limiter.getTrackedKeyCount()).toBe(0);
    });
  });

  // --------------------------------------------------------------------------
  // CHECK 3: Pending Action Lifecycle, Concurrency, Timeouts & Retries
  // --------------------------------------------------------------------------
  describe("Check 3: Pending Action Lifecycle, Timeouts & Retries", () => {
    let registry: ToolRegistry;
    let permissions: PermissionManager;
    let actions: PendingActionManager;
    let history: ActionHistoryManager;
    let executor: ToolExecutor;

    beforeEach(() => {
      registry = new ToolRegistry();
      permissions = new PermissionManager();
      actions = new PendingActionManager();
      history = new ActionHistoryManager();
      executor = new ToolExecutor({
        registry,
        permissions,
        actions,
        history,
        timeoutMs: 50, // 50ms short timeout for deterministic test
      });
    });

    it("marks action as timed_out and prevents retry when handler exceeds timeout", async () => {
      let backgroundContinued = false;
      registry.registerTool(
        {
          id: "hanging_mutation_tool",
          name: "Hanging Mutation Tool",
          description: "Simulates slow or hanging operation",
          category: "testing",
          riskLevel: "consequential",
          operationType: "mutating",
          defaultPermission: "always_confirm",
          status: "enabled",
          requiresConfirmation: true,
          parametersSchema: {},
        },
        async (_params, signal) => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          if (!signal?.aborted) {
            backgroundContinued = true;
          }
          return { done: true };
        }
      );

      const pending = actions.createPendingAction(
        registry.getTool("hanging_mutation_tool")!.definition,
        {},
        "Hanging action",
        "Consequence"
      );

      const res = await executor.confirmAndExecute(pending.id, pending.canonicalHash, "req-hang");
      expect(res.status).toBe("rejected");
      if (res.status === "rejected") {
        expect(res.code).toBe("EXECUTION_TIMED_OUT");
      }

      // Verify action was transitioned to terminal timed_out state
      const action = actions.getPendingAction(pending.id);
      expect(action?.status).toBe("timed_out");

      // Verify signal abort was triggered so handler does not continue unabated
      await new Promise((r) => setTimeout(r, 60));
      expect(backgroundContinued).toBe(false);

      // Verify retry is strictly rejected
      const retryRes = await executor.confirmAndExecute(pending.id, pending.canonicalHash, "req-retry");
      expect(retryRes.status).toBe("rejected");
      if (retryRes.status === "rejected") {
        expect(retryRes.code).toBe("ACTION_TIMED_OUT");
      }
    });

    it("strictly prevents cancelling actions in terminal or non-pending states", () => {
      const toolDef = registry.getTool("test_consequential_mutation")!.definition;

      // 1. Executed action
      const a1 = actions.createPendingAction(toolDef, { actionName: "a1", targetResource: "r1" }, "s", "c");
      actions.markExecuted(a1.id);
      expect(actions.cancelAction(a1.id).code).toBe("ACTION_ALREADY_EXECUTED");

      // 2. Failed action
      const a2 = actions.createPendingAction(toolDef, { actionName: "a2", targetResource: "r2" }, "s", "c");
      actions.markFailed(a2.id);
      expect(actions.cancelAction(a2.id).code).toBe("ACTION_FAILED");

      // 3. Timed-out action
      const a3 = actions.createPendingAction(toolDef, { actionName: "a3", targetResource: "r3" }, "s", "c");
      actions.markTimedOut(a3.id);
      expect(actions.cancelAction(a3.id).code).toBe("ACTION_TIMED_OUT");

      // 4. Expired action
      const a4 = actions.createPendingAction(toolDef, { actionName: "a4", targetResource: "r4" }, "s", "c", -100);
      expect(actions.cancelAction(a4.id).code).toBe("ACTION_EXPIRED");

      // 5. Already cancelled action
      const a5 = actions.createPendingAction(toolDef, { actionName: "a5", targetResource: "r5" }, "s", "c");
      expect(actions.cancelAction(a5.id).success).toBe(true);
      expect(actions.cancelAction(a5.id).code).toBe("ACTION_CANCELLED");
    });
  });

  // --------------------------------------------------------------------------
  // CHECK 4: Loopback-Only Binding & Configuration
  // --------------------------------------------------------------------------
  describe("Check 4: Loopback-Only Binding & Configuration", () => {
    it("recognizes all standard IPv4 and IPv6 loopback variants", () => {
      const validLoopbacks = [
        "127.0.0.1",
        "127.0.0.2",
        "127.10.20.30",
        "127.255.255.254",
        "localhost",
        "::1",
        "[::1]",
        "::ffff:127.0.0.1",
        "::ffff:127.1.2.3",
        "[::ffff:127.0.0.1]",
      ];

      for (const host of validLoopbacks) {
        expect(isLoopbackHost(host)).toBe(true);
      }
    });

    it("strictly rejects non-loopback IPs, wildcard interfaces, and deceptive hostnames", () => {
      const invalidHosts = [
        "0.0.0.0",
        "::",
        "[::]",
        "192.168.1.1",
        "10.0.0.5",
        "172.16.0.1",
        "fe80::1",
        "example.com",
        "localhost.evil.com",
        "127.0.0.1.attacker.com",
        "128.0.0.1",
        "126.255.255.255",
        "",
        "   ",
      ];

      for (const host of invalidHosts) {
        expect(isLoopbackHost(host)).toBe(false);
      }
    });

    it("verifies live listen binds to IPv4 loopback 127.0.0.1 explicitly", async () => {
      const config = loadServerConfig({ HOST: "127.0.0.1", PORT: "0" });
      const app = createApp(config);

      const server = await new Promise<net.Server>((resolve) => {
        const s = app.listen(0, config.host, () => resolve(s));
      });

      const address = server.address();
      expect(address).not.toBeNull();
      if (address && typeof address !== "string") {
        expect(address.address).toBe("127.0.0.1");
      }

      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it("fails closed on server startup if non-loopback host is configured", () => {
      expect(() => loadServerConfig({ HOST: "0.0.0.0" })).toThrowError(ConfigError);
      expect(() => loadServerConfig({ HOST: "0.0.0.0" })).toThrowError(
        /Security violation: Non-loopback host '0.0.0.0' is prohibited/
      );
    });
  });
});
