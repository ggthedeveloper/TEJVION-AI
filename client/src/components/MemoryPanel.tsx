import React, { useState, useEffect, useCallback } from "react";
import type {
  MemoryItem,
  MemoryCategory,
  MemoryConfig,
  MemoryPersonalizationContext,
} from "@tejvion/shared";
import {
  fetchMemoryState,
  setMemoryStatus,
  addMemoryItem,
  updateMemoryItem,
  deleteMemoryItem,
  clearAllMemories,
  fetchPersonalizationContext,
} from "../api.js";

export function MemoryPanel() {
  const [enabled, setEnabled] = useState<boolean>(false);
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [config, setConfig] = useState<MemoryConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<{
    text: string;
    type: "success" | "error" | "info";
  } | null>(null);

  // New Memory Form State
  const [newText, setNewText] = useState<string>("");
  const [newCategory, setNewCategory] = useState<MemoryCategory>("preference");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Edit Memory Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState<string>("");
  const [editCategory, setEditCategory] = useState<MemoryCategory>("preference");

  // Clear All Confirmation State
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);

  // Personalization preview state
  const [personalization, setPersonalization] =
    useState<MemoryPersonalizationContext | null>(null);

  const loadData = useCallback(async () => {
    try {
      const state = await fetchMemoryState();
      setEnabled(state.enabled);
      setItems(state.items);
      setConfig(state.config);

      const context = await fetchPersonalizationContext();
      setPersonalization(context);
    } catch (err) {
      console.error("Failed to load memory state:", err);
      setFeedback({
        text: "Could not load memory settings from the server.",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleStatus = async () => {
    const nextStatus = !enabled;
    setFeedback(null);
    try {
      const res = await setMemoryStatus(nextStatus);
      setEnabled(res.enabled);
      setFeedback({
        text: res.enabled
          ? "Memory is now ENABLED. Explicitly confirmed items will personalize responses."
          : "Memory is now DISABLED. Saved items are retained but will not be read or updated.",
        type: "info",
      });
      const context = await fetchPersonalizationContext();
      setPersonalization(context);
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to toggle memory status.",
        type: "error",
      });
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await addMemoryItem(newText.trim(), newCategory);
      setItems((prev) => [res.item, ...prev]);
      setNewText("");
      setFeedback({
        text: "Memory item saved successfully.",
        type: "success",
      });
      const context = await fetchPersonalizationContext();
      setPersonalization(context);
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to save memory item.",
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEdit = (item: MemoryItem) => {
    setEditingId(item.id);
    setEditText(item.text);
    setEditCategory(item.category);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
  };

  const handleUpdateMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editText.trim()) return;

    setFeedback(null);
    try {
      const res = await updateMemoryItem(editingId, editText.trim(), editCategory);
      setItems((prev) =>
        prev.map((i) => (i.id === editingId ? res.item : i))
      );
      setEditingId(null);
      setEditText("");
      setFeedback({
        text: "Memory item updated successfully.",
        type: "success",
      });
      const context = await fetchPersonalizationContext();
      setPersonalization(context);
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to update memory item.",
        type: "error",
      });
    }
  };

  const handleDeleteItem = async (id: string) => {
    setFeedback(null);
    try {
      await deleteMemoryItem(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      setFeedback({
        text: "Memory item deleted successfully.",
        type: "success",
      });
      const context = await fetchPersonalizationContext();
      setPersonalization(context);
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to delete memory item.",
        type: "error",
      });
    }
  };

  const handleClearAll = async () => {
    setFeedback(null);
    try {
      const res = await clearAllMemories();
      setItems([]);
      setShowClearConfirm(false);
      setFeedback({
        text: `All memories cleared (${res.clearedCount} items removed from storage).`,
        type: "success",
      });
      const context = await fetchPersonalizationContext();
      setPersonalization(context);
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to clear memories.",
        type: "error",
      });
    }
  };

  return (
    <section className="card-section memory-section" aria-labelledby="memory-heading">
      <div className="section-header-flex">
        <div>
          <h3 id="memory-heading" className="section-heading">
            Memory & Personalization
          </h3>
          <p className="section-desc">
            Local-first, transparent memory layer. You choose explicitly what TEJVION remembers.
            Conversations, transcripts, and audio are never automatically saved.
          </p>
        </div>
        <div className="memory-toggle-wrapper">
          <button
            type="button"
            className={`btn toggle-btn ${enabled ? "btn-active" : "btn-secondary"}`}
            onClick={handleToggleStatus}
            aria-pressed={enabled}
            aria-label={`Memory system is currently ${enabled ? "Enabled" : "Disabled"}. Click to toggle.`}
          >
            <span
              className={`status-dot ${enabled ? "status-dot-active" : "status-dot-disabled"}`}
              aria-hidden="true"
            />
            <span>{enabled ? "Memory: ON" : "Memory: OFF"}</span>
          </button>
        </div>
      </div>

      {/* Disclosures & Architecture Transparency */}
      <div className="memory-disclosure-box" role="region" aria-label="Privacy & Architecture Details">
        <h4 className="disclosure-title">Privacy & Storage Notice</h4>
        <ul className="disclosure-list">
          <li>
            <strong>Opt-in by default:</strong> Memory is disabled on initial installation. No data is stored until you enable it and explicitly confirm items.
          </li>
          <li>
            <strong>Subordinate to current instructions:</strong> Direct commands in your active session always override saved preferences. Memory is data, not authority.
          </li>
          <li>
            <strong>Storage location:</strong> Stored locally at <code>{config?.storageLocation ?? "server/data/memories.json"}</code>. Zero cloud memory, zero external AI transmission.
          </li>
          <li>
            <strong>Safety filters:</strong> Passwords, API tokens, credit cards, bank accounts, government IDs, and health data are blocked from being stored.
          </li>
          <li>
            <strong>Turning OFF vs Clearing:</strong> Turning memory OFF halts usage and new writes, but preserves existing items for later inspection. To remove data completely, use "Clear All Memories".
          </li>
          <li>
            <strong>Prototype limitations:</strong> Single-user local prototype without OS-level multi-tenant isolation or disk encryption at rest.
          </li>
        </ul>
      </div>

      {/* Alert / Feedback live region */}
      {feedback && (
        <div
          className={`feedback-banner feedback-${feedback.type}`}
          role="status"
          aria-live="polite"
        >
          {feedback.text}
        </div>
      )}

      {/* Personalization Active Context Banner */}
      <div className="personalization-preview" aria-live="polite">
        <div className="preview-header">
          <span className="preview-title">Personalization Context Status:</span>
          <span className={`preview-badge ${enabled ? "badge-active" : "badge-inactive"}`}>
            {enabled ? "Active" : "Inactive (Memory Disabled)"}
          </span>
        </div>
        <p className="preview-disclaimer">
          {personalization?.disclaimer ?? "Memory is disabled. No saved preferences are used."}
        </p>
      </div>

      {/* Add Memory Form */}
      <div className="memory-add-card">
        <h4 className="card-subheading">Add a Memory Item</h4>
        <p className="form-tip">
          Only save concise preferences or context (e.g. "Prefers concise terminal commands"). Never save secrets.
        </p>
        <form onSubmit={handleAddMemory} className="memory-form">
          <div className="form-group">
            <label htmlFor="memory-input-text" className="form-label">
              Memory Text ({500 - newText.length} characters remaining):
            </label>
            <textarea
              id="memory-input-text"
              className="memory-textarea"
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="e.g., Prefers dark mode and concise code snippets without conversational filler."
              maxLength={500}
              rows={3}
              required
              disabled={!enabled || isSubmitting}
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label htmlFor="memory-category-select" className="form-label">
                Category:
              </label>
              <select
                id="memory-category-select"
                className="memory-select"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                disabled={!enabled || isSubmitting}
              >
                <option value="preference">Preference (style, tone, formatting)</option>
                <option value="fact">Fact (verified personal details)</option>
                <option value="instruction">Instruction (persistent behavioral guideline)</option>
                <option value="context">Context (environment or workflow info)</option>
              </select>
            </div>

            <button
              type="submit"
              className="btn btn-primary form-submit-btn"
              disabled={!enabled || !newText.trim() || isSubmitting}
            >
              {isSubmitting ? "Saving..." : "Save Memory"}
            </button>
          </div>
          {!enabled && (
            <p className="field-hint" role="alert">
              * Turn memory ON above to enable adding new memories.
            </p>
          )}
        </form>
      </div>

      {/* Saved Memories List */}
      <div className="memory-list-container">
        <div className="list-header-flex">
          <h4 className="card-subheading">
            Saved Memory Items ({items.length}{config ? ` / ${config.maxItems}` : ""})
          </h4>
          {items.length > 0 && (
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => setShowClearConfirm(true)}
              aria-label="Clear all saved memories"
            >
              Clear All Memories
            </button>
          )}
        </div>

        {/* Clear All Confirmation Modal/Dialog */}
        {showClearConfirm && (
          <div className="confirm-dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="clear-dialog-title">
            <div className="confirm-dialog">
              <h4 id="clear-dialog-title" className="dialog-title">Clear All Memories?</h4>
              <p className="dialog-desc">
                This will permanently delete all {items.length} saved memory items from <code>{config?.storageLocation}</code>. This action cannot be undone.
              </p>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowClearConfirm(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleClearAll}
                >
                  Confirm Delete All
                </button>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <p className="empty-state">Loading saved memories...</p>
        ) : items.length === 0 ? (
          <div className="empty-state-card" role="region" aria-label="No memories saved">
            <p className="empty-state-title">No memory items saved.</p>
            <p className="empty-state-desc">
              TEJVION has no persistent memory about you. Items are added only when you explicitly create or confirm them.
            </p>
          </div>
        ) : (
          <div className="memory-cards-grid" role="list">
            {items.map((item) => (
              <div key={item.id} className="memory-card" role="listitem">
                {editingId === item.id ? (
                  <form onSubmit={handleUpdateMemory} className="edit-form">
                    <label htmlFor={`edit-text-${item.id}`} className="sr-only">
                      Edit memory text
                    </label>
                    <textarea
                      id={`edit-text-${item.id}`}
                      className="memory-textarea"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      maxLength={500}
                      rows={3}
                      required
                    />
                    <div className="form-row edit-actions">
                      <select
                        className="memory-select"
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                        aria-label="Edit category"
                      >
                        <option value="preference">Preference</option>
                        <option value="fact">Fact</option>
                        <option value="instruction">Instruction</option>
                        <option value="context">Context</option>
                      </select>
                      <div className="btn-group">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={cancelEdit}>
                          Cancel
                        </button>
                        <button type="submit" className="btn btn-primary btn-sm">
                          Save
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="memory-card-header">
                      <span className={`category-tag category-${item.category}`}>
                        {item.category}
                      </span>
                      <span className="timestamp-tag">
                        {new Date(item.updatedAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="memory-text">{item.text}</p>
                    <div className="memory-card-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEdit(item)}
                        disabled={!enabled}
                        aria-label={`Edit memory: ${item.text.slice(0, 30)}`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Delete memory: ${item.text.slice(0, 30)}`}
                      >
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
