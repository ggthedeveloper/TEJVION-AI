import crypto from "node:crypto";
import type { PendingAction, ToolDefinition } from "@tejvion/shared";
import { computeCanonicalActionHash } from "./canonical.js";

export class PendingActionManager {
  private actions: Map<string, PendingAction> = new Map();
  private clock: () => Date;

  constructor(clock: () => Date = () => new Date()) {
    this.clock = clock;
  }

  /**
   * Creates and records a pending action with a canonical parameter hash and expiry.
   */
  public createPendingAction(
    tool: ToolDefinition,
    params: Record<string, unknown>,
    summary: string,
    consequences: string,
    ttlMs = 5 * 60 * 1000 // 5 minutes default expiry
  ): PendingAction {
    const id = crypto.randomUUID();
    const canonicalHash = computeCanonicalActionHash(tool.id, params);
    const now = this.clock();
    const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

    const pendingAction: PendingAction = {
      id,
      toolId: tool.id,
      toolName: tool.name,
      operationType: tool.operationType,
      riskLevel: tool.riskLevel,
      params,
      canonicalHash,
      summary,
      consequences,
      createdAt: now.toISOString(),
      expiresAt,
      status: "pending",
    };

    this.actions.set(id, pendingAction);
    return pendingAction;
  }

  public getPendingAction(id: string): PendingAction | undefined {
    const action = this.actions.get(id);
    if (!action) return undefined;

    // Check expiry
    if (action.status === "pending" && this.clock() > new Date(action.expiresAt)) {
      action.status = "expired";
    }

    return action;
  }

  public listPendingActions(): PendingAction[] {
    const active: PendingAction[] = [];
    const now = this.clock();

    for (const action of this.actions.values()) {
      if (action.status === "pending") {
        if (now > new Date(action.expiresAt)) {
          action.status = "expired";
        } else {
          active.push(action);
        }
      }
    }

    return active;
  }

  /**
   * Confirms a pending action atomically.
   * Verifies canonical hash integrity, expiry, and ensures state transitions
   * safely to "executing" so concurrent confirmation requests cannot execute twice.
   */
  public confirmAction(
    id: string,
    providedHash: string
  ): {
    success: boolean;
    action?: PendingAction;
    error?: string;
    code?: string;
  } {
    const action = this.actions.get(id);
    if (!action) {
      return {
        success: false,
        error: "Action not found",
        code: "ACTION_NOT_FOUND",
      };
    }

    if (action.status === "cancelled") {
      return {
        success: false,
        error: "Action has already been cancelled",
        code: "ACTION_CANCELLED",
      };
    }

    if (action.status === "executing") {
      return {
        success: false,
        error: "Action is currently executing",
        code: "ACTION_ALREADY_EXECUTING",
      };
    }

    if (action.status === "executed") {
      return {
        success: false,
        error: "Action has already been executed",
        code: "ACTION_ALREADY_EXECUTED",
      };
    }

    if (action.status === "failed") {
      return {
        success: false,
        error: "Action has already failed and cannot be retried",
        code: "ACTION_FAILED",
      };
    }

    if (action.status === "timed_out") {
      return {
        success: false,
        error: "Action execution timed out and cannot be retried (side effects may be indeterminate)",
        code: "ACTION_TIMED_OUT",
      };
    }

    if (action.status === "expired" || this.clock() > new Date(action.expiresAt)) {
      action.status = "expired";
      return {
        success: false,
        error: "Action confirmation window has expired",
        code: "ACTION_EXPIRED",
      };
    }

    if (action.status !== "pending") {
      return {
        success: false,
        error: `Action is in invalid state '${action.status}'`,
        code: "ACTION_INVALID_STATE",
      };
    }

    // Revalidate canonical hash against stored parameters as well as client hash
    const recomputedHash = computeCanonicalActionHash(action.toolId, action.params);
    if (providedHash !== action.canonicalHash || recomputedHash !== action.canonicalHash) {
      return {
        success: false,
        error: "Action details mismatch: provided confirmation hash does not match canonical action details",
        code: "CANONICAL_HASH_MISMATCH",
      };
    }

    // Atomically transition status to executing before async handler starts
    action.status = "executing";
    return {
      success: true,
      action,
    };
  }

  public cancelAction(
    id: string,
    reason?: string
  ): {
    success: boolean;
    error?: string;
    code?: string;
  } {
    const action = this.actions.get(id);
    if (!action) {
      return {
        success: false,
        error: "Action not found",
        code: "ACTION_NOT_FOUND",
      };
    }

    if (action.status === "executing") {
      return {
        success: false,
        error: "Cannot cancel an action that is currently executing",
        code: "ACTION_ALREADY_EXECUTING",
      };
    }

    if (action.status === "executed") {
      return {
        success: false,
        error: "Cannot cancel an action that has already been executed",
        code: "ACTION_ALREADY_EXECUTED",
      };
    }

    if (action.status === "timed_out") {
      return {
        success: false,
        error: "Cannot cancel an action that has already timed out",
        code: "ACTION_TIMED_OUT",
      };
    }

    if (action.status === "failed") {
      return {
        success: false,
        error: "Cannot cancel an action that has already failed",
        code: "ACTION_FAILED",
      };
    }

    if (action.status === "expired" || this.clock() > new Date(action.expiresAt)) {
      action.status = "expired";
      return {
        success: false,
        error: "Cannot cancel an action that has already expired",
        code: "ACTION_EXPIRED",
      };
    }

    if (action.status === "cancelled") {
      return {
        success: false,
        error: "Action has already been cancelled",
        code: "ACTION_CANCELLED",
      };
    }

    action.status = "cancelled";
    if (reason) {
      action.summary = `${action.summary} (Cancelled: ${reason})`;
    }

    return { success: true };
  }

  public markExecuted(id: string): void {
    const action = this.actions.get(id);
    if (action) {
      action.status = "executed";
    }
  }

  public markFailed(id: string): void {
    const action = this.actions.get(id);
    if (action) {
      action.status = "failed";
    }
  }

  public markTimedOut(id: string): void {
    const action = this.actions.get(id);
    if (action) {
      action.status = "timed_out";
    }
  }

  public expireAction(id: string): boolean {
    const action = this.actions.get(id);
    if (action && (action.status === "pending" || action.status === "confirmed")) {
      action.status = "expired";
      return true;
    }
    return false;
  }

  public reset(): void {
    this.actions.clear();
  }
}

export const defaultPendingActionManager = new PendingActionManager();
