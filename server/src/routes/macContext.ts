import { Router, type Request, type Response } from "express";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const execFileAsync = promisify(execFile);
export const macContextRouter = Router();

export interface MacContextPayload {
  platform: string;
  frontmostApp: string | null;
  runningApps: string[];
  installedApps: string[];
  timestamp: string;
}

function cleanLsaAppName(raw: string): string {
  return raw
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/_/g, " ")
    .trim();
}

function listInstalledApps(): string[] {
  const dirs = ["/Applications", path.join(os.homedir(), "Applications")];
  const names = new Set<string>();
  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir)) {
        if (entry.toLowerCase().endsWith(".app")) {
          names.add(entry.slice(0, -4));
        }
      }
    } catch {
      // ignore unreadable directories
    }
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}

macContextRouter.get("/context", async (_req: Request, res: Response<MacContextPayload>) => {
  const installedApps = listInstalledApps();
  let frontmostApp: string | null = null;
  let runningApps: string[] = [];

  if (process.platform === "darwin") {
    try {
      const { stdout: visOut } = await execFileAsync(
        "/usr/bin/lsappinfo",
        ["visibleProcessList"],
        { timeout: 1500 }
      );
      const matches = Array.from(visOut.matchAll(/"([^"]+)"/g)).map((m) => cleanLsaAppName(m[1]));
      runningApps = Array.from(new Set(matches.filter(Boolean)));
    } catch {
      runningApps = [];
    }

    try {
      const { stdout: frontAsnOut } = await execFileAsync(
        "/usr/bin/lsappinfo",
        ["front"],
        { timeout: 1500 }
      );
      const asn = frontAsnOut.trim();
      if (asn) {
        const { stdout: infoOut } = await execFileAsync(
          "/usr/bin/lsappinfo",
          ["info", "-only", "name", asn],
          { timeout: 1500 }
        );
        const nameMatch = infoOut.match(/"([^"]+)"/);
        if (nameMatch?.[1]) {
          frontmostApp = cleanLsaAppName(nameMatch[1]);
        }
      }
    } catch {
      frontmostApp = runningApps[0] ?? null;
    }
  }

  res.status(200).json({
    platform: process.platform,
    frontmostApp,
    runningApps,
    installedApps,
    timestamp: new Date().toISOString(),
  });
});
