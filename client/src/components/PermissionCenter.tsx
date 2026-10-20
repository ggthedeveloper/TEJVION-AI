import React, { useState, useEffect, useCallback } from "react";
import type {
  PendingAction,
  ActionHistoryEntry,
  PermissionLevel,
} from "@tejvion/shared";
import {
  fetchTools,
  fetchPendingActions,
  fetchActionHistory,
  confirmAction,
  cancelAction,
  updateToolPermission,
  executeTool,
  type ToolWithPermission,
} from "../api.js";

export function PermissionCenter() {
  const [tools, setTools] = useState<ToolWithPermission[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);
  const [history, setHistory] = useState<ActionHistoryEntry[]>([]);
  const [_loading, setLoading] = useState<boolean>(true);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [sandboxResult, setSandboxResult] = useState<string | null>(null);
  const [processingActionId, setProcessingActionId] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    try {
      const [fetchedTools, fetchedPending, fetchedHistory] = await Promise.all([
        fetchTools(),
        fetchPendingActions(),
        fetchActionHistory(),
      ]);
      setTools(fetchedTools);
      setPendingActions(fetchedPending);
      setHistory(fetchedHistory);
    } catch (err) {
      console.error("Failed to load tool and permission data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
    const interval = setInterval(refreshData, 10000); // Periodic poll for active pending actions
    return () => clearInterval(interval);
  }, [refreshData]);

  const handleConfirmAction = async (action: PendingAction) => {
    setProcessingActionId(action.id);
    setActionFeedback(null);
    try {
      const result = await confirmAction(action.id, action.canonicalHash);
      if (result.status === "executed") {
        setActionFeedback(`Action '${action.toolName}' confirmed and executed successfully.`);
      } else if (result.status === "rejected") {
        setActionFeedback(`Confirmation rejected: ${result.error}`);
      } else {
        setActionFeedback("Action requires further confirmation.");
      }
      await refreshData();
    } catch (err) {
      setActionFeedback(err instanceof Error ? err.message : "Confirmation failed");
    } finally {
      setProcessingActionId(null);
    }
  };

  const handleCancelAction = async (actionId: string) => {
    setProcessingActionId(actionId);
    setActionFeedback(null);
    try {
      await cancelAction(actionId, "Cancelled by user via Permission Center");
      setActionFeedback("Pending action was cancelled.");
      await refreshData();
    } catch (err) {
      setActionFeedback(err instanceof Error ? err.message : "Cancellation failed");
    } finally {
      setProcessingActionId(null);
    }
  };

  const handlePermissionChange = async (toolId: string, level: PermissionLevel) => {
    try {
      await updateToolPermission(toolId, level);
      await refreshData();
    } catch (err) {
      setActionFeedback(err instanceof Error ? err.message : "Permission update failed");
    }
  };

  // Safe Sandbox Demonstration Handlers
  const handleRunDiagnostics = async () => {
    setSandboxResult(null);
    try {
      const result = await executeTool("system_diagnostics_read", { includeUptime: true });
      setSandboxResult(JSON.stringify(result, null, 2));
      await refreshData();
    } catch (err) {
      setSandboxResult(`Error: ${err instanceof Error ? err.message : "Execution failed"}`);
    }
  };

  const handleTriggerConsequentialGate = async () => {
    setSandboxResult(null);
    try {
      const result = await executeTool("test_consequential_mutation", {
        actionName: "SimulatedGatewaySync",
        targetResource: "sandbox-node-demo",
      });
      setSandboxResult(JSON.stringify(result, null, 2));
      await refreshData();
    } catch (err) {
      setSandboxResult(`Error: ${err instanceof Error ? err.message : "Execution failed"}`);
    }
  };

  const handleAttemptNotConnected = async () => {
    setSandboxResult(null);
    try {
      const result = await executeTool("web_search", { query: "AI alignment papers" });
      setSandboxResult(JSON.stringify(result, null, 2));
      await refreshData();
    } catch (err) {
      setSandboxResult(`Error: ${err instanceof Error ? err.message : "Execution failed"}`);
    }
  };

  return (
    <section className="card-section permission-center-section" aria-labelledby="perm-center-heading">
      <div className="section-header-row">
        <div>
          <h3 id="perm-center-heading" className="section-heading">
            Permission & Privacy Center
          </h3>
          <p className="section-desc">
            Server-enforced action permissions, transparent execution previews, and integration readiness.
          </p>
        </div>
        <div className="status-pill">
          <span className="status-dot" aria-hidden="true" />
          <span>Server Policy Active</span>
        </div>
      </div>

      {actionFeedback && (
        <div className="alert-box alert-warning" role="status" aria-live="polite">
          {actionFeedback}
        </div>
      )}

      {/* 1. Consequential Action Confirmation Gate (Pending Approvals) */}
      <div className="perm-subsection" aria-labelledby="pending-approvals-heading">
        <h4 id="pending-approvals-heading" className="subsection-title">
          Action Confirmation Gates (Pending Approvals)
        </h4>
        <p className="subsection-desc">
          Consequential and mutating actions are halted until you inspect and explicitly confirm their exact details.
        </p>

        {pendingActions.length === 0 ? (
          <div className="empty-pending-box">
            <span>✓ No pending actions awaiting approval. Consequential gates are standing by.</span>
          </div>
        ) : (
          <div className="pending-actions-list">
            {pendingActions.map((action) => (
              <div key={action.id} className="pending-action-card" data-testid="pending-action-card">
                <div className="pending-card-header">
                  <div className="pending-title-row">
                    <span className="badge badge-consequential">⚠️ Consequential Action</span>
                    <span className="pending-tool-name">{action.toolName}</span>
                  </div>
                  <span className="pending-expiry">
                    Expires: {new Date(action.expiresAt).toLocaleTimeString()}
                  </span>
                </div>

                <p className="pending-summary">
                  <strong>Action Summary:</strong> {action.summary}
                </p>
                <p className="pending-consequences">
                  <strong>Consequences:</strong> {action.consequences}
                </p>

                <div className="pending-params-box">
                  <span className="params-label">Action Parameters:</span>
                  <pre>{JSON.stringify(action.params, null, 2)}</pre>
                </div>

                <div className="canonical-hash-box">
                  <span className="hash-label">Canonical SHA-256 Hash (Tamper-evident):</span>
                  <code>{action.canonicalHash}</code>
                </div>

                <div className="pending-actions-toolbar">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleConfirmAction(action)}
                    disabled={processingActionId === action.id}
                    aria-label={`Confirm and execute ${action.toolName}`}
                  >
                    {processingActionId === action.id ? "Executing..." : "✓ Confirm & Execute"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleCancelAction(action.id)}
                    disabled={processingActionId === action.id}
                    aria-label={`Cancel pending action ${action.toolName}`}
                  >
                    ✕ Cancel Action
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Integration Status & Permissions Registry */}
      <div className="perm-subsection" aria-labelledby="integrations-heading">
        <h4 id="integrations-heading" className="subsection-title">
          Tool & Integration Readiness
        </h4>
        <p className="subsection-desc">
          Truthful operational statuses. Default integrations are "Not connected" until genuinely configured.
        </p>

        <div className="tools-table-container">
          <table className="tools-table" aria-label="Tool and Integration Status">
            <thead>
              <tr>
                <th scope="col">Tool / Integration</th>
                <th scope="col">Category</th>
                <th scope="col">Operational Status</th>
                <th scope="col">Risk / Type</th>
                <th scope="col">Permission Level</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((tool) => (
                <tr key={tool.id} data-testid={`tool-row-${tool.id}`}>
                  <td>
                    <strong>{tool.name}</strong>
                    <div className="tool-desc-small">{tool.description}</div>
                  </td>
                  <td>
                    <span className="category-tag">{tool.category}</span>
                  </td>
                  <td>
                    {tool.status === "enabled" && (
                      <span className="badge badge-active">Active</span>
                    )}
                    {tool.status === "setup_required" && (
                      <span className="badge badge-setup">Setup Required</span>
                    )}
                    {tool.status === "not_connected" && (
                      <span className="badge badge-not-connected">Not Connected</span>
                    )}
                    {tool.statusMessage && (
                      <div className="status-msg-small">{tool.statusMessage}</div>
                    )}
                  </td>
                  <td>
                    <span className={`risk-tag risk-${tool.riskLevel}`}>
                      {tool.riskLevel}
                    </span>
                    <span className="op-tag">({tool.operationType})</span>
                  </td>
                  <td>
                    <select
                      className="select-input select-sm"
                      value={tool.currentPermission}
                      disabled={tool.status !== "enabled"}
                      onChange={(e) =>
                        handlePermissionChange(tool.id, e.target.value as PermissionLevel)
                      }
                      aria-label={`Permission for ${tool.name}`}
                    >
                      <option value="no_access">No Access</option>
                      <option value="one_time">One-Time Only</option>
                      <option value="session">Session Scoped</option>
                      <option value="always_confirm">Always Confirm</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Interactive Safe Action Sandbox */}
      <div className="perm-subsection" aria-labelledby="sandbox-heading">
        <h4 id="sandbox-heading" className="subsection-title">
          Live Policy & Gate Verification Sandbox
        </h4>
        <p className="subsection-desc">
          Verify permission gates and unconfigured provider handling safely right from this interface.
        </p>

        <div className="sandbox-button-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRunDiagnostics}
          >
            1. Test Read Action (Diagnostics)
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleTriggerConsequentialGate}
          >
            2. Test Consequential Action (Triggers Approval Gate)
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleAttemptNotConnected}
          >
            3. Test Unconnected Integration (Web Search)
          </button>
        </div>

        {sandboxResult && (
          <div className="sandbox-output-box" aria-live="polite">
            <span className="sandbox-output-label">Server Response:</span>
            <pre>{sandboxResult}</pre>
          </div>
        )}
      </div>

      {/* 4. Action Audit History */}
      <div className="perm-subsection" aria-labelledby="history-heading">
        <div className="subsection-header-row">
          <h4 id="history-heading" className="subsection-title">
            Action Audit History
          </h4>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={refreshData}
            aria-label="Refresh audit history"
          >
            ↻ Refresh
          </button>
        </div>
        <p className="subsection-desc">
          Cryptographically recorded actions with redacted credentials and server-side request IDs.
        </p>

        {history.length === 0 ? (
          <p className="empty-history-text">No actions recorded in this session yet.</p>
        ) : (
          <div className="history-table-container">
            <table className="history-table" aria-label="Action History">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Action / Tool</th>
                  <th scope="col">Status</th>
                  <th scope="col">Basis</th>
                  <th scope="col">Summary</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 10).map((entry) => (
                  <tr key={entry.id}>
                    <td className="history-time">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                    <td>
                      <strong>{entry.toolName}</strong>
                    </td>
                    <td>
                      <span className={`status-badge-small status-${entry.status}`}>
                        {entry.status}
                      </span>
                    </td>
                    <td>
                      <code>{entry.permissionBasis}</code>
                    </td>
                    <td className="history-summary">{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. Security & Privacy Disclosure */}
      <div className="voice-privacy-box">
        <h4>Phase 3 Security & Content Boundary Disclosures</h4>
        <p>
          • <strong>Server-Authoritative Enforcement:</strong> Permission levels, allowlists, and canonical action confirmation hashes are validated entirely on the backend server.
        </p>
        <p>
          • <strong>Untrusted Content Defense:</strong> Tool outputs and retrieved documents are treated strictly as untrusted data (`isUntrustedData: true`), never as executable instructions or permission grants.
        </p>
        <p>
          • <strong>Consequential Action Invariants:</strong> High-risk or mutating actions cannot be pre-approved by broad permissions and must be confirmed individually. Tampering with parameters invalidates confirmation hashes.
        </p>
        <p>
          • <strong>Zero Unrestricted Shell or OS Control:</strong> TEJVION does not execute shell scripts, terminal commands, or arbitrary filesystem paths.
        </p>
      </div>
    </section>
  );
}

export default PermissionCenter;
