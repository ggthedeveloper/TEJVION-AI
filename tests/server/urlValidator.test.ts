import { describe, it, expect } from "vitest";
import { validateAndSanitizeWebUrl } from "../../server/src/tools/urlValidator.js";
import { validateAndSanitizeWebUrl as clientValidate } from "../../client/src/utils/urlValidator.js";
import { defaultToolRegistry } from "../../server/src/tools/registry.js";

describe("URL Security & Anti-SSRF Validator", () => {
  describe("Public Valid Destinations", () => {
    it("accepts and preserves valid public HTTPS URLs", () => {
      const res = validateAndSanitizeWebUrl("https://www.google.com/search?q=space");
      expect(res.valid).toBe(true);
      expect(res.url).toBe("https://www.google.com/search?q=space");
    });

    it("automatically prepends https:// to clean domain names", () => {
      const res = validateAndSanitizeWebUrl("en.wikipedia.org");
      expect(res.valid).toBe(true);
      expect(res.url).toBe("https://en.wikipedia.org/");
    });

    it("accepts public HTTP URLs with standard domains", () => {
      const res = validateAndSanitizeWebUrl("http://example.org/test");
      expect(res.valid).toBe(true);
      expect(res.url).toBe("http://example.org/test");
    });
  });

  describe("Anti-XSS & Protocol Whitelisting", () => {
    it("rejects javascript: protocol exploits", () => {
      const res = validateAndSanitizeWebUrl("javascript:alert(document.cookie)");
      expect(res.valid).toBe(false);
      expect(res.error).toContain("forbidden");
    });

    it("rejects data: URI schemes", () => {
      const res = validateAndSanitizeWebUrl("data:text/html,<script>alert(1)</script>");
      expect(res.valid).toBe(false);
      expect(res.error).toContain("forbidden");
    });

    it("rejects file: protocol (filesystem read attempts)", () => {
      const res = validateAndSanitizeWebUrl("file:///etc/passwd");
      expect(res.valid).toBe(false);
      expect(res.error).toContain("forbidden");
    });

    it("rejects blob: protocol", () => {
      const res = validateAndSanitizeWebUrl("blob:https://example.com/uuid");
      expect(res.valid).toBe(false);
      expect(res.error).toContain("forbidden");
    });

    it("rejects ftp: and ws: schemes", () => {
      expect(validateAndSanitizeWebUrl("ftp://ftp.example.com").valid).toBe(false);
      expect(validateAndSanitizeWebUrl("ws://chat.example.com").valid).toBe(false);
    });
  });

  describe("Anti-SSRF & Loopback / Metadata Blocking", () => {
    it("blocks localhost and .localhost variants", () => {
      expect(validateAndSanitizeWebUrl("http://localhost:3000").valid).toBe(false);
      expect(validateAndSanitizeWebUrl("http://test.localhost").valid).toBe(false);
    });

    it("blocks IPv4 loopback 127.0.0.1 and 127.* ranges", () => {
      expect(validateAndSanitizeWebUrl("http://127.0.0.1:8080").valid).toBe(false);
      expect(validateAndSanitizeWebUrl("http://127.0.1.1").valid).toBe(false);
    });

    it("blocks IPv6 loopback ::1", () => {
      expect(validateAndSanitizeWebUrl("http://[::1]:3000").valid).toBe(false);
    });

    it("blocks 0.0.0.0 binding host", () => {
      expect(validateAndSanitizeWebUrl("http://0.0.0.0:8000").valid).toBe(false);
    });

    it("strictly blocks Cloud Metadata address 169.254.169.254", () => {
      const res = validateAndSanitizeWebUrl("http://169.254.169.254/latest/meta-data/");
      expect(res.valid).toBe(false);
      expect(res.error).toContain("prohibited");
    });
  });

  describe("Private LAN Subnet Protection (RFC 1918)", () => {
    it("blocks 192.168.* LAN addresses", () => {
      const res = validateAndSanitizeWebUrl("http://192.168.1.1/admin");
      expect(res.valid).toBe(false);
      expect(res.error).toContain("private LAN");
    });

    it("blocks 10.* LAN addresses", () => {
      const res = validateAndSanitizeWebUrl("http://10.0.0.1:8080");
      expect(res.valid).toBe(false);
      expect(res.error).toContain("private LAN");
    });

    it("blocks 172.16.* - 172.31.* LAN addresses", () => {
      expect(validateAndSanitizeWebUrl("http://172.16.0.1").valid).toBe(false);
      expect(validateAndSanitizeWebUrl("http://172.31.255.254").valid).toBe(false);
    });
  });

  describe("Malformed & Dotless Input Safeguards", () => {
    it("rejects empty, blank, or non-string inputs", () => {
      expect(validateAndSanitizeWebUrl("").valid).toBe(false);
      expect(validateAndSanitizeWebUrl("   ").valid).toBe(false);
      // @ts-expect-error test invalid type
      expect(validateAndSanitizeWebUrl(null).valid).toBe(false);
    });

    it("rejects internal single-word dotless hosts", () => {
      expect(validateAndSanitizeWebUrl("http://internal-router").valid).toBe(false);
      expect(validateAndSanitizeWebUrl("http://corpnet").valid).toBe(false);
    });

    it("rejects strings over 512 characters", () => {
      const hugeUrl = `https://example.com/${"a".repeat(600)}`;
      expect(validateAndSanitizeWebUrl(hugeUrl).valid).toBe(false);
    });
  });

  describe("Client URL Validator Parity", () => {
    it("matches server security decisions for malicious vectors", () => {
      expect(clientValidate("javascript:alert(1)").valid).toBe(false);
      expect(clientValidate("http://169.254.169.254/").valid).toBe(false);
      expect(clientValidate("http://192.168.0.1/").valid).toBe(false);
      expect(clientValidate("https://github.com").valid).toBe(true);
    });
  });

  describe("Integration with browser_open_tab Tool Handler", () => {
    it("throws a SECURITY_VIOLATION if an attacker bypassed executor checks", async () => {
      const tool = defaultToolRegistry.getTool("browser_open_tab");
      expect(tool).toBeDefined();

      await expect(
        Promise.resolve(
          tool!.handler({
            url: "javascript:eval(atob('ZG9jdW1lbnQ='))",
          })
        )
      ).rejects.toThrow(/SECURITY_VIOLATION/);

      await expect(
        Promise.resolve(
          tool!.handler({
            url: "http://169.254.169.254",
          })
        )
      ).rejects.toThrow(/SECURITY_VIOLATION/);
    });
  });
});
