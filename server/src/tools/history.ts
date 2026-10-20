import crypto from "node:crypto";
import type {
  ActionHistoryEntry,
  PermissionLevel,
  ToolOperationType,
  ToolRiskLevel,
} from "@tejvion/shared";

export class ActionHistoryManager {
  private entries: ActionHistoryEntry[] = [];
  private maxEntries = 100;

  public recordEntry(entry: {
    toolId: string;
    toolName: string;
    operationType: ToolOperationType;
    riskLevel: ToolRiskLevel;
    permissionBasis: PermissionLevel;
    status: ActionHistoryEntry["status"];
    summary: string;
    error?: string;
    requestId?: string;
  }): ActionHistoryEntry {
    const sanitizedSummary = this.sanitizeSummary(entry.summary);
    const sanitizedError = entry.error ? this.sanitizeSummary(entry.error) : undefined;

    const fullEntry: ActionHistoryEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      toolId: entry.toolId,
      toolName: entry.toolName,
      operationType: entry.operationType,
      riskLevel: entry.riskLevel,
      permissionBasis: entry.permissionBasis,
      status: entry.status,
      summary: sanitizedSummary,
      error: sanitizedError,
      requestId: entry.requestId,
    };

    this.entries.unshift(fullEntry);
    if (this.entries.length > this.maxEntries) {
      this.entries.pop();
    }

    return fullEntry;
  }

  public getHistory(): ActionHistoryEntry[] {
    return [...this.entries];
  }

  public reset(): void {
    this.entries = [];
  }

  private sanitizeSummary(text: string): string {
    return sanitizeText(text);
  }
}

/**
 * Robust secret redactor for audit logs and error messages.
 * Prevents credential leaks across query strings, headers, multiline values,
 * JWTs, bearer tokens, basic auth, and key-value formats.
 */
export function sanitizeText(text: string): string {
  if (typeof text !== "string") return "";

  return text
    // 1. Private keys (PEM blocks)
    .replace(/-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]")
    // 2. Authorization headers (Bearer/Basic)
    .replace(/(authorization\s*:\s*)(?:bearer\s+|basic\s+)?[^\r\n,]+/gi, "$1[REDACTED]")
    .replace(/(proxy-authorization\s*:\s*)[^\r\n,]+/gi, "$1[REDACTED]")
    // 3. Bearer & Basic auth tokens
    .replace(/(bearer\s+)[A-Za-z0-9_\-.~+/=]+/gi, "$1[REDACTED]")
    .replace(/(basic\s+)[A-Za-z0-9+/=]+/gi, "$1[REDACTED]")
    // 4. Standalone JWTs (JSON Web Tokens: 3 base64url parts separated by dots)
    .replace(/ey[A-Za-z0-9_-]{8,}\.ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g, "[REDACTED_JWT]")
    // 5. Cookie headers
    .replace(/((?:set-)?cookie\s*:\s*)[^\r\n]+/gi, "$1[REDACTED]")
    // 6. Common credential key-value patterns (e.g. token=..., apiKey=..., password: "...", secret = ...)
    .replace(
      /(\b(?:api[_-]?key|token|key|secret|password|passwd|access[_-]?token|auth[_-]?token|client[_-]?secret)\s*[:=]\s*)(['"]?)(?!\[REDACTED)[^\s&,;'"\n\r]+(\2)/gi,
      "$1$2[REDACTED]$2"
    )
    // 7. URL query string parameters
    .replace(/([?&](?:token|key|api_key|apikey|password|secret|access_token)=)(?!\[REDACTED)[^&\s]+/gi, "$1[REDACTED]");
}

export const defaultActionHistoryManager = new ActionHistoryManager();
