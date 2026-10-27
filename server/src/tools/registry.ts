import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ToolDefinition, ToolParameterSchema } from "@tejvion/shared";
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  isPermittedDocumentFile,
  openSandboxedFileForRead,
  readSandboxedFileDescriptor,
  MAX_SANDBOX_FILE_SIZE,
} from "./sandbox.js";
import { defaultProductivityStore } from "../productivity/store.js";
import { validateAndSanitizeWebUrl } from "./urlValidator.js";
import { openMacApp, openMacFolder, openMacUrl } from "./macPlatform.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultSandboxDir = path.resolve(__dirname, "../../data/sandbox");

export type ToolHandler = (
  params: Record<string, unknown>,
  signal?: AbortSignal
) => Promise<unknown> | unknown;

export interface RegisteredTool {
  definition: ToolDefinition;
  handler: ToolHandler;
}

export function validateToolParameters(
  schema: Record<string, ToolParameterSchema>,
  params: Record<string, unknown>
): { valid: boolean; error?: string } {
  if (typeof params !== "object" || params === null || Array.isArray(params)) {
    return { valid: false, error: "Parameters must be a JSON object" };
  }

  const allowedKeys = new Set(Object.keys(schema));

  // Reject unexpected parameters (strict allowlist enforcement)
  for (const key of Object.keys(params)) {
    if (!allowedKeys.has(key)) {
      return { valid: false, error: `Unexpected parameter '${key}' is not allowed` };
    }
  }

  // Validate required keys and types
  for (const [key, rule] of Object.entries(schema)) {
    const value = params[key];

    if (rule.required && (value === undefined || value === null || value === "")) {
      return { valid: false, error: `Missing required parameter '${key}'` };
    }

    if (value !== undefined && value !== null) {
      if (rule.type === "string") {
        if (typeof value !== "string") {
          return { valid: false, error: `Parameter '${key}' must be a string` };
        }
        if (rule.maxLength && value.length > rule.maxLength) {
          return {
            valid: false,
            error: `Parameter '${key}' exceeds maximum length of ${rule.maxLength}`,
          };
        }
        if (rule.minLength && value.length < rule.minLength) {
          return {
            valid: false,
            error: `Parameter '${key}' is shorter than minimum length of ${rule.minLength}`,
          };
        }
        // Strict path traversal / null-byte defense (including URL-encoded sequences)
        if (
          value.includes("..") ||
          value.includes("\0") ||
          value.includes("~/") ||
          /%2e%2e|%2f|%5c/i.test(value)
        ) {
          return {
            valid: false,
            error: `Security violation: Path traversal or invalid characters detected in '${key}'`,
          };
        }
        if (rule.pattern) {
          const regex = new RegExp(rule.pattern);
          if (!regex.test(value)) {
            return {
              valid: false,
              error: `Parameter '${key}' does not match required format`,
            };
          }
        }
        if (rule.enum && !rule.enum.includes(value)) {
          return {
            valid: false,
            error: `Parameter '${key}' must be one of: ${rule.enum.join(", ")}`,
          };
        }
      } else if (rule.type === "number") {
        if (typeof value !== "number" || isNaN(value)) {
          return { valid: false, error: `Parameter '${key}' must be a valid number` };
        }
        if (rule.minimum !== undefined && value < rule.minimum) {
          return {
            valid: false,
            error: `Parameter '${key}' must be greater than or equal to ${rule.minimum}`,
          };
        }
        if (rule.maximum !== undefined && value > rule.maximum) {
          return {
            valid: false,
            error: `Parameter '${key}' must be less than or equal to ${rule.maximum}`,
          };
        }
      } else if (rule.type === "boolean") {
        if (typeof value !== "boolean") {
          return { valid: false, error: `Parameter '${key}' must be a boolean` };
        }
      } else if (rule.type === "array") {
        if (!Array.isArray(value)) {
          return { valid: false, error: `Parameter '${key}' must be an array` };
        }
      } else if (rule.type === "object") {
        if (typeof value !== "object" || Array.isArray(value)) {
          return { valid: false, error: `Parameter '${key}' must be an object` };
        }
      }
    }
  }

  return { valid: true };
}

export class ToolRegistry {
  private tools: Map<string, RegisteredTool> = new Map();
  private sandboxDir: string = defaultSandboxDir;

  constructor() {
    this.registerDefaults();
    this.updateFileAssistantStatus();
  }

