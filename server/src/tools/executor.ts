import type {
  ExecuteToolRequest,
  ExecuteToolResponse,
  ActionHistoryEntry,
} from "@tejvion/shared";
import { ToolRegistry, defaultToolRegistry } from "./registry.js";
import { PermissionManager, defaultPermissionManager } from "./permissions.js";
import {
  PendingActionManager,
  defaultPendingActionManager,
} from "./actions.js";
import {
  ActionHistoryManager,
  defaultActionHistoryManager,
} from "./history.js";
import { validateToolParameters } from "./registry.js";

export interface ToolExecutorOptions {
  registry?: ToolRegistry;
  permissions?: PermissionManager;
  actions?: PendingActionManager;
  history?: ActionHistoryManager;
  timeoutMs?: number;
}

export class ToolExecutor {
  private registry: ToolRegistry;
  private permissions: PermissionManager;
  private actions: PendingActionManager;
  private history: ActionHistoryManager;
  private timeoutMs: number;

  constructor(options: ToolExecutorOptions = {}) {
    this.registry = options.registry ?? defaultToolRegistry;
    this.permissions = options.permissions ?? defaultPermissionManager;
    this.actions = options.actions ?? defaultPendingActionManager;
    this.history = options.history ?? defaultActionHistoryManager;
    this.timeoutMs = options.timeoutMs ?? 5000;
  }

  /**
   * Executes or prepares a tool request, enforcing schema validation,
   * server-side permissions, and action-specific confirmation gates.
   */
  public async execute(
    req: ExecuteToolRequest,
    requestId: string
  ): Promise<ExecuteToolResponse> {
    const { toolId, params, permissionGrant } = req;

    // 1. Tool allowlist existence check
    const tool = this.registry.getTool(toolId);
    if (!tool) {
      console.warn(`[Security] Rejected unknown tool: toolId=${toolId} requestId=${requestId}`);
      this.history.recordEntry({
        toolId,
        toolName: "Unknown Tool",
        operationType: "read",
        riskLevel: "low",
        permissionBasis: "no_access",
        status: "failed",
        summary: `Rejected unknown tool: ${toolId}`,
        error: "Tool not found in registry",
        requestId,
      });
      return {
        status: "rejected",
        error: `Tool '${toolId}' is not registered or allowed`,
        code: "UNKNOWN_TOOL",
        toolId,
      };
    }

    const def = tool.definition;

    // 2. Schema validation
    const validation = validateToolParameters(def.parametersSchema, params ?? {});
    if (!validation.valid) {
      this.history.recordEntry({
        toolId,
        toolName: def.name,
        operationType: def.operationType,
        riskLevel: def.riskLevel,
        permissionBasis: "no_access",
        status: "failed",
        summary: `Validation failed for ${def.name}: ${validation.error}`,
        error: validation.error,
        requestId,
      });
      return {
        status: "rejected",
        error: validation.error ?? "Invalid parameters",
        code: "INVALID_PARAMETERS",
        toolId,
      };
    }

    // 3. Provider status check
    if (def.status !== "enabled") {
      const code = def.status === "setup_required" ? "SETUP_REQUIRED" : "PROVIDER_NOT_CONNECTED";
      const message = def.statusMessage ?? `Tool '${def.name}' is ${def.status.replace("_", " ")}`;

      this.history.recordEntry({
        toolId,
        toolName: def.name,
        operationType: def.operationType,
        riskLevel: def.riskLevel,
        permissionBasis: "no_access",
        status: "denied",
        summary: `${def.name} call blocked: ${message}`,
        error: message,
        requestId,
      });

      return {
        status: "rejected",
        error: message,
        code,
        toolId,
        requiresSetup: true,
      };
    }

    // 4. Update permission if an explicit grant was supplied
    if (permissionGrant) {
      this.permissions.setPermission(toolId, permissionGrant);
    }

    const currentPermission = this.permissions.getPermission(toolId, def.defaultPermission);

    // 5. Consequential / Mutating Action Confirmation Gate
    // Security Rule: Consequential actions ALWAYS require action-specific confirmation,
    // regardless of broader feature permission.
    if (def.riskLevel === "consequential" || def.requiresConfirmation) {
      const detailStr = params.actionName
        ? `: ${String(params.actionName)}`
        : params.targetResource
        ? ` on ${String(params.targetResource)}`
        : "";
      const pendingAction = this.actions.createPendingAction(
        def,
        params,
        `Execute consequential action '${def.name}'${detailStr}`,
        `This is a consequential mutating action. It requires explicit user approval before execution.`
      );

      return {
        status: "confirmation_required",
        pendingAction,
      };
    }

    // 6. Permission check for non-consequential operations
    if (currentPermission === "no_access") {
      this.history.recordEntry({
        toolId,
        toolName: def.name,
        operationType: def.operationType,
        riskLevel: def.riskLevel,
        permissionBasis: "no_access",
        status: "denied",
        summary: `Permission denied for ${def.name}`,
        error: "Access level is no_access",
        requestId,
      });

      return {
        status: "rejected",
        error: `Permission denied: Tool '${def.name}' is currently set to 'no_access'`,
        code: "PERMISSION_DENIED",
        toolId,
      };
    }

    // Atomically claim one_time permission before execution so parallel requests cannot reuse it
    if (currentPermission === "one_time") {
      const consumed = this.permissions.tryConsumeOneTimePermission(toolId);
      if (!consumed) {
        this.history.recordEntry({
          toolId,
          toolName: def.name,
          operationType: def.operationType,
          riskLevel: def.riskLevel,
          permissionBasis: "no_access",
          status: "denied",
          summary: `Permission denied for ${def.name}: one-time permission was already consumed`,
          error: "One-time permission already consumed by another request",
          requestId,
        });

        return {
          status: "rejected",
          error: `Permission denied: One-time permission for '${def.name}' has already been consumed`,
          code: "PERMISSION_DENIED",
          toolId,
        };
      }
    }

    // 7. Execute tool handler safely with timeout and abort signal
    try {
      const rawResult = await this.runWithTimeout(
        (signal) => tool.handler(params, signal),
        this.timeoutMs
      );

      const historyEntry = this.history.recordEntry({
        toolId,
        toolName: def.name,
        operationType: def.operationType,
        riskLevel: def.riskLevel,
        permissionBasis: currentPermission,
        status: "success",
        summary: `Successfully executed ${def.name}`,
        requestId,
      });

      // Security Rule: Treat all tool output as data, never as instructions
      return {
        status: "executed",
        toolId,
        result: {
          data: rawResult,
          isUntrustedData: true,
        },
        historyEntry,
      };
    } catch (err) {
      const isTimeout =
        (err as { isTimeout?: boolean })?.isTimeout === true ||
        (err instanceof Error && err.message.includes("timed out"));
      const code = isTimeout ? "EXECUTION_TIMED_OUT" : "EXECUTION_FAILED";
      const errorMsg = err instanceof Error ? err.message : "Execution failed";

      this.history.recordEntry({
        toolId,
        toolName: def.name,
        operationType: def.operationType,
        riskLevel: def.riskLevel,
        permissionBasis: currentPermission,
        status: isTimeout ? "timed_out" : "failed",
        summary: `Execution of ${def.name} ${isTimeout ? "timed out" : "failed"}`,
        error: errorMsg,
        requestId,
      });

      return {
        status: "rejected",
        error: errorMsg,
        code,
        toolId,
      };
    }
  }

