import { describe, it, expect } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  sanitizeMacAppName,
  sanitizeMacFolderPath,
} from "../../server/src/tools/macPlatform.js";
import { defaultToolRegistry } from "../../server/src/tools/registry.js";

describe("Mac Applications & Folders Safe Launcher (<macPlatform />)", () => {
  describe("sanitizeMacAppName", () => {
    it("normalizes common friendly app names to macOS bundle titles", () => {
      expect(sanitizeMacAppName("chrome").appName).toBe("Google Chrome");
      expect(sanitizeMacAppName("google chrome").appName).toBe("Google Chrome");
      expect(sanitizeMacAppName("vscode").appName).toBe("Visual Studio Code");
      expect(sanitizeMacAppName("terminal").appName).toBe("Terminal");
      expect(sanitizeMacAppName("notes").appName).toBe("Notes");
      expect(sanitizeMacAppName("calculator").appName).toBe("Calculator");
      expect(sanitizeMacAppName("spotify").appName).toBe("Spotify");
    });

    it("accepts arbitrary safe alphanumeric Mac app names", () => {
      const res = sanitizeMacAppName("Brave Browser");
      expect(res.valid).toBe(true);
      expect(res.appName).toBe("Brave Browser");
    });

    it("strictly blocks shell metacharacters and command injection attempts", () => {
      expect(sanitizeMacAppName("Notes; rm -rf /").valid).toBe(false);
      expect(sanitizeMacAppName("calc | whoami").valid).toBe(false);
      expect(sanitizeMacAppName("Terminal & echo test").valid).toBe(false);
      expect(sanitizeMacAppName("`ls`").valid).toBe(false);
      expect(sanitizeMacAppName("$HOME").valid).toBe(false);
      expect(sanitizeMacAppName("app\0null").valid).toBe(false);
    });

    it("rejects empty names or names exceeding 80 characters", () => {
      expect(sanitizeMacAppName("").valid).toBe(false);
      expect(sanitizeMacAppName("   ").valid).toBe(false);
      expect(sanitizeMacAppName("a".repeat(81)).valid).toBe(false);
    });
  });

  describe("sanitizeMacFolderPath", () => {
    const home = os.homedir();

    it("resolves friendly folder shortcuts within the user home directory", () => {
      expect(sanitizeMacFolderPath("downloads").folderPath).toBe(path.join(home, "Downloads"));
      expect(sanitizeMacFolderPath("desktop").folderPath).toBe(path.join(home, "Desktop"));
      expect(sanitizeMacFolderPath("documents").folderPath).toBe(path.join(home, "Documents"));
      expect(sanitizeMacFolderPath("applications").folderPath).toBe("/Applications");
    });

    it("blocks path traversal outside user home directory or /Applications", () => {
      const traversal1 = sanitizeMacFolderPath("../../../etc");
      expect(traversal1.valid).toBe(false);

      const traversal2 = sanitizeMacFolderPath("/private/etc");
      expect(traversal2.valid).toBe(false);

      const traversal3 = sanitizeMacFolderPath("/var/root");
      expect(traversal3.valid).toBe(false);
    });

    it("rejects empty folder inputs", () => {
      expect(sanitizeMacFolderPath("").valid).toBe(false);
    });

    it("rejects an allowed-looking path whose symlink resolves outside the home directory", () => {
      const tempRoot = fs.mkdtempSync(path.join(process.cwd(), ".tejvion-mac-folder-"));
      const outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tejvion-mac-outside-"));
      const linkPath = path.join(tempRoot, "linked-folder");

      try {
        fs.symlinkSync(outsideRoot, linkPath, "dir");
        const result = sanitizeMacFolderPath(linkPath);
        expect(result.valid).toBe(false);
        expect(result.error).toContain("resolves outside");
      } finally {
        fs.rmSync(tempRoot, { recursive: true, force: true });
        fs.rmSync(outsideRoot, { recursive: true, force: true });
      }
    });
  });

  describe("Registry Integration for mac_open_app and mac_open_folder", () => {
    it("mac_open_app is registered with consequential risk and requiresConfirmation", () => {
      const tool = defaultToolRegistry.getDefinition("mac_open_app");
      expect(tool).toBeDefined();
      expect(tool?.category).toBe("system");
      expect(tool?.riskLevel).toBe("consequential");
      expect(tool?.requiresConfirmation).toBe(true);
    });

    it("mac_open_folder is registered with consequential risk and requiresConfirmation", () => {
      const tool = defaultToolRegistry.getDefinition("mac_open_folder");
      expect(tool).toBeDefined();
      expect(tool?.category).toBe("system");
      expect(tool?.riskLevel).toBe("consequential");
      expect(tool?.requiresConfirmation).toBe(true);
    });
  });
});