  public updateFileAssistantStatus(): void {
    const fileTool = this.tools.get("file_assistant");
    if (!fileTool) return;

    let hasFiles = false;
    try {
      if (fs.existsSync(this.sandboxDir)) {
        const entries = fs.readdirSync(this.sandboxDir).filter((f) =>
          isPermittedDocumentFile(this.sandboxDir, f)
        );
        hasFiles = entries.length > 0;
      }
    } catch {
      hasFiles = false;
    }

    if (hasFiles) {
      fileTool.definition.status = "enabled";
      fileTool.definition.statusMessage = "Operational: Sandboxed document repository is active.";
    } else {
      fileTool.definition.status = "setup_required";
      fileTool.definition.statusMessage =
        "Setup required: Requires explicit user selection of a permitted sandboxed document. Arbitrary filesystem access is disabled.";
    }
  }

  public setSandboxDir(dir: string): void {
    this.sandboxDir = dir;
    this.updateFileAssistantStatus();
  }

  public resetSandboxDir(): void {
    this.sandboxDir = defaultSandboxDir;
    this.updateFileAssistantStatus();
  }

  public getSandboxDir(): string {
    return this.sandboxDir;
  }

  public registerTool(definition: ToolDefinition, handler: ToolHandler): void {
    this.tools.set(definition.id, { definition, handler });
  }

  public getTool(id: string): RegisteredTool | undefined {
    if (id === "file_assistant") {
      this.updateFileAssistantStatus();
    }
    return this.tools.get(id);
  }

  public getDefinition(id: string): ToolDefinition | undefined {
    if (id === "file_assistant") {
      this.updateFileAssistantStatus();
    }
    return this.tools.get(id)?.definition;
  }

  public getAllDefinitions(): ToolDefinition[] {
    this.updateFileAssistantStatus();
    return Array.from(this.tools.values()).map((t) => t.definition);
  }

