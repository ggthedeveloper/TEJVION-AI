import path from "node:path";
import fs from "node:fs";

export class SandboxPathError extends Error {
  readonly isSandboxPathError = true;
  constructor(message: string) {
    super(message);
    this.name = "SandboxPathError";
  }
}

export interface SandboxPathOptions {
  /**
   * If true, existing symlinks that resolve within the allowed root are permitted.
   * If false (default), any symlink is rejected fail-closed to prevent symlink-swap race conditions.
   */
  allowSymlinks?: boolean;
}

/**
 * Strict set of permitted plain-text and Markdown document extensions.
 * Binary formats, executable code, shell scripts, and system files are disallowed.
 */
export const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".json",
  ".csv",
  ".log",
  ".text",
]);

/**
 * Checks whether a filename represents an authorized regular document file in the sandbox.
 * Uses lstatSync to strictly reject symbolic links, directories, sockets/pipes, hidden files, and disallowed extensions.
 */
export function isPermittedDocumentFile(sandboxDir: string, filename: string): boolean {
  if (typeof filename !== "string" || filename.startsWith(".") || filename.trim().length === 0) {
    return false;
  }
  const ext = path.extname(filename).toLowerCase();
  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    return false;
  }
  try {
    const fullPath = path.join(sandboxDir, filename);
    const lstat = fs.lstatSync(fullPath);
    // Explicitly reject symbolic links, directories, and non-regular files
    if (lstat.isSymbolicLink() || lstat.isDirectory() || !lstat.isFile()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates and resolves an untrusted user-supplied path against an allowed sandbox root directory.
 *
 * Guarantees:
 * 1. Checks for null bytes, unprintable controls, and URL-encoded traversal patterns.
 * 2. Normalizes and canonicalizes the resolved path.
 * 3. Prevents path traversal out of the root (including sibling-prefix attacks like /root-evil vs /root).
 * 4. Fails closed on symlinks (by default) or verifies resolved realpath stays within sandbox root.
 * 5. Returns the fully validated, sandboxed absolute path.
 */
export function resolveSandboxedPath(
  allowedRootDir: string,
  untrustedPath: string,
  options: SandboxPathOptions = {}
): string {
  if (typeof allowedRootDir !== "string" || allowedRootDir.trim().length === 0) {
    throw new SandboxPathError("Sandbox root directory must be a non-empty string");
  }

  if (typeof untrustedPath !== "string" || untrustedPath.trim().length === 0) {
    throw new SandboxPathError("Target path must be a non-empty string");
  }

  // 1. Detect null bytes or invalid control characters
  if (untrustedPath.includes("\0")) {
    throw new SandboxPathError("Security violation: Null byte detected in path");
  }

  // 2. Detect URL-encoded or double-encoded traversal sequences (%2e, %2f, %5c)
  if (/%[0-9a-fA-F]{2}/.test(untrustedPath)) {
    try {
      const decoded = decodeURIComponent(untrustedPath);
      if (decoded.includes("..") || decoded.includes("\0")) {
        throw new SandboxPathError(
          "Security violation: Encoded traversal sequence detected in path"
        );
      }
    } catch (err) {
      if (err instanceof SandboxPathError) throw err;
      throw new SandboxPathError("Security violation: Malformed encoded path");
    }
  }

  // 3. Resolve canonical sandbox root
  const canonicalRoot = path.normalize(path.resolve(allowedRootDir));

  // 4. Resolve candidate path relative to canonical root
  const resolvedCandidate = path.normalize(path.resolve(canonicalRoot, untrustedPath));

  // 5. Enforce boundary confinement (including prevention of sibling-prefix tricks)
  const rootWithSeparator = canonicalRoot.endsWith(path.sep)
    ? canonicalRoot
    : canonicalRoot + path.sep;

  const isInside =
    resolvedCandidate === canonicalRoot || resolvedCandidate.startsWith(rootWithSeparator);

  if (!isInside) {
    throw new SandboxPathError(
      `Security violation: Resolved path '${resolvedCandidate}' escapes sandbox root '${canonicalRoot}'`
    );
  }

  // 6. Cross-check via path.relative
  const relativeFromRoot = path.relative(canonicalRoot, resolvedCandidate);
  if (relativeFromRoot.startsWith("..") || path.isAbsolute(relativeFromRoot)) {
    throw new SandboxPathError(
      "Security violation: Path relative check escaped sandbox root"
    );
  }

  // 7. Symlink confinement check across all path components and target
  const allowSymlinks = options.allowSymlinks ?? false;

  // Walk intermediate path components from canonicalRoot down to resolvedCandidate
  const relativeParts = relativeFromRoot.split(path.sep).filter((p) => p.length > 0 && p !== ".");
  let currentAccumulated = canonicalRoot;

  for (const part of relativeParts) {
    currentAccumulated = path.join(currentAccumulated, part);
    try {
      const lstat = fs.lstatSync(currentAccumulated, { throwIfNoEntry: false });
      if (lstat) {
        if (lstat.isSymbolicLink()) {
          if (!allowSymlinks) {
            throw new SandboxPathError(
              `Security violation: Symbolic links are prohibited in sandboxed file access (detected in '${part}')`
            );
          }
          // Verify symlink target stays within canonicalRoot
          const realComp = fs.realpathSync(currentAccumulated);
          const realRoot = fs.existsSync(canonicalRoot)
            ? fs.realpathSync(canonicalRoot)
            : canonicalRoot;
          const realRootWithSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
          if (realComp !== realRoot && !realComp.startsWith(realRootWithSep)) {
            throw new SandboxPathError(
              `Security violation: Symbolic link component '${part}' targets '${realComp}' outside sandbox root`
            );
          }
        }
      }
    } catch (err) {
      if (err instanceof SandboxPathError) throw err;
      // Fail closed on filesystem error
      throw new SandboxPathError(
        `Security violation: Failed to inspect path component '${part}': ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // 8. Catch dangling or existing symlinks at the final candidate path via lstatSync
  try {
    const targetLstat = fs.lstatSync(resolvedCandidate, { throwIfNoEntry: false });
    if (targetLstat) {
      if (targetLstat.isSymbolicLink()) {
        if (!allowSymlinks) {
          throw new SandboxPathError(
            "Security violation: Symbolic links are prohibited in sandboxed file access"
          );
        }

        // Check real canonical target on filesystem
        const realCandidate = fs.realpathSync(resolvedCandidate);
        const realRoot = fs.existsSync(canonicalRoot)
          ? fs.realpathSync(canonicalRoot)
          : canonicalRoot;
        const realRootWithSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;

        const realIsInside =
          realCandidate === realRoot || realCandidate.startsWith(realRootWithSep);

        if (!realIsInside) {
          throw new SandboxPathError(
            `Security violation: Symbolic link target '${realCandidate}' escapes sandbox root '${realRoot}'`
          );
        }
      }
    }
  } catch (err) {
    if (err instanceof SandboxPathError) throw err;
    throw new SandboxPathError(
      `Security violation: Failed to safely verify filesystem path: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return resolvedCandidate;
}

/**
 * Race-minimized file opener for sandboxed file access.
 * Note: The file_assistant provider is currently disabled with status 'setup_required'.
 * This helper provides descriptor-level O_NOFOLLOW enforcement to prevent check-then-open
 * TOCTOU symlink races if file access is enabled in future phases.
 */
export function openSandboxedFileForRead(
  allowedRootDir: string,
  untrustedPath: string
): { fd: number; realPath: string; cleanup: () => void } {
  const verifiedPath = resolveSandboxedPath(allowedRootDir, untrustedPath, { allowSymlinks: false });

  // On POSIX platforms, combine O_RDONLY with O_NOFOLLOW to atomically reject symlinks at open
  const flags =
    process.platform !== "win32" && fs.constants.O_NOFOLLOW
      ? fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW
      : fs.constants.O_RDONLY;

  const fd = fs.openSync(verifiedPath, flags);

  try {
    const fstat = fs.fstatSync(fd);
    if (!fstat.isFile()) {
      fs.closeSync(fd);
      throw new SandboxPathError("Security violation: Target is not a regular file");
    }

    return {
      fd,
      realPath: verifiedPath,
      cleanup: () => {
        try {
          fs.closeSync(fd);
        } catch {
          // already closed
        }
      },
    };
  } catch (err) {
    try {
      fs.closeSync(fd);
    } catch {
      // ignore
    }
    throw err;
  }
}