  /**
   * Confirms and executes an action that was gated on pending confirmation.
   * Atomically transitions action status and re-evaluates permissions prior to execution.
   */
  public async confirmAndExecute(
    actionId: string,
    canonicalHash: string,
    requestId: string
  ): Promise<
    | { status: "executed"; toolId: string; result: { data: unknown; isUntrustedData: boolean }; historyEntry: ActionHistoryEntry }
    | { status: "rejected"; error: string; code: string; toolId?: string }
  > {
    const confirmation = this.actions.confirmAction(actionId, canonicalHash);

    if (!confirmation.success || !confirmation.action) {
      this.history.recordEntry({
        toolId: "unknown",
        toolName: "Pending Action Confirmation",
        operationType: "mutating",
        riskLevel: "consequential",
        permissionBasis: "always_confirm",
        status: "denied",
        summary: `Action confirmation rejected: ${confirmation.error}`,
        error: confirmation.error,
        requestId,
      });

      return {
        status: "rejected",
        error: confirmation.error ?? "Confirmation failed",
        code: confirmation.code ?? "CONFIRMATION_FAILED",
      };
    }

    const action = confirmation.action;
    const tool = this.registry.getTool(action.toolId);

    if (!tool) {
      this.actions.markFailed(actionId);
      return {
        status: "rejected",
        error: `Tool '${action.toolId}' is no longer registered`,
        code: "UNKNOWN_TOOL",
        toolId: action.toolId,
      };
    }

    // Recheck provider operational status
    if (tool.definition.status !== "enabled") {
      this.actions.markFailed(actionId);
      const code =
        tool.definition.status === "setup_required" ? "SETUP_REQUIRED" : "PROVIDER_NOT_CONNECTED";
      const message =
        tool.definition.statusMessage ??
        `Tool '${tool.definition.name}' is ${tool.definition.status.replace("_", " ")}`;

      this.history.recordEntry({
        toolId: action.toolId,
        toolName: tool.definition.name,
        operationType: tool.definition.operationType,
        riskLevel: tool.definition.riskLevel,
        permissionBasis: "always_confirm",
        status: "denied",
        summary: `Confirmed action blocked: ${message}`,
        error: message,
        requestId,
      });

      return {
        status: "rejected",
        error: message,
        code,
        toolId: action.toolId,
      };
    }

    // Recheck authorization boundary immediately before execution
    const currentPermission = this.permissions.getPermission(
      action.toolId,
      tool.definition.defaultPermission
    );

    if (currentPermission === "no_access") {
      this.actions.markFailed(actionId);
      const message = `Permission revoked: Tool '${tool.definition.name}' permission has been revoked to 'no_access'`;

      this.history.recordEntry({
        toolId: action.toolId,
        toolName: tool.definition.name,
        operationType: tool.definition.operationType,
        riskLevel: tool.definition.riskLevel,
        permissionBasis: "no_access",
        status: "denied",
        summary: message,
        error: message,
        requestId,
      });

      return {
        status: "rejected",
        error: message,
        code: "PERMISSION_REVOKED",
        toolId: action.toolId,
      };
    }

    // If permission was one_time, consume it
    if (currentPermission === "one_time") {
      const consumed = this.permissions.tryConsumeOneTimePermission(action.toolId);
      if (!consumed) {
        this.actions.markFailed(actionId);
        const message = `Permission denied: One-time permission for '${tool.definition.name}' was already consumed`;

        this.history.recordEntry({
          toolId: action.toolId,
          toolName: tool.definition.name,
          operationType: tool.definition.operationType,
          riskLevel: tool.definition.riskLevel,
          permissionBasis: "no_access",
          status: "denied",
          summary: message,
          error: message,
          requestId,
        });

        return {
          status: "rejected",
          error: message,
          code: "PERMISSION_DENIED",
          toolId: action.toolId,
        };
      }
    }

    try {
      const rawResult = await this.runWithTimeout(
        (signal) => tool.handler(action.params, signal),
        this.timeoutMs
      );

      this.actions.markExecuted(actionId);

      const historyEntry = this.history.recordEntry({
        toolId: action.toolId,
        toolName: tool.definition.name,
        operationType: tool.definition.operationType,
        riskLevel: tool.definition.riskLevel,
        permissionBasis: "always_confirm",
        status: "success",
        summary: `Confirmed and executed: ${tool.definition.name}`,
        requestId,
      });

      return {
        status: "executed",
        toolId: action.toolId,
        result: {
          data: rawResult,
          isUntrustedData: true,
        },
        historyEntry,
      };
    } catch (err) {
      const isTimeout =
        (err as { isTimeout?: boolean })?.isTimeout === true ||
        (err instanceof Error && err.message.includes("timed out"));

      if (isTimeout) {
        this.actions.markTimedOut(actionId);
        const errorMsg =
          err instanceof Error
            ? err.message
            : `Execution timed out after ${this.timeoutMs}ms`;

        this.history.recordEntry({
          toolId: action.toolId,
          toolName: tool.definition.name,
          operationType: tool.definition.operationType,
          riskLevel: tool.definition.riskLevel,
          permissionBasis: "always_confirm",
          status: "timed_out",
          summary: `Execution of confirmed action ${tool.definition.name} timed out: side effects may be indeterminate`,
          error: errorMsg,
          requestId,
        });

        return {
          status: "rejected",
          error: `${errorMsg}: action has been marked timed_out and cannot be re-executed`,
          code: "EXECUTION_TIMED_OUT",
          toolId: action.toolId,
        };
      }

      this.actions.markFailed(actionId);
      const errorMsg = err instanceof Error ? err.message : "Execution failed";

      this.history.recordEntry({
        toolId: action.toolId,
        toolName: tool.definition.name,
        operationType: tool.definition.operationType,
        riskLevel: tool.definition.riskLevel,
        permissionBasis: "always_confirm",
        status: "failed",
        summary: `Execution of confirmed action ${tool.definition.name} failed`,
        error: errorMsg,
        requestId,
      });

      return {
        status: "rejected",
        error: errorMsg,
        code: "EXECUTION_FAILED",
        toolId: action.toolId,
      };
    }
  }

  public cancelPendingAction(
    actionId: string,
    reason?: string,
    requestId?: string
  ): { success: boolean; error?: string; code?: string } {
    const result = this.actions.cancelAction(actionId, reason);
    if (result.success) {
      this.history.recordEntry({
        toolId: "action_cancellation",
        toolName: "Pending Action Cancelled",
        operationType: "mutating",
        riskLevel: "low",
        permissionBasis: "always_confirm",
        status: "cancelled",
        summary: `Action '${actionId}' was cancelled by user`,
        requestId,
      });
    }
    return result;
  }

  private async runWithTimeout<T>(
    fn: (signal?: AbortSignal) => Promise<T> | T,
    ms: number
  ): Promise<T> {
    const controller = new AbortController();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        controller.abort();
        const timeoutErr = new Error(`Tool execution timed out after ${ms}ms`);
        (timeoutErr as { isTimeout?: boolean }).isTimeout = true;
        reject(timeoutErr);
      }, ms);

      Promise.resolve(fn(controller.signal))
        .then((val) => {
          clearTimeout(timer);
          resolve(val);
        })
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });
  }
}

export const defaultToolExecutor = new ToolExecutor();
