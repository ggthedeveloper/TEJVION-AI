import crypto from "node:crypto";
import type {
  AutomationTemplate,
  AutomationPreviewResponse,
  AutomationPreviewStep,
  AutomationExecutionResponse,
  AutomationStepResult,
} from "@tejvion/shared";
import { defaultToolRegistry } from "../tools/registry.js";
import { defaultToolExecutor } from "../tools/executor.js";
import { defaultIntegrationManager } from "./manager.js";

export class AutomationEngine {
  private templates: Map<string, AutomationTemplate> = new Map();
  private executions: Map<string, AutomationExecutionResponse> = new Map();

  constructor() {
    this.registerDefaultTemplates();
  }

  private registerDefaultTemplates(): void {
    // 1. Daily Assistant Briefing (Safe, Read-Only, Fully Local)
    this.templates.set("daily_assistant_briefing", {
      id: "daily_assistant_briefing",
      name: "Daily Assistant Briefing",
      description:
        "Sequential read-only workflow that inspects system runtime health, summarizes active productivity tasks, and reviews sandboxed orientation documents.",
      riskLevel: "low",
      involvedIntegrations: ["system", "file_assistant"],
      steps: [
        {
          stepId: "step_diagnostics",
          toolId: "system_diagnostics_read",
          name: "System Diagnostics Inspection",
          description: "Inspects runtime memory, node version, and platform status.",
          params: { includeUptime: true },
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
        },
        {
          stepId: "step_productivity_summary",
          toolId: "productivity_summary_read",
          name: "Productivity Workspace Summary",
          description: "Reads pending tasks and due reminders counts from local workspace.",
          params: { includeDetails: true },
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
        },
        {
          stepId: "step_sandbox_briefing",
          toolId: "file_assistant",
          name: "Sandboxed Guide Document Review",
          description: "Reads authorized welcome document from local sandbox directory.",
          params: { documentName: "welcome_guide.txt" },
          riskLevel: "medium",
          operationType: "read",
          requiresConfirmation: false,
        },
      ],
    });

    // 2. External Research Pipeline (Demonstrates Setup-Required Halt without Fake Data)
    this.templates.set("research_search_pipeline", {
      id: "research_search_pipeline",
      name: "External Research Pipeline",
      description:
        "Inspects system status and attempts an external web search query. Halts honestly at setup-required if search credentials are absent.",
      riskLevel: "low",
      involvedIntegrations: ["system", "web_search"],
      steps: [
        {
          stepId: "step_diag",
          toolId: "system_diagnostics_read",
          name: "Pre-Flight Diagnostics",
          description: "Verifies local system readiness.",
          params: { includeUptime: true },
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
        },
        {
          stepId: "step_search",
          toolId: "web_search",
          name: "External Web Search Query",
          description: "Attempts live search query. Fails safely if credentials are not configured.",
          params: { query: "Local-first software architecture" },
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
        },
      ],
    });

    // 3. Workspace Maintenance Action (Demonstrates Consequential Confirmation Gate)
    this.templates.set("workspace_maintenance_action", {
      id: "workspace_maintenance_action",
      name: "Workspace Maintenance Action",
      description:
        "Inspects productivity state and triggers a simulated consequential maintenance mutation. Halts at confirmation gate before applying changes.",
      riskLevel: "consequential",
      involvedIntegrations: ["system", "testing"],
      steps: [
        {
          stepId: "step_inspect_summary",
          toolId: "productivity_summary_read",
          name: "Inspect Productivity State",
          description: "Reads current workspace tasks and plans.",
          params: { includeDetails: true },
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
        },
        {
          stepId: "step_consequential_sync",
          toolId: "test_consequential_mutation",
          name: "Execute Consequential Archival",
          description: "Simulated consequential maintenance requiring explicit action confirmation.",
          params: {
            actionName: "SimulatedWorkspaceArchival",
            targetResource: "productivity-workspace-data",
          },
          riskLevel: "consequential",
          operationType: "mutating",
          requiresConfirmation: true,
        },
      ],
    });
  }

  public getTemplates(): AutomationTemplate[] {
    return Array.from(this.templates.values());
  }

  public getTemplateById(id: string): AutomationTemplate | undefined {
    return this.templates.get(id);
  }