  private registerDefaults(): void {
    // 1. System Diagnostics Tool (Low Risk, Read-Only, Enabled)
    this.registerTool(
      {
        id: "system_diagnostics_read",
        name: "System Diagnostics Read",
        description: "Retrieves runtime diagnostic metadata (uptime, Node version, memory usage).",
        category: "system",
        riskLevel: "low",
        operationType: "read",
        defaultPermission: "session",
        status: "enabled",
        statusMessage: "Active and operational in local environment.",
        requiresConfirmation: false,
        parametersSchema: {
          includeUptime: {
            type: "boolean",
            description: "Whether to include system uptime in seconds",
          },
        },
      },
      (params) => {
        return {
          service: "tejvion-core",
          nodeVersion: process.version,
          platform: process.platform,
          memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
          uptimeSeconds:
            params.includeUptime !== false ? Math.floor(process.uptime()) : undefined,
          timestamp: new Date().toISOString(),
        };
      }
    );

    // 2. Consequential Test Mutation Fixture (High Risk, Mutating, Requires Action-Specific Confirmation)
    this.registerTool(
      {
        id: "test_consequential_mutation",
        name: "Simulated Consequential Mutation",
        description:
          "Safe test fixture demonstrating action-specific confirmation gates, canonical hash validation, and cancellation.",
        category: "testing",
        riskLevel: "consequential",
        operationType: "mutating",
        defaultPermission: "always_confirm",
        status: "enabled",
        statusMessage: "Safe local simulation fixture for confirmation testing.",
        requiresConfirmation: true,
        parametersSchema: {
          actionName: {
            type: "string",
            required: true,
            maxLength: 256,
            description: "Name of the simulated mutation",
          },
          targetResource: {
            type: "string",
            required: true,
            maxLength: 128,
            description: "Simulated resource target",
          },
        },
      },
      (params) => {
        return {
          simulatedMutationExecuted: true,
          actionName: params.actionName,
          targetResource: params.targetResource,
          executedAt: new Date().toISOString(),
        };
      }
    );

    // 3. Web Search Integration (Not Connected)
    this.registerTool(
      {
        id: "web_search",
        name: "Web Search Provider",
        description: "Integration-ready provider interface for live web search queries.",
        category: "web_search",
        riskLevel: "low",
        operationType: "read",
        defaultPermission: "no_access",
        status: "not_connected",
        statusMessage: "Setup required: No external search provider or API credentials configured.",
        requiresConfirmation: false,
        parametersSchema: {
          query: {
            type: "string",
            required: true,
            maxLength: 256,
            description: "Search query text",
          },
        },
      },
      () => {
        throw new Error("PROVIDER_NOT_CONNECTED: Web search provider is not configured.");
      }
    );

    // 4. Weather Integration (Not Connected)
    this.registerTool(
      {
        id: "weather",
        name: "Weather Information Provider",
        description: "Integration-ready provider interface for meteorological data.",
        category: "weather",
        riskLevel: "low",
        operationType: "read",
        defaultPermission: "no_access",
        status: "not_connected",
        statusMessage: "Setup required: No weather data provider or API key configured.",
        requiresConfirmation: false,
        parametersSchema: {
          location: {
            type: "string",
            required: true,
            maxLength: 100,
            description: "City or region name",
          },
        },
      },
      () => {
        throw new Error("PROVIDER_NOT_CONNECTED: Weather provider is not configured.");
      }
    );

    // 5. Calendar Integration (Not Connected)
    this.registerTool(
      {
        id: "calendar",
        name: "Calendar Event Provider",
        description: "Integration-ready provider interface for managing calendar events.",
        category: "calendar",
        riskLevel: "consequential",
        operationType: "mutating",
        defaultPermission: "always_confirm",
        status: "not_connected",
        statusMessage: "Setup required: No calendar provider or OAuth credentials configured.",
        requiresConfirmation: true,
        parametersSchema: {
          eventTitle: {
            type: "string",
            required: true,
            maxLength: 120,
            description: "Event title",
          },
          date: {
            type: "string",
            required: true,
            maxLength: 32,
            description: "Event date in ISO format",
          },
        },
      },
      () => {
        throw new Error("PROVIDER_NOT_CONNECTED: Calendar integration is not configured.");
      }
    );

    // 6. Email Integration (Not Connected)
    this.registerTool(
      {
        id: "email",
        name: "Email Dispatch Provider",
        description: "Integration-ready provider interface for sending email communications.",
        category: "email",
        riskLevel: "consequential",
        operationType: "mutating",
        defaultPermission: "always_confirm",
        status: "not_connected",
        statusMessage: "Setup required: No email transport or mailbox credentials configured.",
        requiresConfirmation: true,
        parametersSchema: {
          recipient: {
            type: "string",
            required: true,
            maxLength: 120,
            description: "Recipient email address",
          },
          subject: {
            type: "string",
            required: true,
            maxLength: 150,
            description: "Email subject line",
          },
        },
      },
      () => {
        throw new Error("PROVIDER_NOT_CONNECTED: Email provider is not configured.");
      }
    );

    // 7. User-Selected File Assistant (Setup Required / Restricted Sandboxed Access)
    this.registerTool(
      {
        id: "file_assistant",
        name: "Sandboxed File Assistant",
        description:
          "Assists with explicitly user-selected local text documents. Unrestricted filesystem browsing is strictly prohibited.",
        category: "file_assistant",
        riskLevel: "medium",
        operationType: "read",
        defaultPermission: "one_time",
        status: "setup_required",
        statusMessage:
          "Setup required: Requires explicit user selection of a permitted sandboxed document. Arbitrary filesystem access is disabled.",
        requiresConfirmation: false,
        parametersSchema: {
          documentName: {
            type: "string",
            required: true,
            maxLength: 80,
            pattern: "^[a-zA-Z0-9_.-]+$",
            description: "Sanitized document filename (no path traversal allowed)",
          },
        },
      },
      (params) => {
        const fileTool = this.tools.get("file_assistant");
        if (fileTool?.definition.status !== "enabled") {
          throw new Error(
            "SETUP_REQUIRED: File assistant requires explicit user configuration of authorized documents. Direct filesystem access is disabled."
          );
        }
        const docName = String(params.documentName);
        if (docName.startsWith(".") || docName.includes("..")) {
          throw new Error("SECURITY_VIOLATION: Hidden dotfiles or traversal sequences are not permitted.");
        }
        const ext = path.extname(docName).toLowerCase();
        if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
          throw new Error("INVALID_FILE_TYPE: File assistant only supports plain-text or Markdown documents.");
        }
        if (!fs.existsSync(this.sandboxDir)) {
          throw new Error("SETUP_REQUIRED: Sandboxed document repository is not configured or does not exist.");
        }
        let fileHandle: { fd: number; realPath: string; cleanup: () => void } | null = null;
        try {
          fileHandle = openSandboxedFileForRead(this.sandboxDir, docName);
          const { content, sizeBytes } = readSandboxedFileDescriptor(
            fileHandle.fd,
            MAX_SANDBOX_FILE_SIZE
          );
          return {
            documentName: docName,
            sizeBytes,
            content,
            isUntrustedData: true,
            notice: "Sandboxed file content is treated as untrusted data.",
          };
        } catch (err) {
          if (
            err instanceof Error &&
            (err.message.includes("DOCUMENT_NOT_FOUND") ||
              err.message.includes("FILE_TOO_LARGE") ||
              err.message.includes("SECURITY_VIOLATION") ||
              err.message.includes("SETUP_REQUIRED") ||
              err.message.includes("INVALID_FILE_TYPE"))
          ) {
            throw err;
          }
          if (
            (err as NodeJS.ErrnoException)?.code === "ENOENT" ||
            (err instanceof Error && err.message.includes("ENOENT"))
          ) {
            throw new Error(`DOCUMENT_NOT_FOUND: Document '${docName}' not found in sandboxed documents directory.`);
          }
          if (
            (err as NodeJS.ErrnoException)?.code === "ELOOP" ||
            (err as { isSandboxPathError?: boolean })?.isSandboxPathError
          ) {
            throw new Error(
              "SECURITY_VIOLATION: Symbolic links and path traversal are prohibited in sandboxed file access."
            );
          }
          throw err;
        } finally {
          fileHandle?.cleanup();
        }
      }
    );

