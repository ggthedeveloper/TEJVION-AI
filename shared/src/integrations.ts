/**
 * TEJVION Integrations & Safe Automation Types (Phase 6 Architecture)
 */

export type IntegrationStatus =
  | "connected_verified"
  | "setup_required"
  | "not_connected"
  | "unavailable";

export type IntegrationCategory =
  | "web_search"
  | "weather"
  | "calendar"
  | "email"
  | "file_assistant"
  | "system";

export interface IntegrationSupportedAction {
  id: string;
  name: string;
  description: string;
  riskLevel: "low" | "medium" | "consequential";
  operationType: "read" | "mutating";
  requiresConfirmation: boolean;
  parameters: Record<string, string>;
}

export interface IntegrationInfo {
  id: string;
  name: string;
  category: IntegrationCategory;
  status: IntegrationStatus;
  statusMessage: string;
  scopes: string[];
  configured: boolean;
  requiresSecrets: boolean;
  setupInstructions: string;
  securityNote: string;
  supportedActions: IntegrationSupportedAction[];
  lastVerifiedAt?: string;
}

export interface AutomationStep {
  stepId: string;
  toolId: string;
  name: string;
  description: string;
  params: Record<string, unknown>;
  riskLevel: "low" | "medium" | "consequential";
  operationType: "read" | "mutating";
  requiresConfirmation: boolean;
}

export interface AutomationTemplate {
  id: string;
  name: string;
  description: string;
  steps: AutomationStep[];
  riskLevel: "low" | "medium" | "consequential";
  involvedIntegrations: string[];
}

export interface AutomationPreviewStep {
  stepId: string;
  toolId: string;
  name: string;
  params: Record<string, unknown>;
  riskLevel: "low" | "medium" | "consequential";
  requiresConfirmation: boolean;
  integrationStatus: IntegrationStatus;
  expectedEffect: string;
}

export interface AutomationPreviewResponse {
  templateId: string;
  name: string;
  description: string;
  steps: AutomationPreviewStep[];
  totalSteps: number;
  consequentialStepsCount: number;
  readOnly: boolean;
  allIntegrationsReady: boolean;
  untrustedDataWarning: string;
  generatedAt: string;
}

export interface AutomationStepResult {
  stepId: string;
  toolId: string;
  name: string;
  status: "executed" | "skipped" | "confirmation_required" | "failed";
  data?: unknown;
  error?: string;
  isUntrustedData: boolean;
  pendingActionId?: string;
  canonicalHash?: string;
}

export interface AutomationExecutionResponse {
  executionId: string;
  templateId: string;
  status:
    | "completed"
    | "paused_confirmation_required"
    | "halted_setup_required"
    | "cancelled"
    | "failed";
  steps: AutomationStepResult[];
  summary: string;
  isUntrustedData: boolean;
  executedAt: string;
}
