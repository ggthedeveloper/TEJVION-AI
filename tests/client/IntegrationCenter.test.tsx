import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { IntegrationCenter } from "../../client/src/components/IntegrationCenter.js";
import * as api from "../../client/src/api.js";
import type {
  IntegrationInfo,
  AutomationTemplate,
  AutomationPreviewResponse,
  AutomationExecutionResponse,
} from "@tejvion/shared";

describe("Integrations & Safe Automation Center (<IntegrationCenter />)", () => {
  const mockIntegrations: IntegrationInfo[] = [
    {
      id: "web_search",
      name: "Web Search Provider",
      category: "web_search",
      status: "not_connected",
      statusMessage: "Setup required: No external search provider credentials configured.",
      scopes: ["search:query"],
      configured: false,
      requiresSecrets: true,
      setupInstructions: "Configure search provider credentials in server .env.",
      securityNote: "Search results are tagged isUntrustedData: true.",
      supportedActions: [
        {
          id: "query",
          name: "Search Query",
          description: "Performs read-only query.",
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
          parameters: { query: "query string" },
        },
      ],
    },
    {
      id: "file_assistant",
      name: "Sandboxed File Assistant",
      category: "file_assistant",
      status: "connected_verified",
      statusMessage: "Connected and verified: 1 authorized document(s) available in sandbox.",
      scopes: ["files:sandbox:read"],
      configured: true,
      requiresSecrets: false,
      setupInstructions: "Place documents in server/data/sandbox/.",
      securityNote: "Confined to sandbox root with symlink rejection.",
      supportedActions: [
        {
          id: "read_document",
          name: "Read Document",
          description: "Reads sandboxed document.",
          riskLevel: "medium",
          operationType: "read",
          requiresConfirmation: false,
          parameters: { documentName: "welcome_guide.txt" },
        },
      ],
    },
  ];

  const mockAutomations: AutomationTemplate[] = [
    {
      id: "daily_assistant_briefing",
      name: "Daily Assistant Briefing",
      description: "Sequential read-only workflow that inspects system runtime health.",
      riskLevel: "low",
      involvedIntegrations: ["system", "file_assistant"],
      steps: [
        {
          stepId: "step_diag",
          toolId: "system_diagnostics_read",
          name: "Pre-Flight Diagnostics",
          description: "Verifies system readiness.",
          params: { includeUptime: true },
          riskLevel: "low",
          operationType: "read",
          requiresConfirmation: false,
        },
      ],
    },
    {
      id: "workspace_maintenance_action",
      name: "Workspace Maintenance Action",
      description: "Inspects productivity state and triggers simulated consequential mutation.",
      riskLevel: "consequential",
      involvedIntegrations: ["system", "testing"],
      steps: [
        {
          stepId: "step_mutation",
          toolId: "test_consequential_mutation",
          name: "Execute Consequential Archival",
          description: "Simulated consequential maintenance.",
          params: { actionName: "SimulatedWorkspaceArchival" },
          riskLevel: "consequential",
          operationType: "mutating",
          requiresConfirmation: true,
        },
      ],
    },
  ];

  const mockPreviewResponse: AutomationPreviewResponse = {
    templateId: "daily_assistant_briefing",
    name: "Daily Assistant Briefing",
    description: "Sequential read-only workflow.",
    steps: [
      {
        stepId: "step_diag",
        toolId: "system_diagnostics_read",
        name: "Pre-Flight Diagnostics",
        params: { includeUptime: true },
        riskLevel: "low",
        requiresConfirmation: false,
        integrationStatus: "connected_verified",
        expectedEffect: "Read-only inspection.",
      },
    ],
    totalSteps: 1,
    consequentialStepsCount: 0,
    readOnly: true,
    allIntegrationsReady: true,
    untrustedDataWarning: "All data returned by external tools is untrusted.",
    generatedAt: "2026-10-19T12:00:00.000Z",
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "fetchIntegrations").mockResolvedValue([...mockIntegrations]);
    vi.spyOn(api, "fetchAutomations").mockResolvedValue([...mockAutomations]);
  });

  async function renderCenter() {
    let result: ReturnType<typeof render>;
    await act(async () => {
      result = render(<IntegrationCenter />);
    });
    return result!;
  }

  it("renders integration connections with truthful status badges and setup guides", async () => {
    await renderCenter();

    expect(screen.getByRole("heading", { name: /Integrations & Safe Automation Center/i, level: 3 })).toBeInTheDocument();
    expect(screen.getByText("Web Search Provider")).toBeInTheDocument();
    expect(screen.getByText("Sandboxed File Assistant")).toBeInTheDocument();

    // Verify status badges
    expect(screen.getByTestId("status-web_search")).toHaveTextContent("not connected");
    expect(screen.getByTestId("status-file_assistant")).toHaveTextContent("connected verified");

    // Verify truthful connection policy notice
    expect(screen.getByText(/Truthful Connection Policy:/i)).toBeInTheDocument();
  });

  it("queries a connected integration and displays untrusted data notice", async () => {
    vi.spyOn(api, "testIntegration").mockResolvedValue({
      success: true,
      data: { content: "Sample sandbox guide content" },
    });

    await renderCenter();

    const queryBtn = screen.getByTestId("test-btn-file_assistant");
    await act(async () => {
      fireEvent.click(queryBtn);
    });

    expect(api.testIntegration).toHaveBeenCalledWith("file_assistant");
    expect(screen.getByText(/Returned content is marked untrusted/i)).toBeInTheDocument();
  });

  it("handles querying unconfigured integration and displays server notice", async () => {
    vi.spyOn(api, "testIntegration").mockResolvedValue({
      success: false,
      error: "Setup required: No external search provider credentials configured.",
    });

    await renderCenter();

    const queryBtn = screen.getByTestId("test-btn-web_search");
    await act(async () => {
      fireEvent.click(queryBtn);
    });

    expect(api.testIntegration).toHaveBeenCalledWith("web_search");
    expect(screen.getByText(/Notice: Setup required/i)).toBeInTheDocument();
  });

  it("switches to Safe Automation Workflows tab and inspects dry-run preview", async () => {
    vi.spyOn(api, "previewAutomation").mockResolvedValue(mockPreviewResponse);

    await renderCenter();

    // Switch tab
    const autoTab = screen.getByRole("tab", { name: /Safe Automation Workflows/i });
    await act(async () => {
      fireEvent.click(autoTab);
    });

    expect(screen.getByText("Daily Assistant Briefing")).toBeInTheDocument();

    // Click inspect/preview button
    const previewBtn = screen.getByTestId("preview-btn-daily_assistant_briefing");
    await act(async () => {
      fireEvent.click(previewBtn);
    });

    expect(api.previewAutomation).toHaveBeenCalledWith("daily_assistant_briefing");
    expect(screen.getByTestId("preview-drawer")).toBeInTheDocument();
    expect(screen.getByText("Dry Run Preview")).toBeInTheDocument();
    expect(screen.getByText(/All data returned by external tools is untrusted/i)).toBeInTheDocument();
  });

  it("renders consequential confirmation gate with canonical hash upon execution", async () => {
    const pausedExecution: AutomationExecutionResponse = {
      executionId: "exec-uuid-9999",
      templateId: "workspace_maintenance_action",
      status: "paused_confirmation_required",
      summary: "Automation paused at step 'Execute Consequential Archival': Consequential action requires explicit confirmation.",
      steps: [
        {
          stepId: "step_mutation",
          toolId: "test_consequential_mutation",
          name: "Execute Consequential Archival",
          status: "confirmation_required",
          pendingActionId: "action-uuid-1234",
          canonicalHash: "canonical-hash-abcdef123456",
          isUntrustedData: true,
        },
      ],
      isUntrustedData: true,
      executedAt: "2026-10-19T12:00:00.000Z",
    };

    vi.spyOn(api, "executeAutomation").mockResolvedValue(pausedExecution);

    await renderCenter();

    // Switch to automations tab
    const autoTab = screen.getByRole("tab", { name: /Safe Automation Workflows/i });
    await act(async () => {
      fireEvent.click(autoTab);
    });

    // Execute consequential automation
    const execBtn = screen.getByTestId("execute-btn-workspace_maintenance_action");
    await act(async () => {
      fireEvent.click(execBtn);
    });

    expect(api.executeAutomation).toHaveBeenCalledWith("workspace_maintenance_action");
    expect(screen.getByText(/Action Confirmation Required/i)).toBeInTheDocument();
    expect(screen.getByText("canonical-hash-abcdef123456")).toBeInTheDocument();
    expect(screen.getByTestId("confirm-step-btn")).toBeInTheDocument();
  });
});
