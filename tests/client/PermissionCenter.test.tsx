import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { PermissionCenter } from "../../client/src/components/PermissionCenter.js";
import * as api from "../../client/src/api.js";
import type { ToolWithPermission } from "../../client/src/api.js";
import type { PendingAction, ActionHistoryEntry } from "@tejvion/shared";

describe("Permission & Privacy Center (<PermissionCenter />)", () => {
  const mockTools: ToolWithPermission[] = [
    {
      id: "system_diagnostics_read",
      name: "System Diagnostics Read",
      description: "Retrieves runtime diagnostic metadata.",
      category: "system",
      riskLevel: "low",
      operationType: "read",
      defaultPermission: "session",
      currentPermission: "session",
      status: "enabled",
      requiresConfirmation: false,
      parametersSchema: {},
    },
    {
      id: "test_consequential_mutation",
      name: "Simulated Consequential Mutation",
      description: "Safe test fixture for confirmation gates.",
      category: "testing",
      riskLevel: "consequential",
      operationType: "mutating",
      defaultPermission: "always_confirm",
      currentPermission: "always_confirm",
      status: "enabled",
      requiresConfirmation: true,
      parametersSchema: {},
    },
    {
      id: "web_search",
      name: "Web Search Provider",
      description: "Integration-ready search provider.",
      category: "web_search",
      riskLevel: "low",
      operationType: "read",
      defaultPermission: "no_access",
      currentPermission: "no_access",
      status: "not_connected",
      statusMessage: "Setup required: No search provider configured.",
      requiresConfirmation: false,
      parametersSchema: {},
    },
    {
      id: "file_assistant",
      name: "Sandboxed File Assistant",
      description: "Assists with explicitly selected documents.",
      category: "file_assistant",
      riskLevel: "medium",
      operationType: "read",
      defaultPermission: "one_time",
      currentPermission: "one_time",
      status: "setup_required",
      statusMessage: "Setup required: Requires sandbox directory selection.",
      requiresConfirmation: false,
      parametersSchema: {},
    },
  ];

  const mockPending: PendingAction[] = [
    {
      id: "pending-action-123",
      toolId: "test_consequential_mutation",
      toolName: "Simulated Consequential Mutation",
      operationType: "mutating",
      riskLevel: "consequential",
      params: { actionName: "TestReboot", targetResource: "node-1" },
      canonicalHash: "canonical_sha256_mock_hash_abc123",
      summary: "Execute consequential action 'TestReboot'",
      consequences: "Requires explicit user confirmation before executing.",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 300000).toISOString(),
      status: "pending",
    },
  ];

  const mockHistory: ActionHistoryEntry[] = [
    {
      id: "hist-1",
      timestamp: new Date().toISOString(),
      toolId: "system_diagnostics_read",
      toolName: "System Diagnostics Read",
      operationType: "read",
      riskLevel: "low",
      permissionBasis: "session",
      status: "success",
      summary: "Successfully executed System Diagnostics Read",
    },
  ];

  async function renderPermissionCenter() {
    let result: ReturnType<typeof render>;
    await act(async () => {
      result = render(<PermissionCenter />);
    });
    return result!;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "fetchTools").mockResolvedValue(mockTools);
    vi.spyOn(api, "fetchPendingActions").mockResolvedValue(mockPending);
    vi.spyOn(api, "fetchActionHistory").mockResolvedValue(mockHistory);
  });

  it("renders the Permission & Privacy Center heading and subsections", async () => {
    await renderPermissionCenter();

    expect(
      screen.getByRole("heading", { name: /Permission & Privacy Center/i, level: 3 })
    ).toBeInTheDocument();
    expect(screen.getByText("Server Policy Active")).toBeInTheDocument();
    expect(screen.getByText(/Action Confirmation Gates/i)).toBeInTheDocument();
    expect(screen.getByText(/Tool & Integration Readiness/i)).toBeInTheDocument();
  });

  it("renders active pending actions with consequential badge, summary, and canonical hash", async () => {
    await renderPermissionCenter();

    const card = screen.getByTestId("pending-action-card");
    expect(card).toHaveTextContent("Consequential Action");
    expect(card).toHaveTextContent("Execute consequential action 'TestReboot'");
    expect(card).toHaveTextContent("canonical_sha256_mock_hash_abc123");
    expect(screen.getByRole("button", { name: /Confirm and execute/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancel pending action/i })).toBeInTheDocument();
  });

  it("confirms a pending action when Confirm & Execute button is clicked", async () => {
    const confirmSpy = vi.spyOn(api, "confirmAction").mockResolvedValue({
      status: "executed",
      toolId: "test_consequential_mutation",
      result: { data: { simulatedMutationExecuted: true }, isUntrustedData: true },
      historyEntry: mockHistory[0],
    });

    await renderPermissionCenter();

    const confirmBtn = screen.getByRole("button", { name: /Confirm and execute/i });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    expect(confirmSpy).toHaveBeenCalledWith("pending-action-123", "canonical_sha256_mock_hash_abc123");
    await waitFor(() => {
      expect(screen.getByText(/confirmed and executed successfully/i)).toBeInTheDocument();
    });
  });

  it("cancels a pending action when Cancel button is clicked", async () => {
    const cancelSpy = vi.spyOn(api, "cancelAction").mockResolvedValue({
      success: true,
      actionId: "pending-action-123",
    });

    await renderPermissionCenter();

    const cancelBtn = screen.getByRole("button", { name: /Cancel pending action/i });
    await act(async () => {
      fireEvent.click(cancelBtn);
    });

    expect(cancelSpy).toHaveBeenCalledWith("pending-action-123", expect.any(String));
    await waitFor(() => {
      expect(screen.getByText(/Pending action was cancelled/i)).toBeInTheDocument();
    });
  });

  it("displays truthful operational status for tools and integrations", async () => {
    await renderPermissionCenter();

    // Verify Active status
    expect(screen.getByTestId("tool-row-system_diagnostics_read")).toHaveTextContent("Active");

    // Verify Not Connected status
    expect(screen.getByTestId("tool-row-web_search")).toHaveTextContent("Not Connected");
    expect(screen.getByTestId("tool-row-web_search")).toHaveTextContent("Setup required: No search provider");

    // Verify Setup Required status
    expect(screen.getByTestId("tool-row-file_assistant")).toHaveTextContent("Setup Required");
  });

  it("updates tool permission level when selector is changed", async () => {
    const updateSpy = vi.spyOn(api, "updateToolPermission").mockResolvedValue({
      success: true,
      toolId: "system_diagnostics_read",
      level: "one_time",
    });

    await renderPermissionCenter();

    const select = screen.getByLabelText(/Permission for System Diagnostics Read/i) as HTMLSelectElement;
    expect(select.value).toBe("session");

    await act(async () => {
      fireEvent.change(select, { target: { value: "one_time" } });
    });

    expect(updateSpy).toHaveBeenCalledWith("system_diagnostics_read", "one_time");
  });

  it("renders audit history log with sanitized summary", async () => {
    await renderPermissionCenter();

    expect(screen.getByText("Action Audit History")).toBeInTheDocument();
    expect(screen.getByText("Successfully executed System Diagnostics Read")).toBeInTheDocument();
  });
});
