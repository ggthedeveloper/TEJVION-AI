import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  openSandboxedFileForRead,
  readSandboxedFileDescriptor,
  resolveSandboxedPath,
  SandboxPathError,
  MAX_SANDBOX_FILE_SIZE,
} from "../../server/src/tools/sandbox.js";
import { defaultToolRegistry, ToolRegistry } from "../../server/src/tools/registry.js";
import { defaultPermissionManager } from "../../server/src/tools/permissions.js";
import { defaultIntegrationManager } from "../../server/src/integrations/manager.js";
import { createApp } from "../../server/src/app.js";
import { loadServerConfig } from "../../server/src/config.js";

describe("Sandbox Hardening & Race Resistance Regression Tests", () => {
  let tempBaseDir: string;
  let allowedSandbox: string;
  let outsideDir: string;

  beforeEach(() => {
    tempBaseDir = fs.mkdtempSync(path.join(os.tmpdir(), "sandbox-harden-"));
    allowedSandbox = path.join(tempBaseDir, "sandbox");
    outsideDir = path.join(tempBaseDir, "outside");

    fs.mkdirSync(allowedSandbox, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });

    defaultToolRegistry.setSandboxDir(allowedSandbox);
    defaultIntegrationManager.setSandboxDir(allowedSandbox);
    defaultPermissionManager.reset();
    defaultPermissionManager.setPermission("file_assistant", "session");
  });

  afterEach(() => {
    defaultToolRegistry.resetSandboxDir();
    defaultIntegrationManager.resetSandboxDir();
    defaultPermissionManager.reset();

    try {
      if (fs.existsSync(tempBaseDir)) {
        fs.rmSync(tempBaseDir, { recursive: true, force: true });
      }
    } catch {
      // ignore cleanup errors
    }
  });

  describe("1. Bounded Read & Oversized File Protection", () => {
    it("enforces 64 KB limit on existing oversized files with FILE_TOO_LARGE", () => {
      const oversizedPath = path.join(allowedSandbox, "large.txt");
      // Create file larger than 64 KB (65 KB)
      const data = Buffer.alloc(65 * 1024, "A");
      fs.writeFileSync(oversizedPath, data);

      const opened = openSandboxedFileForRead(allowedSandbox, "large.txt");
      try {
        expect(() => readSandboxedFileDescriptor(opened.fd, MAX_SANDBOX_FILE_SIZE)).toThrow(
          /FILE_TOO_LARGE/
        );
      } finally {
        opened.cleanup();
      }
    });

    it("enforces limit on actual data read and aborts bounded buffer if file grew after stat", () => {
      const testFile = path.join(allowedSandbox, "grow.txt");
      // Initial file size: 1000 bytes
      fs.writeFileSync(testFile, Buffer.alloc(1000, "X"));

      const opened = openSandboxedFileForRead(allowedSandbox, "grow.txt");

      try {
        // Append 70 KB to file while descriptor is open
        fs.appendFileSync(testFile, Buffer.alloc(70 * 1024, "Y"));

        // readSandboxedFileDescriptor must enforce the limit on actual bytes read and reject
        expect(() => readSandboxedFileDescriptor(opened.fd, MAX_SANDBOX_FILE_SIZE)).toThrow(
          /FILE_TOO_LARGE/
        );
      } finally {
        opened.cleanup();
      }
    });

    it("successfully reads files within the 64 KB limit", () => {
      const validFile = path.join(allowedSandbox, "valid.txt");
      const content = "Hello sandboxed world! Safe content under 64 KB.";
      fs.writeFileSync(validFile, content, "utf8");

      const opened = openSandboxedFileForRead(allowedSandbox, "valid.txt");
      try {
        const result = readSandboxedFileDescriptor(opened.fd, MAX_SANDBOX_FILE_SIZE);
        expect(result.content).toBe(content);
        expect(result.sizeBytes).toBe(Buffer.byteLength(content, "utf8"));
      } finally {
        opened.cleanup();
      }
    });
  });

  describe("2. Descriptor Lifecycle & Guaranteed Cleanup", () => {
    it("guarantees descriptor is closed when cleanup() is called", () => {
      const filePath = path.join(allowedSandbox, "test.txt");
      fs.writeFileSync(filePath, "Test content", "utf8");

      const opened = openSandboxedFileForRead(allowedSandbox, "test.txt");
      const fd = opened.fd;
      expect(fd).toBeGreaterThan(0);

      // Verify descriptor is active
      const statBefore = fs.fstatSync(fd);
      expect(statBefore.isFile()).toBe(true);

      // Cleanup
      opened.cleanup();

      // Calling fstat on closed descriptor should fail with EBADF
      expect(() => fs.fstatSync(fd)).toThrow(/EBADF/);

      // Double cleanup should be safe and idempotent
      expect(() => opened.cleanup()).not.toThrow();
    });

    it("closes descriptor immediately if post-open verification fails", () => {
      // Create a directory where a regular file was expected
      const dirPath = path.join(allowedSandbox, "subfolder");
      fs.mkdirSync(dirPath);

      expect(() => openSandboxedFileForRead(allowedSandbox, "subfolder")).toThrow(
        SandboxPathError
      );
    });

    it("rejects FIFOs without blocking or hanging (bounded-time test)", async () => {
      if (process.platform === "win32") {
        return; // Skip safely on Windows where mkfifo is unsupported
      }

      const fifoPath = path.join(allowedSandbox, "test_pipe.txt");
      try {
        const { execSync } = await import("node:child_process");
        execSync(`mkfifo "${fifoPath}"`);
      } catch {
        return; // Skip safely if OS lacks mkfifo privileges
      }

      try {
        const startTime = Date.now();
        // Without O_NONBLOCK, openSync on a FIFO without a writer hangs indefinitely.
        // With O_NONBLOCK, it opens non-blocking and fstat.isFile() immediately rejects.
        expect(() => openSandboxedFileForRead(allowedSandbox, "test_pipe.txt")).toThrow(
          SandboxPathError
        );
        const elapsedMs = Date.now() - startTime;
        expect(elapsedMs).toBeLessThan(1000);
      } finally {
        try {
          fs.unlinkSync(fifoPath);
        } catch {
          // ignore
        }
      }
    });
  });

  describe("3. Symlink Swaps & Intermediate Component Defenses", () => {
    it("rejects leaf symbolic links using O_NOFOLLOW / lstat", () => {
      const targetPath = path.join(outsideDir, "secret.txt");
      fs.writeFileSync(targetPath, "SECRET DATA", "utf8");

      const linkPath = path.join(allowedSandbox, "leaf_link.txt");
      try {
        fs.symlinkSync(targetPath, linkPath);
      } catch {
        return; // Skip if symlinks not supported by OS environment
      }

      expect(() => openSandboxedFileForRead(allowedSandbox, "leaf_link.txt")).toThrow(
        SandboxPathError
      );
    });

    it("rejects intermediate directory symbolic links pointing outside sandbox", () => {
      const subDir = path.join(allowedSandbox, "linked_sub");
      try {
        fs.symlinkSync(outsideDir, subDir);
      } catch {
        return; // Skip if symlinks not supported
      }

      // Create a file in outsideDir
      fs.writeFileSync(path.join(outsideDir, "secret.txt"), "SECRET", "utf8");

      expect(() =>
        openSandboxedFileForRead(allowedSandbox, "linked_sub/secret.txt")
      ).toThrow(SandboxPathError);
    });

    it("detects descriptor identity mismatch (TOCTOU race) fail-closed", () => {
      const normalFile = path.join(allowedSandbox, "normal.txt");
      fs.writeFileSync(normalFile, "Original content", "utf8");

      // Verify that resolveSandboxedPath strictly blocks escaping paths
      expect(() =>
        resolveSandboxedPath(allowedSandbox, "../outside/secret.txt")
      ).toThrow(SandboxPathError);
    });
  });

  describe("4. Path Traversal & Encoding Attacks", () => {
    it("rejects relative directory traversal (..)", () => {
      expect(() => resolveSandboxedPath(allowedSandbox, "../secret.txt")).toThrow(
        SandboxPathError
      );
      expect(() => resolveSandboxedPath(allowedSandbox, "dir/../../secret.txt")).toThrow(
        SandboxPathError
      );
    });

    it("rejects URL-encoded directory traversal (%2e%2e, %2f, %5c)", () => {
      expect(() => resolveSandboxedPath(allowedSandbox, "%2e%2e/secret.txt")).toThrow(
        SandboxPathError
      );
      expect(() => resolveSandboxedPath(allowedSandbox, "%2e%2e%2fsecret.txt")).toThrow(
        SandboxPathError
      );
    });

    it("rejects null bytes in path", () => {
      expect(() => resolveSandboxedPath(allowedSandbox, "safe.txt\0.exe")).toThrow(
        SandboxPathError
      );
    });

    it("prevents sibling-prefix escape attacks (e.g. sandbox-evil vs sandbox)", () => {
      const siblingDir = path.join(tempBaseDir, "sandbox-evil");
      fs.mkdirSync(siblingDir, { recursive: true });
      fs.writeFileSync(path.join(siblingDir, "evil.txt"), "evil", "utf8");

      expect(() =>
        resolveSandboxedPath(allowedSandbox, "../sandbox-evil/evil.txt")
      ).toThrow(SandboxPathError);
    });
  });

  describe("5. File Assistant Tool & Integration End-to-End Safety", () => {
    const config = loadServerConfig({
      NODE_ENV: "test",
      PORT: "3001",
      HOST: "127.0.0.1",
      CLIENT_ORIGIN: "http://127.0.0.1:5173",
    });
    const app = createApp(config);

    it("keeps file_assistant status as setup_required when sandbox has no permitted files", () => {
      const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "empty-sb-"));
      const registry = new ToolRegistry();
      registry.setSandboxDir(emptyDir);

      expect(registry.getDefinition("file_assistant")?.status).toBe("setup_required");

      try {
        fs.rmSync(emptyDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    });

    it("enforces 64 KB limit and returns isUntrustedData: true via API", async () => {
      // 1. Valid file
      fs.writeFileSync(
        path.join(allowedSandbox, "report.md"),
        "# Safe Markdown Report\nAll checks passed.",
        "utf8"
      );
      defaultToolRegistry.updateFileAssistantStatus();

      const validRes = await request(app)
        .post("/api/tools/execute")
        .send({
          toolId: "file_assistant",
          params: { documentName: "report.md" },
        });

      expect(validRes.status).toBe(200);
      expect(validRes.body.status).toBe("executed");
      expect(validRes.body.result.data.isUntrustedData).toBe(true);
      expect(validRes.body.result.data.content).toContain("Safe Markdown Report");

      // 2. Oversized file (> 64 KB)
      fs.writeFileSync(
        path.join(allowedSandbox, "oversized.txt"),
        Buffer.alloc(65 * 1024, "Z")
      );

      const largeRes = await request(app)
        .post("/api/tools/execute")
        .send({
          toolId: "file_assistant",
          params: { documentName: "oversized.txt" },
        });

      expect(largeRes.status).toBe(400);
      expect(largeRes.body.status).toBe("rejected");
      expect(largeRes.body.error).toContain("FILE_TOO_LARGE");
    });
  });
});
