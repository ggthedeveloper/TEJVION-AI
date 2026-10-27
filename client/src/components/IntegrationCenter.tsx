import React, { useState, useEffect, useCallback } from "react";
import type {
  IntegrationInfo,
  AutomationTemplate,
  AutomationPreviewResponse,
  AutomationExecutionResponse,
} from "@tejvion/shared";
import {
  fetchIntegrations,
  testIntegration,
  disconnectIntegration,
  reconnectIntegration,
  fetchAutomations,
  previewAutomation,
  executeAutomation,
  cancelAutomation,
  confirmAction,
} from "../api.js";
import { ShieldIcon } from "./Icons.js";

export function IntegrationCenter() {
  const [integrations, setIntegrations] = useState<IntegrationInfo[]>([]);
  const [automations, setAutomations] = useState<AutomationTemplate[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Integration testing state
  const [queryingId, setQueryingId] = useState<string | null>(null);
  const [queryResult, setQueryResult] = useState<{ id: string; success: boolean; data?: unknown; error?: string } | null>(null);

  // Automation preview & execution state
  const [selectedPreview, setSelectedPreview] = useState<AutomationPreviewResponse | null>(null);
  const [activeExecution, setActiveExecution] = useState<AutomationExecutionResponse | null>(null);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"integrations" | "automations">("integrations");

  const loadData = useCallback(async () => {
    try {
      const [fetchedIntegrations, fetchedAutomations] = await Promise.all([
        fetchIntegrations(),
        fetchAutomations(),
      ]);
      setIntegrations(fetchedIntegrations);
      setAutomations(fetchedAutomations);
    } catch (err) {
      console.error("Failed to load integrations or automations:", err);
      setFeedback(err instanceof Error ? err.message : "Failed to load integrations");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Test / Query integration
  const handleTestIntegration = async (id: string) => {
    setQueryingId(id);
    setQueryResult(null);
    setFeedback(null);
    try {
      const result = await testIntegration(id);
      setQueryResult({
        id,
        success: result.success,
        data: result.data,
        error: result.error,
      });
      if (result.success) {
        setFeedback(`Integration query succeeded. Note: Returned content is marked untrusted.`);
      } else {
        setFeedback(`Notice: ${result.error}`);
      }
    } catch (err) {
      setQueryResult({
        id,
        success: false,
        error: err instanceof Error ? err.message : "Query failed",
      });
    } finally {
      setQueryingId(null);
      await loadData();
    }
  };

  // Disconnect / Disable integration locally
  const handleDisconnect = async (id: string) => {
    try {
      await disconnectIntegration(id);
      setFeedback(`Integration '${id}' was locally disconnected.`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Disconnect failed");
    }
  };

  // Reconnect integration
  const handleReconnect = async (id: string) => {
    try {
      await reconnectIntegration(id);
      setFeedback(`Integration '${id}' was locally re-enabled.`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Reconnect failed");
    }
  };

  // Preview automation dry-run
  const handlePreview = async (templateId: string) => {
    setFeedback(null);
    try {
      const preview = await previewAutomation(templateId);
      setSelectedPreview(preview);
      setActiveTab("automations");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Preview generation failed");
    }
  };

  // Execute automation
  const handleExecute = async (templateId: string) => {
    setIsExecuting(true);
    setFeedback(null);
    setActiveExecution(null);
    try {
      const result = await executeAutomation(templateId);
      setActiveExecution(result);
      setFeedback(result.summary);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Execution failed");
    } finally {
      setIsExecuting(false);
    }
  };

  // Confirm consequential step in automation
  const handleConfirmStep = async (pendingActionId: string, canonicalHash: string) => {
    setFeedback(null);
    try {
      const result = await confirmAction(pendingActionId, canonicalHash);
      if (result.status === "executed") {
        setFeedback("Consequential action confirmed and executed successfully.");
        // Refresh active execution display
        if (activeExecution) {
          setActiveExecution({
            ...activeExecution,
            status: "completed",
            summary: "Automation completed: Consequential step was confirmed by user.",
          });
        }
      } else if (result.status === "rejected") {
        setFeedback(`Action could not be executed: ${result.error}`);
      } else {
        setFeedback("Action requires further confirmation.");
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Confirmation failed");
    }
  };

  // Cancel paused automation
  const handleCancelExecution = async (executionId: string) => {
    try {
      await cancelAutomation(executionId, "User cancelled from Automation Hub");
      setFeedback("Automation was cancelled. No consequential changes were applied.");
      if (activeExecution) {
        setActiveExecution({
          ...activeExecution,
          status: "cancelled",
          summary: "Automation cancelled by user. Zero mutations applied.",
        });
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Cancellation failed");
    }
  };

  return (
    <section className="card-section integration-center-section" aria-labelledby="integrations-heading">
      <div className="section-header-row">
        <div>
          <h3 id="integrations-heading" className="section-heading">
            Integrations & Safe Automation Center
          </h3>
          <p className="section-desc">
            Truthful provider connection status, least-privilege permission scopes, and inspectable user-triggered automations.
          </p>
        </div>
        <div className="status-pill">
          <span className="status-dot" aria-hidden="true" />
          <span>Local Boundary Active</span>
        </div>
      </div>

      {feedback && (
        <div className="alert-box alert-info" role="status" aria-live="polite">
          {feedback}
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className="integration-tabs" role="tablist" aria-label="Integration Views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "integrations"}
          className={`tab-btn ${activeTab === "integrations" ? "active" : ""}`}
          onClick={() => setActiveTab("integrations")}
        >
          Integration Connections ({integrations.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "automations"}
          className={`tab-btn ${activeTab === "automations" ? "active" : ""}`}
          onClick={() => setActiveTab("automations")}
        >
          Safe Automation Workflows ({automations.length})
        </button>
      </div>

      {/* ======================================================== */}
      {/* VIEW 1: INTEGRATION CONNECTIONS                          */}
      {/* ======================================================== */}
      {activeTab === "integrations" && (
        <div className="integrations-view" role="tabpanel" aria-labelledby="integrations-heading">
          <div className="policy-callout">
            <strong>Truthful Connection Policy:</strong> TEJVION reports connection status based solely on verifiable local evidence.
            Services without server-side credentials or authorized local directories are honestly marked <em>Setup required</em> or <em>Not connected</em>.
            No fake data, mock responses, or simulated live providers are presented as real.
          </div>

          {loading ? (
            <p className="loading-state">Loading integration status...</p>
          ) : (
            <div className="integrations-grid">
              {integrations.map((intg) => {
                const isConnected = intg.status === "connected_verified";
                const isSetupRequired = intg.status === "setup_required";
                const badgeClass = isConnected
                  ? "badge-success"
                  : isSetupRequired
                  ? "badge-warning"
                  : "badge-neutral";

                return (
                  <div key={intg.id} className="integration-card" data-testid={`integration-card-${intg.id}`}>
                    <div className="integration-card-header">
                      <div>
                        <h4 className="integration-name">{intg.name}</h4>
                        <span className="integration-category">Category: {intg.category}</span>
                      </div>
                      <span className={`badge ${badgeClass}`} data-testid={`status-${intg.id}`}>
                        {intg.status.replace("_", " ")}
                      </span>
                    </div>

                    <p className="integration-message">{intg.statusMessage}</p>

                    <div className="integration-scopes">
                      <span className="scopes-label">Scopes:</span>
                      {intg.scopes.map((s) => (
                        <span key={s} className="scope-tag">
                          {s}
                        </span>
                      ))}
                    </div>

                    <div className="integration-security-note">
                      <strong>Safety:</strong> {intg.securityNote}
                    </div>

                    <details className="integration-setup-details">
                      <summary>Setup & Credential Guide</summary>
                      <div className="setup-body">
                        <p>{intg.setupInstructions}</p>
                        {intg.requiresSecrets && (
                          <p className="setup-secret-warning">
                            <ShieldIcon size={12} style={{ display: "inline-block", marginRight: "4px", verticalAlign: "middle" }} />
                            Server-side configuration only. Secrets must never be committed to source control or entered into browser fields.
                          </p>
                        )}
                      </div>
                    </details>

                    <div className="integration-actions-row">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleTestIntegration(intg.id)}
                        disabled={queryingId === intg.id}
                        aria-busy={queryingId === intg.id}
                        data-testid={`test-btn-${intg.id}`}
                      >
                        {queryingId === intg.id ? "Querying..." : "Query / Test Integration"}
                      </button>

                      {isConnected ? (
                        <button
                          type="button"
                          className="btn btn-outline-danger btn-sm"
                          onClick={() => handleDisconnect(intg.id)}
                          data-testid={`disconnect-btn-${intg.id}`}
                        >
                          Disconnect
                        </button>
                      ) : intg.status === "not_connected" && !intg.configured ? null : (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleReconnect(intg.id)}
                          data-testid={`reconnect-btn-${intg.id}`}
                        >
                          Reconnect
                        </button>
                      )}
                    </div>

                    {queryResult && queryResult.id === intg.id && (
                      <div
                        className={`query-result-box ${queryResult.success ? "success" : "warning"}`}
                        data-testid={`query-result-${intg.id}`}
                      >
                        <div className="result-header">
                          <span>{queryResult.success ? "Query Output (Untrusted Data)" : "Result Notice"}</span>
                          {queryResult.success && <span className="badge badge-untrusted">Untrusted Data</span>}
                        </div>
                        <pre>
                          {queryResult.success
                            ? JSON.stringify(queryResult.data, null, 2)
                            : queryResult.error}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* VIEW 2: SAFE AUTOMATION WORKFLOWS                        */}
      {/* ======================================================== */}
      {activeTab === "automations" && (
        <div className="automations-view" role="tabpanel" aria-labelledby="integrations-heading">
          <div className="policy-callout">
            <strong>Safe Automation Mandate:</strong> Automations are strictly bounded, explicit, inspectable, and user-triggered.
            There is zero background scheduling, hidden loops, or autonomous recursion.
            Every consequential operation halts at a confirmation gate with an exact consequence preview and canonical hash.
          </div>

          <div className="automations-list">
            {automations.map((tpl) => (
              <div key={tpl.id} className="automation-card" data-testid={`automation-card-${tpl.id}`}>
                <div className="automation-header">
                  <div>
                    <h4 className="automation-title">{tpl.name}</h4>
                    <span className="automation-integrations">
                      Involved: {tpl.involvedIntegrations.join(", ")}
                    </span>
                  </div>
                  <span className={`badge ${tpl.riskLevel === "consequential" ? "badge-consequential" : "badge-low"}`}>
                    {tpl.riskLevel === "consequential" ? "Consequential" : "Low Risk (Read-Only)"}
                  </span>
                </div>

                <p className="automation-desc">{tpl.description}</p>

                <div className="steps-preview">
                  <span className="steps-title">Workflow Steps ({tpl.steps.length}):</span>
                  <ol className="steps-ol">
                    {tpl.steps.map((st, idx) => (
                      <li key={st.stepId} className="step-item">
                        <strong>Step {idx + 1}: {st.name}</strong> : {st.description}
                        {st.requiresConfirmation && (
                          <span className="badge badge-consequential badge-xs">Requires Confirmation</span>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="automation-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handlePreview(tpl.id)}
                    data-testid={`preview-btn-${tpl.id}`}
                  >
                    Inspect / Dry-Run Preview
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleExecute(tpl.id)}
                    disabled={isExecuting}
                    aria-busy={isExecuting}
                    data-testid={`execute-btn-${tpl.id}`}
                  >
                    {isExecuting ? "Executing..." : "Run Automation"}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* DRY-RUN PREVIEW MODAL / DRAWER */}
          {selectedPreview && (
            <div className="preview-modal" data-testid="preview-drawer">
              <div className="preview-header">
                <div>
                  <span className="badge badge-neutral">Dry Run Preview</span>
                  <h4>{selectedPreview.name}</h4>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setSelectedPreview(null)}
                  aria-label="Close preview"
                >
                  ✕ Close
                </button>
              </div>

              <div className="preview-body">
                <p>{selectedPreview.description}</p>

                <div className="alert-box alert-warning">
                  ⚠️ {selectedPreview.untrustedDataWarning}
                </div>

                <div className="preview-meta-row">
                  <span>Total Steps: {selectedPreview.totalSteps}</span>
                  <span>Consequential Steps: {selectedPreview.consequentialStepsCount}</span>
                  <span>Integrations Ready: {selectedPreview.allIntegrationsReady ? "Yes" : "Setup Required for some steps"}</span>
                </div>

                <table className="preview-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Step</th>
                      <th>Tool</th>
                      <th>Expected Effect</th>
                      <th>Gate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPreview.steps.map((ps, idx) => (
                      <tr key={ps.stepId}>
                        <td>{idx + 1}</td>
                        <td>{ps.name}</td>
                        <td><code>{ps.toolId}</code></td>
                        <td>{ps.expectedEffect}</td>
                        <td>
                          {ps.requiresConfirmation ? (
                            <span className="badge badge-consequential">Confirmation Gate</span>
                          ) : (
                            <span className="badge badge-success">Automated Safe</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ACTIVE EXECUTION RESULT & CONFIRMATION GATE */}
          {activeExecution && (
            <div className="execution-result-card" data-testid="execution-result-card">
              <div className="execution-header">
                <div>
                  <span className="badge badge-info">Execution Run</span>
                  <h4>Workflow: {activeExecution.templateId}</h4>
                </div>
                <span className={`badge ${
                  activeExecution.status === "completed"
                    ? "badge-success"
                    : activeExecution.status === "paused_confirmation_required"
                    ? "badge-consequential"
                    : activeExecution.status === "halted_setup_required"
                    ? "badge-warning"
                    : "badge-neutral"
                }`}>
                  {activeExecution.status.replace(/_/g, " ").toUpperCase()}
                </span>
              </div>

              <p className="execution-summary">{activeExecution.summary}</p>

              <div className="execution-steps-results">
                {activeExecution.steps.map((st, idx) => (
                  <div key={st.stepId} className={`step-result-row ${st.status}`}>
                    <div className="step-result-info">
                      <span className="step-num">#{idx + 1}</span>
                      <span className="step-name">{st.name}</span>
                      <span className="step-tool">({st.toolId})</span>
                    </div>

                    <div className="step-status-tag">
                      {st.status === "executed" && <span className="badge badge-success">Executed</span>}
                      {st.status === "confirmation_required" && <span className="badge badge-consequential">Paused: Requires Confirmation</span>}
                      {st.status === "failed" && <span className="badge badge-danger">Halted</span>}
                    </div>

                    {st.status === "confirmation_required" && st.pendingActionId && st.canonicalHash && (
                      <div className="confirmation-gate-inline" data-testid="inline-confirmation-gate">
                        <div className="confirmation-gate-title">
                          ⚠️ Action Confirmation Required
                        </div>
                        <p>This consequential step cannot proceed without explicit approval.</p>
                        <div className="canonical-hash-display">
                          <span>Canonical Hash:</span> <code>{st.canonicalHash}</code>
                        </div>
                        <div className="confirmation-gate-buttons">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleConfirmStep(st.pendingActionId!, st.canonicalHash!)}
                            data-testid="confirm-step-btn"
                          >
                            Confirm Action & Proceed
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => handleCancelExecution(activeExecution.executionId)}
                            data-testid="cancel-step-btn"
                          >
                            Cancel Automation
                          </button>
                        </div>
                      </div>
                    )}

                    {st.data !== undefined && st.data !== null && (
                      <pre className="step-data-preview">
                        {JSON.stringify(st.data, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default IntegrationCenter;