  /**
   * Generates a non-destructive dry-run preview of the automation workflow.
   * Modifies zero server or client state.
   */
  public previewTemplate(templateId: string): AutomationPreviewResponse {
    const template = this.templates.get(templateId);
    if (!template) {
      throw new Error(`AUTOMATION_NOT_FOUND: Template '${templateId}' does not exist.`);
    }

    const integrations = defaultIntegrationManager.getIntegrations();
    const integrationMap = new Map(integrations.map((i) => [i.id, i.status]));

    let consequentialCount = 0;
    let allReady = true;

    const previewSteps: AutomationPreviewStep[] = template.steps.map((step) => {
      const toolDef = defaultToolRegistry.getDefinition(step.toolId);
      const category = toolDef?.category ?? "system";
      const status =
        integrationMap.get(step.toolId) ??
        integrationMap.get(category) ??
        (toolDef?.status === "enabled" ? "connected_verified" : "not_connected");

      if (step.riskLevel === "consequential" || step.requiresConfirmation) {
        consequentialCount++;
      }

      if (status !== "connected_verified") {
        allReady = false;
      }

      const expectedEffect = step.requiresConfirmation
        ? "Will halt at confirmation gate; requires user approval via canonical SHA-256 hash."
        : step.operationType === "read"
        ? "Read-only inspection; produces untrusted data output without modifying state."
        : "Mutates state upon approval.";

      return {
        stepId: step.stepId,
        toolId: step.toolId,
        name: step.name,
        params: step.params,
        riskLevel: step.riskLevel,
        requiresConfirmation: step.requiresConfirmation,
        integrationStatus: status,
        expectedEffect,
      };
    });

    return {
      templateId: template.id,
      name: template.name,
      description: template.description,
      steps: previewSteps,
      totalSteps: previewSteps.length,
      consequentialStepsCount: consequentialCount,
      readOnly: template.riskLevel === "low",
      allIntegrationsReady: allReady,
      untrustedDataWarning:
        "All data returned by external tools and integrations is strictly tagged as untrusted and cannot execute code or alter system permissions.",
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Executes a bounded, inspectable automation workflow step-by-step.
   * Handles idempotency, duplicate protection, unconfigured integration halts, and confirmation gates.
   */
  public async executeWorkflow(
    templateId: string,
    executionId?: string,
    requestId?: string
  ): Promise<AutomationExecutionResponse> {
    const template = this.templates.get(templateId);
    if (!template) {
      throw new Error(`AUTOMATION_NOT_FOUND: Template '${templateId}' does not exist.`);
    }

    const execId = executionId ?? crypto.randomUUID();

    // Idempotency & duplicate submission guard
    const existing = this.executions.get(execId);
    if (existing) {
      if (existing.status === "completed" || existing.status === "paused_confirmation_required") {
        return existing;
      }
      throw new Error(`DUPLICATE_EXECUTION: Execution '${execId}' is already in progress or finalized.`);
    }

    const stepResults: AutomationStepResult[] = [];
    let overallStatus: AutomationExecutionResponse["status"] = "completed";
    let summaryMessage = `Automation '${template.name}' completed successfully.`;

    for (const step of template.steps) {
      const tool = defaultToolRegistry.getTool(step.toolId);
      if (!tool) {
        stepResults.push({
          stepId: step.stepId,
          toolId: step.toolId,
          name: step.name,
          status: "failed",
          error: `Tool '${step.toolId}' is not registered in the tool registry.`,
          isUntrustedData: true,
        });
        overallStatus = "failed";
        summaryMessage = `Automation halted: Tool '${step.toolId}' not found.`;
        break;
      }

      // Check if this step requires an integration from IntegrationManager
      const integrationInfo = defaultIntegrationManager.getIntegrationById(step.toolId);
      if (integrationInfo && integrationInfo.status !== "connected_verified") {
        stepResults.push({
          stepId: step.stepId,
          toolId: step.toolId,
          name: step.name,
          status: "failed",
          error: integrationInfo.statusMessage,
          isUntrustedData: true,
        });
        overallStatus = "halted_setup_required";
        summaryMessage = `Automation halted at step '${step.name}': Integration '${step.toolId}' requires setup. No fake data was generated.`;
        break;
      }

      // Check if generic tool is unconfigured
      if (tool.definition.status === "not_connected" || tool.definition.status === "setup_required") {
        // Special case: file_assistant might have files created in sandbox
        if (tool.definition.id === "file_assistant") {
          const files = defaultIntegrationManager.getIntegrationById("file_assistant");
          if (!files?.configured) {
            stepResults.push({
              stepId: step.stepId,
              toolId: step.toolId,
              name: step.name,
              status: "failed",
              error: files?.statusMessage ?? tool.definition.statusMessage ?? "Setup required: Integration is not connected.",
              isUntrustedData: true,
            });
            overallStatus = "halted_setup_required";
            summaryMessage = `Automation halted at step '${step.name}': Integration '${step.toolId}' requires setup. No fake data was generated.`;
            break;
          }
        } else {
          stepResults.push({
            stepId: step.stepId,
            toolId: step.toolId,
            name: step.name,
            status: "failed",
            error: tool.definition.statusMessage ?? "Setup required: Integration is not connected.",
            isUntrustedData: true,
          });
          overallStatus = "halted_setup_required";
          summaryMessage = `Automation halted at step '${step.name}': Integration '${step.toolId}' requires setup. No fake data was generated.`;
          break;
        }
      }

      // Execute via the authoritative Phase 3 ToolExecutor
      try {
        const result = await defaultToolExecutor.execute(
          {
            toolId: step.toolId,
            params: step.params,
          },
          requestId ?? "unknown"
        );

        if (result.status === "confirmation_required") {
          stepResults.push({
            stepId: step.stepId,
            toolId: step.toolId,
            name: step.name,
            status: "confirmation_required",
            pendingActionId: result.pendingAction.id,
            canonicalHash: result.pendingAction.canonicalHash,
            data: {
              summary: result.pendingAction.summary,
              consequences: result.pendingAction.consequences,
              params: result.pendingAction.params,
            },
            isUntrustedData: true,
          });
          overallStatus = "paused_confirmation_required";
          summaryMessage = `Automation paused at step '${step.name}': Consequential action requires explicit confirmation.`;
          break; // Stop and wait for user confirmation
        } else if (result.status === "executed") {
          stepResults.push({
            stepId: step.stepId,
            toolId: step.toolId,
            name: step.name,
            status: "executed",
            data: result.result.data,
            isUntrustedData: result.result.isUntrustedData,
          });
        } else {
          stepResults.push({
            stepId: step.stepId,
            toolId: step.toolId,
            name: step.name,
            status: "failed",
            error: result.error,
            isUntrustedData: true,
          });
          overallStatus = "failed";
          summaryMessage = `Automation failed at step '${step.name}': ${result.error}`;
          break;
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Execution failed";
        stepResults.push({
          stepId: step.stepId,
          toolId: step.toolId,
          name: step.name,
          status: "failed",
          error: errorMsg,
          isUntrustedData: true,
        });
        overallStatus = "failed";
        summaryMessage = `Automation failed at step '${step.name}': ${errorMsg}`;
        break;
      }
    }

    const response: AutomationExecutionResponse = {
      executionId: execId,
      templateId: template.id,
      status: overallStatus,
      steps: stepResults,
      summary: summaryMessage,
      isUntrustedData: true,
      executedAt: new Date().toISOString(),
    };

    // Store in-flight/finalized state
    this.executions.set(execId, response);
    return response;
  }

  /**
   * Cancels an active or paused automation execution and cancels any pending action.
   */
  public cancelExecution(executionId: string, reason = "Cancelled by user"): { success: boolean; executionId: string } {
    const exec = this.executions.get(executionId);
    if (!exec) {
      return { success: false, executionId };
    }

    // Cancel any pending actions created by this automation
    for (const step of exec.steps) {
      if (step.status === "confirmation_required" && step.pendingActionId) {
        defaultToolExecutor.cancelPendingAction(step.pendingActionId, reason, "automation-cancel");
      }
    }

    exec.status = "cancelled";
    exec.summary = `Automation execution cancelled: ${reason}`;
    this.executions.set(executionId, exec);

    return { success: true, executionId };
  }

  public reset(): void {
    this.executions.clear();
  }
}

export const defaultAutomationEngine = new AutomationEngine();
