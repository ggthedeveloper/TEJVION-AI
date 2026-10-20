/**
 * TEJVION Tool, Action, and Permission Types (Phase 3 Architecture)
 */

export type ToolRiskLevel = "low" | "medium" | "consequential";

export type ToolOperationType = "read" | "mutating";

export type ToolStatus = "enabled" | "disabled" | "setup_required" | "not_connected";

export type PermissionLevel = "no_access" | "one_time" | "session" | "always_confirm";

export interface ToolParameterSchema {
  type: "string" | "number" | "boolean" | "array" | "object";
  required?: boolean;
  description: string;
  maxLength?: number;
  minLength?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  enum?: string[];
}

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  category:
    | "system"
    | "web_search"
    | "weather"
    | "calendar"
    | "email"
    | "file_assistant"
    | "testing";
  riskLevel: ToolRiskLevel;
  operationType: ToolOperationType;
  defaultPermission: PermissionLevel;
  status: ToolStatus;
  statusMessage?: string;
  requiresConfirmation: boolean;
  parametersSchema: Record<string, ToolParameterSchema>;
}

export interface ToolPermissionState {
  toolId: string;
  level: PermissionLevel;
  updatedAt: string;
}

export interface PendingAction {
  id: string;
  toolId: string;
  toolName: string;
  operationType: ToolOperationType;
  riskLevel: ToolRiskLevel;
  params: Record<string, unknown>;
  canonicalHash: string; // SHA-256 of canonical params + toolId
  summary: string;
  consequences: string;
  createdAt: string;
  expiresAt: string;
  status: "pending" | "confirmed" | "executing" | "executed" | "failed" | "timed_out" | "cancelled" | "expired";
}

export interface ActionHistoryEntry {
  id: string;
  timestamp: string;
  toolId: string;
  toolName: string;
  operationType: ToolOperationType;
  riskLevel: ToolRiskLevel;
  permissionBasis: PermissionLevel;
  status: "success" | "denied" | "cancelled" | "expired" | "failed" | "timed_out";
  summary: string;
  error?: string;
  requestId?: string;
}

export interface ExecuteToolRequest {
  toolId: string;
  params: Record<string, unknown>;
  permissionGrant?: PermissionLevel;
}

export type ExecuteToolResponse =
  | {
      status: "executed";
      toolId: string;
      result: {
        data: unknown;
        isUntrustedData: boolean;
      };
      historyEntry: ActionHistoryEntry;
    }
  | {
      status: "confirmation_required";
      pendingAction: PendingAction;
    }
  | {
      status: "rejected";
      error: string;
      code: string;
      toolId: string;
      requiresSetup?: boolean;
    };

export interface ConfirmActionRequest {
  actionId: string;
  canonicalHash: string;
}

export interface CancelActionRequest {
  actionId: string;
  reason?: string;
}
