import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadServerConfig } from "../../server/src/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "../../");

/**
 * SCOPE AND LIMITATIONS OF SECRET-BOUNDARY CHECKS:
 * 1. Scope: These tests verify structural separation between server and client code,
 *    assert that Vite client-exposure prefixes (VITE_*) are not used for server secrets,
 *    and ensure that client bundles do not contain server test sentinels or sensitive modules.
 * 2. Limitations:
 *    - Static scans cannot guarantee absence of runtime leaks if a future server endpoint
 *      dynamically returns secret values over the network.
 *    - Pattern-matching checks do not replace active runtime secret vaults or entropy analysis.
 *    - Verification of .gitignore only guarantees tracking prevention for configured patterns;
 *      it does not prevent manual git additions using `git add -f`.
 */
describe("Secret Boundary & Client Isolation Safeguards", () => {
  const clientSrcDir = path.join(projectRoot, "client/src");
  const serverSrcDir = path.join(projectRoot, "server/src");

  // Synthetic test sentinels (NEVER real credentials)
  const SENTINEL_SERVER_SECRET = "SENTINEL_SERVER_ONLY_SECRET_VALUE_XYZ987_DO_NOT_BUNDLE";

  function getFilesRecursively(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...getFilesRecursively(fullPath));
      } else {
        files.push(fullPath);
      }
    }
    return files;
  }

  it("ensures client source code never imports server modules or dotenv", () => {
    const clientFiles = getFilesRecursively(clientSrcDir);
    expect(clientFiles.length).toBeGreaterThan(0);

    for (const filePath of clientFiles) {
      const content = fs.readFileSync(filePath, "utf-8");

      // Guard: Client must not import server code
      expect(content).not.toMatch(/from\s+["'].*\/server\//);
      expect(content).not.toMatch(/import\s+.*["']dotenv["']/);
      // Guard: Client must not access process.env directly
      expect(content).not.toMatch(/process\.env/);
    }
  });

  it("regression test: server-only configuration must never use VITE_* prefix", () => {
    // Vite intentionally exposes any environment variable prefixed with VITE_* to the browser bundle.
    // Server configuration must therefore strictly use non-VITE_* variable names for all backend settings and future secrets.
    const serverConfigFile = path.join(serverSrcDir, "config.ts");
    expect(fs.existsSync(serverConfigFile)).toBe(true);

    const content = fs.readFileSync(serverConfigFile, "utf-8");

    // Assert that server config does not read VITE_-prefixed variables
    expect(content).not.toMatch(/env\.VITE_/);
    expect(content).not.toMatch(/process\.env\.VITE_/);

    // Verify currently configured keys do not begin with VITE_
    const config = loadServerConfig({});
    for (const key of Object.keys(config)) {
      expect(key.startsWith("VITE_")).toBe(false);
    }
  });

  it("ensures .env.example contains only non-sensitive placeholders and no real secret values", () => {
    const envExamplePath = path.join(projectRoot, ".env.example");
    expect(fs.existsSync(envExamplePath)).toBe(true);

    const content = fs.readFileSync(envExamplePath, "utf-8");

    // Ensure no real API key patterns exist
    expect(content).not.toMatch(/sk-[a-zA-Z0-9]{20,}/);
    expect(content).not.toMatch(/AI_API_KEY=\s*[a-zA-Z0-9]{10,}/);
    expect(content).not.toMatch(/SECRET_KEY=\s*[a-zA-Z0-9]{10,}/);

    // Ensure .env.example does not define VITE_-prefixed secrets
    expect(content).not.toMatch(/^VITE_.*(SECRET|KEY|TOKEN|PASSWORD)/m);
  });

  it("ensures .gitignore strictly ignores secret files, env files, and build outputs", () => {
    const gitignorePath = path.join(projectRoot, ".gitignore");
    expect(fs.existsSync(gitignorePath)).toBe(true);

    const content = fs.readFileSync(gitignorePath, "utf-8");
    const requiredPatterns = [
      "node_modules/",
      "dist/",
      ".env",
      ".env.local",
      "*.pem",
      "*.key",
    ];

    for (const pattern of requiredPatterns) {
      expect(content).toContain(pattern);
    }
  });

  it("verifies git does not track any secret, private key, or credential files", () => {
    // Audit git index using git ls-files
    try {
      const trackedFiles = execSync("git ls-files", { cwd: projectRoot, encoding: "utf-8" })
        .split("\n")
        .filter(Boolean);

      for (const file of trackedFiles) {
        const basename = path.basename(file);
        // Ensure no local .env (except .env.example) is tracked
        if (basename.startsWith(".env") && basename !== ".env.example") {
          throw new Error(`Forbidden environment file tracked in git: ${file}`);
        }
        // Ensure no certificate or key files are tracked
        if (basename.endsWith(".pem") || basename.endsWith(".key") || basename.endsWith(".pfx")) {
          throw new Error(`Forbidden certificate or key file tracked in git: ${file}`);
        }
      }
    } catch (err) {
      // If git is not present or clean, pass only if error is not a thrown Forbidden error
      if (err instanceof Error && err.message.startsWith("Forbidden")) {
        throw err;
      }
    }
  });

  it("verifies client production build does not leak server sentinel secrets or backend config", () => {
    const clientDistDir = path.join(projectRoot, "client/dist");
    if (!fs.existsSync(clientDistDir)) {
      // If build has not yet run, skip gracefully
      return;
    }

    const distFiles = getFilesRecursively(clientDistDir);
    expect(distFiles.length).toBeGreaterThan(0);

    for (const file of distFiles) {
      if (file.endsWith(".js") || file.endsWith(".html") || file.endsWith(".css")) {
        const content = fs.readFileSync(file, "utf-8");

        // Sentinel checks
        expect(content).not.toContain(SENTINEL_SERVER_SECRET);
        expect(content).not.toContain("super-secret-value");
        expect(content).not.toMatch(/AI_API_KEY/);

        // Ensure server-only config module contents are never bundled into client
        expect(content).not.toContain("loadServerConfig");
        expect(content).not.toContain("dotenv.config");
      }
    }
  });
});
