import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IntegrationInfo, IntegrationStatus } from "@tejvion/shared";
import { defaultActionHistoryManager } from "../tools/history.js";
import { defaultToolRegistry } from "../tools/registry.js";
import { isPermittedDocumentFile } from "../tools/sandbox.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultSandboxDir = path.resolve(__dirname, "../../data/sandbox");

export class IntegrationManager {
  private disconnectedOverrides: Set<string> = new Set();
  private sandboxDir: string = defaultSandboxDir;

  constructor() {
    this.ensureSandboxDir();
  }

  public setSandboxDir(dir: string): void {
    this.sandboxDir = dir;
    defaultToolRegistry.setSandboxDir(dir);
  }

  public resetSandboxDir(): void {
    this.sandboxDir = defaultSandboxDir;
    defaultToolRegistry.resetSandboxDir();
    this.disconnectedOverrides.clear();
  }

  public getSandboxDir(): string {
    return this.sandboxDir;
  }

  private ensureSandboxDir(): void {
    try {
      if (!fs.existsSync(this.sandboxDir)) {
        fs.mkdirSync(this.sandboxDir, { recursive: true });
      }
    } catch {
      // Ignore directory creation failures in read-only environments
    }
  }

  /**
   * Evaluates the truthful, evidence-based status of all target integrations.
   * Never claims an integration is connected unless actual credentials or local sandbox files are present.
   */
  public getIntegrations(): IntegrationInfo[] {
    const integrations: IntegrationInfo[] = [];

    // 1. Web Search Integration
    // Real provider adapter is not implemented in this phase. Environment variables alone do NOT establish a verified connection.
    const searchHasEnv = Boolean(
      process.env.WEB_SEARCH_API_KEY && process.env.WEB_SEARCH_API_KEY.trim().length > 0
    );
    const searchDisconnected = this.disconnectedOverrides.has("web_search");
    const searchStatus: IntegrationStatus = searchDisconnected
      ? "not_connected"
      : searchHasEnv
      ? "setup_required"
      : "not_connected";

    integrations.push({
      id: "web_search",
      name: "Web Search Provider",
      category: "web_search",
      status: searchStatus,
      statusMessage: searchDisconnected
        ? "Disconnected: Web search was locally disabled by user."
        : searchHasEnv
        ? "Setup required: External search provider adapter is not implemented. Environment credentials alone do not establish a verified connection."
        : "Setup required: No external search provider credentials configured.",
      scopes: ["search:query"],
      configured: false,
      requiresSecrets: true,
      setupInstructions:
        "Configure search provider credentials in the server-only environment (.env). Never paste API keys into client browser forms.",
      securityNote:
        "Search results are strictly tagged as untrusted external data (isUntrustedData: true) and cannot modify system permissions or execute tools.",
      supportedActions: [
        {
          id: "query",
          name: "Search Query",
          description: "Performs a read-only web search query with safe text extraction.",
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
          parameters: { query: "Search query text (max 256 characters)" },
        },
      ],
    });

    // 2. Weather Integration
    // Real provider adapter is not implemented in this phase. Environment variables alone do NOT establish a verified connection.
    const weatherHasEnv = Boolean(
      process.env.WEATHER_API_KEY && process.env.WEATHER_API_KEY.trim().length > 0
    );
    const weatherDisconnected = this.disconnectedOverrides.has("weather");
    const weatherStatus: IntegrationStatus = weatherDisconnected
      ? "not_connected"
      : weatherHasEnv
      ? "setup_required"
      : "not_connected";

    integrations.push({
      id: "weather",
      name: "Weather Information Provider",
      category: "weather",
      status: weatherStatus,
      statusMessage: weatherDisconnected
        ? "Disconnected: Weather information provider was locally disabled by user."
        : weatherHasEnv
        ? "Setup required: Weather provider adapter is not implemented. Environment credentials alone do not establish a verified connection."
        : "Setup required: No weather provider credentials (WEATHER_API_KEY) configured.",
      scopes: ["weather:read"],
      configured: false,
      requiresSecrets: true,
      setupInstructions:
        "Set WEATHER_API_KEY in the server-only environment (.env). Never expose API keys in browser bundles.",
      securityNote:
        "Meteorological forecast data is read-only and marked untrusted.",
      supportedActions: [
        {
          id: "forecast",
          name: "Weather Forecast",
          description: "Queries current temperature and 3-day forecast.",
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
          parameters: { location: "City or region name (max 100 characters)" },
        },
      ],
    });

    // 3. Calendar Integration
    // Real provider adapter is not implemented in this phase. Environment variables alone do NOT establish a verified connection.
    const calendarHasEnv = Boolean(
      process.env.CALENDAR_CREDENTIALS && process.env.CALENDAR_CREDENTIALS.trim().length > 0
    );
    const calendarDisconnected = this.disconnectedOverrides.has("calendar");
    const calendarStatus: IntegrationStatus = calendarDisconnected
      ? "not_connected"
      : calendarHasEnv
      ? "setup_required"
      : "not_connected";

    integrations.push({
      id: "calendar",
      name: "Calendar Event Provider",
      category: "calendar",
      status: calendarStatus,
      statusMessage: calendarDisconnected
        ? "Disconnected: Calendar event provider was locally disabled by user."
        : calendarHasEnv
        ? "Setup required: Calendar provider adapter is not implemented. Environment credentials alone do not establish a verified connection."
        : "Setup required: No calendar provider or OAuth credentials configured.",
      scopes: ["calendar:read"],
      configured: false,
      requiresSecrets: true,
      setupInstructions:
        "Requires server-side OAuth2 credentials for read-only calendar access. Consequential event creation requires separate user confirmation.",
      securityNote:
        "Event data is read-only by default. Any event creation strictly requires explicit user confirmation.",
      supportedActions: [
        {
          id: "list_events",
          name: "List Events",
          description: "Reads upcoming scheduled events within a date range.",
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
          parameters: { date: "Target date string (YYYY-MM-DD)" },
        },
      ],
    });

    // 4. Email Integration
    // Real provider adapter is not implemented in this phase. Environment variables alone do NOT establish a verified connection.
    const emailHasEnv = Boolean(
      process.env.EMAIL_TRANSPORT && process.env.EMAIL_TRANSPORT.trim().length > 0
    );
    const emailDisconnected = this.disconnectedOverrides.has("email");
    const emailStatus: IntegrationStatus = emailDisconnected
      ? "not_connected"
      : emailHasEnv
      ? "setup_required"
      : "not_connected";

    integrations.push({
      id: "email",
      name: "Email Dispatch Provider",
      category: "email",
      status: emailStatus,
      statusMessage: emailDisconnected
        ? "Disconnected: Email dispatch provider was locally disabled by user."
        : emailHasEnv
        ? "Setup required: Email transport adapter is not implemented. Environment credentials alone do not establish a verified connection."
        : "Setup required: No email transport credentials (EMAIL_TRANSPORT) configured.",
      scopes: ["email:metadata:read"],
      configured: false,
      requiresSecrets: true,
      setupInstructions:
        "Requires server-side SMTP/API transport credentials. Consequential sending is blocked unless confirmed.",
      securityNote:
        "Message headers and bodies are never logged. Sending email strictly requires explicit confirmation with recipient/subject preview.",
      supportedActions: [
        {
          id: "search_metadata",
          name: "Search Headers",
          description: "Searches email headers and subject lines.",
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
          parameters: { query: "Search query text (max 120 characters)" },
        },
      ],
    });

    // 5. Sandboxed File Assistant
    let fileAssistantStatus: IntegrationStatus = "setup_required";
    let fileAssistantMessage = "Setup required: Sandboxed document directory is missing or empty.";
    let fileAssistantConfigured = false;

    if (!this.disconnectedOverrides.has("file_assistant")) {
      try {
        if (fs.existsSync(this.sandboxDir)) {
          const files = fs.readdirSync(this.sandboxDir).filter((f) =>
            isPermittedDocumentFile(this.sandboxDir, f)
          );
          if (files.length > 0) {
            fileAssistantStatus = "connected_verified";
            fileAssistantMessage = `Connected and verified: ${files.length} authorized document(s) available in sandbox.`;
            fileAssistantConfigured = true;
          } else {
            fileAssistantStatus = "setup_required";
            fileAssistantMessage = "Setup required: Sandboxed document directory contains no permitted documents (.txt, .md, etc.).";
            fileAssistantConfigured = false;
          }
        } else {
          fileAssistantStatus = "setup_required";
          fileAssistantMessage = "Setup required: Sandboxed document directory does not exist.";
          fileAssistantConfigured = false;
        }
      } catch {
        fileAssistantStatus = "unavailable";
        fileAssistantMessage = "Unavailable: Cannot access sandbox directory.";
        fileAssistantConfigured = false;
      }
    } else {
      fileAssistantStatus = "not_connected";
      fileAssistantMessage = "Disconnected: File assistant was locally disabled by user.";
    }

    integrations.push({
      id: "file_assistant",
      name: "Sandboxed File Assistant",
      category: "file_assistant",
      status: fileAssistantStatus,
      statusMessage: fileAssistantMessage,
      scopes: ["files:sandbox:read"],
      configured: fileAssistantConfigured,
      requiresSecrets: false,
      setupInstructions:
        "Place permitted plain-text or Markdown documents in server/data/sandbox/. Filesystem access outside this directory is strictly blocked.",
      securityNote:
        "Confined to sandbox root. Path traversal (../) and symlinks are rejected fail-closed. Document content is treated as untrusted data.",
      supportedActions: [
        {
          id: "read_document",
          name: "Read Document",
          description: "Reads a document within the authorized sandbox directory.",
          riskLevel: "medium",
          operationType: "read",
          requiresConfirmation: false,
          parameters: { documentName: "Filename without path separators (e.g. welcome_guide.txt)" },
        },
      ],
      lastVerifiedAt: fileAssistantConfigured ? new Date().toISOString() : undefined,
    });

    return integrations;
  }

  public getIntegrationById(id: string): IntegrationInfo | undefined {
    return this.getIntegrations().find((i) => i.id === id);
  }

  /**
   * Safely disconnects/disables an integration locally.
   * Does NOT claim third-party provider token revocation unless an authenticated adapter is implemented.
   */
  public disconnectIntegration(id: string, requestId?: string): { success: boolean; status: string } {
    this.disconnectedOverrides.add(id);

    defaultActionHistoryManager.recordEntry({
      toolId: id,
      toolName: `Integration Disconnect: ${id}`,
      operationType: "mutating",
      riskLevel: "medium",
      permissionBasis: "session",
      status: "cancelled",
      summary: `Locally disconnected integration '${id}'. Local configuration deactivated.`,
      requestId,
    });

    return {
      success: true,
      status: "not_connected",
    };
  }

  public reconnectIntegration(id: string): void {
    this.disconnectedOverrides.delete(id);
  }
}

export const defaultIntegrationManager = new IntegrationManager();