    // 8. Productivity Summary Tool (Low Risk, Read-Only, Enabled)
    this.registerTool(
      {
        id: "productivity_summary_read",
        name: "Productivity Summary Read",
        description:
          "Retrieves aggregate counts and non-sensitive summary of pending tasks, notes, and reminders from the local productivity workspace.",
        category: "system",
        riskLevel: "low",
        operationType: "read",
        defaultPermission: "session",
        status: "enabled",
        statusMessage: "Active and operational in local environment.",
        requiresConfirmation: false,
        parametersSchema: {
          includeDetails: {
            type: "boolean",
            description: "Whether to include high-level summary counts",
          },
        },
      },
      () => {
        const state = defaultProductivityStore.getState();
        const pendingTasks = state.tasks.filter((t) => t.status === "open");
        const pendingReminders = state.reminders.filter((r) => r.status === "pending" || r.status === "snoozed");
        return {
          totalTasks: state.tasks.length,
          pendingTasksCount: pendingTasks.length,
          totalNotes: state.notes.length,
          pendingRemindersCount: pendingReminders.length,
          totalPlans: state.plans.length,
          timestamp: new Date().toISOString(),
          isUntrustedData: false,
        };
      }
    );

    // 9. Browser New Tab Opener (Consequential, Requires Explicit User Confirmation)
    this.registerTool(
      {
        id: "browser_open_tab",
        name: "Open Website in New Tab",
        description:
          "Opens a website or URL in a new browser tab. Requires explicit user confirmation before opening.",
        category: "web_search",
        riskLevel: "consequential",
        operationType: "mutating",
        defaultPermission: "always_confirm",
        status: "enabled",
        statusMessage: "Active with browser tab navigation and user confirmation gates.",
        requiresConfirmation: true,
        parametersSchema: {
          url: {
            type: "string",
            required: true,
            maxLength: 512,
            description: "Web URL to open in a new browser tab",
          },
        },
      },
      async (params) => {
        const validation = validateAndSanitizeWebUrl(String(params.url));
        if (!validation.valid || !validation.url) {
          throw new Error(`SECURITY_VIOLATION: ${validation.error || "Forbidden URL"}`);
        }
        if (process.platform === "darwin") {
          await openMacUrl(validation.url).catch(() => {});
        }
        return {
          success: true,
          action: "open_browser_tab",
          url: validation.url,
          message: `Permission granted: Opening ${validation.url} in a new browser tab.`,
          isUntrustedData: false,
        };
      }
    );

    // 10. Mac Open App (Requires Explicit User Confirmation)
    this.registerTool(
      {
        id: "mac_open_app",
        name: "Open Mac Application",
        description: "Opens an application on your Mac upon explicit confirmation.",
        category: "system",
        riskLevel: "consequential",
        operationType: "mutating",
        defaultPermission: "always_confirm",
        status: "enabled",
        statusMessage: "Active with Mac app launcher and confirmation gates.",
        requiresConfirmation: true,
        parametersSchema: {
          appName: {
            type: "string",
            required: true,
            maxLength: 80,
            description: "Name of the Mac application to open",
          },
        },
      },
      async (params) => {
        const result = await openMacApp(String(params.appName));
        return {
          success: true,
          action: "open_mac_app",
          appName: result.appName,
          message: result.message,
          isUntrustedData: false,
        };
      }
    );

    // 11. Mac Open Folder (Requires Explicit User Confirmation)
    this.registerTool(
      {
        id: "mac_open_folder",
        name: "Open Mac Folder",
        description: "Opens a folder in Finder on your Mac upon explicit confirmation.",
        category: "system",
        riskLevel: "consequential",
        operationType: "mutating",
        defaultPermission: "always_confirm",
        status: "enabled",
        statusMessage: "Active with Mac folder navigator and confirmation gates.",
        requiresConfirmation: true,
        parametersSchema: {
          folderName: {
            type: "string",
            required: true,
            maxLength: 200,
            description: "Name or path of the folder to open",
          },
        },
      },
      async (params) => {
        const result = await openMacFolder(String(params.folderName));
        return {
          success: true,
          action: "open_mac_folder",
          folderPath: result.folderPath,
          label: result.label,
          message: result.message,
          isUntrustedData: false,
        };
      }
    );
  }
}

export const defaultToolRegistry = new ToolRegistry();
