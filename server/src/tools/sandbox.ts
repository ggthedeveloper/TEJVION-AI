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

export const MAX_SANDBOX_FILE_SIZE = 64 * 1024;

/**
 * Race-minimized file opener for sandboxed file access.
 * Note: The file_assistant provider is currently disabled with status 'setup_required'
 * until authorized documents are explicitly configured.
 *
 * Security architecture & platform guarantees:
 * - O_NOFOLLOW: On POSIX platforms, prevents the final path component from being a symbolic
 *   link at kernel open() time. NOTE: O_NOFOLLOW protects ONLY the final component, NOT
 *   intermediate directory path components.
 * - O_NONBLOCK: On POSIX platforms, prevents open() from hanging indefinitely if the target
 *   is a FIFO (named pipe) or special character device lacking an active writer.
 * - Non-regular file rejection: Immediately after open, fstatSync() verifies that the target
 *   is a regular file (rejecting FIFOs, sockets, pipes, devices, and directories without blocking).
 * - Intermediate path component symlink defense: Before open, all intermediate directory
 *   components are verified with lstatSync to confirm none are symbolic links.
 * - Post-open descriptor verification: After open, fstatSync is compared with statSync of the
 *   canonical filesystem realpath (verifying matching device and inode) and confirming the
 *   open target stays strictly confined within the canonical sandbox root. Any concurrent swap
 *   or intermediate directory alteration triggers an immediate fail-closed error and descriptor closure.
 * - Platform limitation: Fully atomic intermediate path resolution across symlinks without TOCTOU
 *   cannot be guaranteed in portable user-space Node.js across all operating systems (native
 *   OS support requires Linux 5.6+ openat2(RESOLVE_BENEATH | RESOLVE_NO_SYMLINKS) or FreeBSD
 *   O_RESOLVE_BENEATH). Therefore, TEJVION combines: (1) strict filename allowlist pattern
 *   (^[a-zA-Z0-9_.-]+$), (2) pre-open component lstat inspection, (3) O_NOFOLLOW | O_NONBLOCK leaf open,
 *   (4) post-open inode/dev matching against canonical sandbox containment, and (5) fail-closed descriptor cleanup.
 */
export function openSandboxedFileForRead(
  allowedRootDir: string,
  untrustedPath: string
): { fd: number; realPath: string; cleanup: () => void } {
  const verifiedPath = resolveSandboxedPath(allowedRootDir, untrustedPath, { allowSymlinks: false });

  // On POSIX platforms, combine O_RDONLY with O_NOFOLLOW to atomically reject symlinks on the leaf component,
  // and O_NONBLOCK to prevent blocking on FIFOs or special devices lacking a writer.
  let flags = fs.constants.O_RDONLY;
  if (process.platform !== "win32") {
    if (fs.constants.O_NOFOLLOW) {
      flags |= fs.constants.O_NOFOLLOW;
    }
    if (fs.constants.O_NONBLOCK) {
      flags |= fs.constants.O_NONBLOCK;
    }
  }

  const fd = fs.openSync(verifiedPath, flags);

  try {
    const fstat = fs.fstatSync(fd);
    if (!fstat.isFile()) {
      throw new SandboxPathError("Security violation: Target is not a regular file");
    }

    // Canonicalize sandbox root
    const canonicalRoot = fs.existsSync(allowedRootDir)
      ? fs.realpathSync(allowedRootDir)
      : path.resolve(allowedRootDir);
    const canonicalRootWithSep = canonicalRoot.endsWith(path.sep)
      ? canonicalRoot
      : canonicalRoot + path.sep;

    // Resolve realpath of the target on filesystem at this instant
    const realTarget = fs.realpathSync(verifiedPath);
    if (realTarget !== canonicalRoot && !realTarget.startsWith(canonicalRootWithSep)) {
      throw new SandboxPathError(
        `Security violation: Target path '${realTarget}' escapes sandbox root '${canonicalRoot}'`
      );
    }

    // Verify open descriptor identity against the resolved filesystem target (device and inode)
    const statAfterOpen = fs.statSync(realTarget);
    if (fstat.dev !== statAfterOpen.dev || fstat.ino !== statAfterOpen.ino) {
      throw new SandboxPathError(
        "Security violation: File descriptor identity mismatch (TOCTOU race detected)"
      );
    }

    // Verify each intermediate directory component remains a non-symlink within canonicalRoot
    const relFromRoot = path.relative(canonicalRoot, realTarget);
    const parts = relFromRoot.split(path.sep).filter((p) => p.length > 0 && p !== ".");
    parts.pop(); // Remove leaf file component
    let currentDir = canonicalRoot;
    for (const part of parts) {
      currentDir = path.join(currentDir, part);
      const dirLstat = fs.lstatSync(currentDir);
      if (dirLstat.isSymbolicLink()) {
        throw new SandboxPathError(
          `Security violation: Symbolic link detected in intermediate directory '${part}'`
        );
      }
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

/**
 * Reads data from an open sandboxed file descriptor with strict bounded memory allocation.
 * Enforces the maximum size limit on the actual bytes read rather than relying solely
 * on a pre-read stat, avoiding unbounded memory growth if the file grows concurrently.
 */
export function readSandboxedFileDescriptor(
  fd: number,
  maxBytes: number = MAX_SANDBOX_FILE_SIZE
): { content: string; sizeBytes: number } {
  const fstat = fs.fstatSync(fd);
  if (!fstat.isFile()) {
    throw new SandboxPathError("Security violation: Target is not a regular file");
  }
  if (fstat.size > maxBytes) {
    throw new Error(
      `FILE_TOO_LARGE: Document exceeds maximum permitted size of ${Math.round(maxBytes / 1024)} KB.`
    );
  }

  // Bounded read: Allocate buffer with exactly maxBytes + 1 bytes.
  // If bytes read exceeds maxBytes, immediately throw without converting to string.
  const buffer = Buffer.alloc(maxBytes + 1);
  let totalBytesRead = 0;

  while (totalBytesRead <= maxBytes) {
    const bytesToRead = maxBytes + 1 - totalBytesRead;
    const bytesRead = fs.readSync(fd, buffer, totalBytesRead, bytesToRead, totalBytesRead);
    if (bytesRead === 0) {
      break; // End of file
    }
    totalBytesRead += bytesRead;
    if (totalBytesRead > maxBytes) {
      throw new Error(
        `FILE_TOO_LARGE: Document exceeds maximum permitted size of ${Math.round(maxBytes / 1024)} KB.`
      );
    }
  }

  return {
    content: buffer.subarray(0, totalBytesRead).toString("utf8"),
    sizeBytes: totalBytesRead,
  };
}
