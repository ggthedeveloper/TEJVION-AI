import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { validateAndSanitizeWebUrl } from "./urlValidator.js";

const execFileAsync = promisify(execFile);

// Common Mac App Name Normalization Map
const KNOWN_MAC_APPS: Record<string, string> = {
  chrome: "Google Chrome",
  "google chrome": "Google Chrome",
  safari: "Safari",
  terminal: "Terminal",
  vscode: "Visual Studio Code",
  "vs code": "Visual Studio Code",
  code: "Visual Studio Code",
  notes: "Notes",
  calculator: "Calculator",
  spotify: "Spotify",
  finder: "Finder",
  slack: "Slack",
  settings: "System Settings",
  "system settings": "System Settings",
  preferences: "System Settings",
  calendar: "Calendar",
  reminders: "Reminders",
  mail: "Mail",
  music: "Music",
  maps: "Maps",
  photos: "Photos",
  messages: "Messages",
  facetime: "FaceTime",
  preview: "Preview",
  keynote: "Keynote",
  pages: "Pages",
  numbers: "Numbers",
  xcode: "Xcode",
  "activity monitor": "Activity Monitor",
  "disk utility": "Disk Utility",
  textedit: "TextEdit",
  utm: "UTM",
  chatgpt: "ChatGPT",
  whatsapp: "WhatsApp",
  canva: "Canva",
  antigravity: "Antigravity",
  goodnotes: "Goodnotes",
  docker: "Docker",
  cursor: "Cursor",
  discord: "Discord",
  obsidian: "Obsidian",
  raycast: "Raycast",
  iterm: "iTerm",
  postman: "Postman",
  figma: "Figma",
};

/**
 * Validates and normalizes Mac Application names.
 * Strictly prevents shell injection characters.
 */
export function sanitizeMacAppName(raw: string): { valid: boolean; appName?: string; error?: string } {
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return { valid: false, error: "Application name cannot be empty." };
  }

  const trimmed = raw.trim();
  if (trimmed.length > 80) {
    return { valid: false, error: "Application name exceeds maximum length." };
  }

  // Strict character check: Only letters, numbers, spaces, dots, dashes, and underscores
  if (!/^[a-zA-Z0-9\s._-]+$/.test(trimmed)) {
    return { valid: false, error: "Application name contains invalid or forbidden characters." };
  }

  const lower = trimmed.toLowerCase();
  let canonicalName = KNOWN_MAC_APPS[lower];

  // Fallback: match installed .app bundle in /Applications or ~/Applications case-insensitively
  if (!canonicalName) {
    const appDirs = ["/Applications", path.join(os.homedir(), "Applications")];
    for (const dir of appDirs) {
      try {
        if (!fs.existsSync(dir)) continue;
        const entries = fs.readdirSync(dir);
        const match = entries.find(
          (e) => e.toLowerCase().endsWith(".app") && e.slice(0, -4).toLowerCase() === lower
        );
        if (match) {
          canonicalName = match.slice(0, -4);
          break;
        }
      } catch {
        // ignore unreadable directories
      }
    }
  }

  return { valid: true, appName: canonicalName || trimmed };
}

/**
 * Validates and resolves safe Mac folders.
 * Confines targets to the user's home directory or /Applications.
 */
export function sanitizeMacFolderPath(raw: string): { valid: boolean; folderPath?: string; label?: string; error?: string } {
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return { valid: false, error: "Folder name cannot be empty." };
  }

  const lower = raw.trim().toLowerCase();
  const home = os.homedir();

  let targetPath = "";
  let label = "";

  if (lower === "downloads" || lower === "download" || lower === "my downloads") {
    targetPath = path.join(home, "Downloads");
    label = "Downloads";
  } else if (lower === "desktop" || lower === "my desktop") {
    targetPath = path.join(home, "Desktop");
    label = "Desktop";
  } else if (lower === "documents" || lower === "document" || lower === "my documents") {
    targetPath = path.join(home, "Documents");
    label = "Documents";
  } else if (lower === "applications" || lower === "apps" || lower === "my applications") {
    targetPath = "/Applications";
    label = "Applications";
  } else if (lower === "music" || lower === "my music") {
    targetPath = path.join(home, "Music");
    label = "Music";
  } else if (lower === "pictures" || lower === "photos" || lower === "my pictures") {
    targetPath = path.join(home, "Pictures");
    label = "Pictures";
  } else if (lower === "movies" || lower === "videos" || lower === "my movies") {
    targetPath = path.join(home, "Movies");
    label = "Movies";
  } else if (lower === "home" || lower === "my folder" || lower === "~") {
    targetPath = home;
    label = "Home";
  } else {
    // If custom relative or absolute path within home directory
    let candidate = raw.trim();
    if (candidate.startsWith("~/")) {
      candidate = path.join(home, candidate.slice(2));
    } else if (!path.isAbsolute(candidate)) {
      candidate = path.join(home, candidate);
    }

    const resolved = path.resolve(candidate);
    // Security restriction: Must stay within user's home directory or /Applications
    const isInsideHome = resolved.startsWith(home + path.sep) || resolved === home;
    const isInsideApps = resolved.startsWith("/Applications" + path.sep) || resolved === "/Applications";

    if (!isInsideHome && !isInsideApps) {
      return {
        valid: false,
        error: "Security restriction: Opening system directories outside your home or Applications folder is prohibited.",
      };
    }

    targetPath = resolved;
    label = path.basename(resolved);
  }

  // Resolve the final target before allowing Finder to open it. This prevents
  // a symlink inside an allowed directory from redirecting to a sensitive path.
  let realTargetPath: string;
  try {
    realTargetPath = fs.realpathSync(targetPath);
  } catch {
    return { valid: false, error: `Folder '${label}' was not found.` };
  }

  const isInsideAllowedRoot = (candidate: string, root: string): boolean => {
    const relative = path.relative(root, candidate);
    return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  };
  const realHome = fs.realpathSync.native(home);
  const realApplications = fs.existsSync("/Applications") ? fs.realpathSync.native("/Applications") : "/Applications";
  if (!isInsideAllowedRoot(realTargetPath, realHome) && !isInsideAllowedRoot(realTargetPath, realApplications)) {
    return {
      valid: false,
      error: "Security restriction: The folder resolves outside your home or Applications folder.",
    };
  }

  // Verify directory exists and return the canonical path that was checked.
  if (!fs.existsSync(realTargetPath)) {
    return { valid: false, error: `Folder '${label}' was not found at ${targetPath}.` };
  }

  const stat = fs.statSync(realTargetPath);
  if (!stat.isDirectory()) {
    return { valid: false, error: `'${label}' is not a directory.` };
  }

  return { valid: true, folderPath: realTargetPath, label };
}

/**
 * Safely launches a Mac application using /usr/bin/open -a
 */
export async function openMacApp(appName: string): Promise<{ success: boolean; appName: string; message: string }> {
  const check = sanitizeMacAppName(appName);
  if (!check.valid || !check.appName) {
    throw new Error(`SECURITY_VIOLATION: ${check.error || "Invalid application"}`);
  }

  const targetApp = check.appName;

  try {
    await execFileAsync("/usr/bin/open", ["-a", targetApp]);
    return {
      success: true,
      appName: targetApp,
      message: `Opened ${targetApp} on your Mac.`,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to launch application '${targetApp}': ${errorMsg}`);
  }
}

/**
 * Safely opens a Mac folder in Finder using /usr/bin/open
 */
export async function openMacFolder(folderName: string): Promise<{ success: boolean; folderPath: string; label: string; message: string }> {
  const check = sanitizeMacFolderPath(folderName);
  if (!check.valid || !check.folderPath) {
    throw new Error(`SECURITY_VIOLATION: ${check.error || "Invalid folder"}`);
  }

  const targetPath = check.folderPath;
  const label = check.label || path.basename(targetPath);

  try {
    await execFileAsync("/usr/bin/open", [targetPath]);
    return {
      success: true,
      folderPath: targetPath,
      label,
      message: `Opened your ${label} folder on your Mac.`,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to open folder '${label}': ${errorMsg}`);
  }
}

/**
 * Safely opens a validated URL on macOS using /usr/bin/open
 */
export async function openMacUrl(url: string): Promise<{ success: boolean; url: string; message: string }> {
  const check = validateAndSanitizeWebUrl(url);
  if (!check.valid || !check.url) {
    throw new Error(`SECURITY_VIOLATION: ${check.error || "Invalid URL"}`);
  }

  try {
    await execFileAsync("/usr/bin/open", [check.url]);
    return {
      success: true,
      url: check.url,
      message: `Opened ${check.url} in your browser.`,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to open URL in browser: ${errorMsg}`);
  }
}
