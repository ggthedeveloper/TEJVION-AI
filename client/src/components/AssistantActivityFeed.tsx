import React from "react";
import { ActivityIcon, TrashIcon } from "./Icons.js";
import type { MacContextResponse } from "../api.js";

export interface ActivityEvent {
  id: string;
  type: "chat" | "voice" | "tool" | "permission" | "productivity" | "system" | "error";
  title: string;
  details?: string;
  timestamp: string;
}

interface AssistantActivityFeedProps {
  events: ActivityEvent[];
  onClearEvents?: () => void;
  macContext?: MacContextResponse | null;
  onSelectApp?: (appName: string) => void;
}

export function AssistantActivityFeed({
  events,
  onClearEvents,
  macContext,
  onSelectApp,
}: AssistantActivityFeedProps) {
  const badgeColors: Record<ActivityEvent["type"], { bg: string; text: string; label: string }> = {
    chat: { bg: "rgba(56, 189, 248, 0.15)", text: "#38bdf8", label: "CHAT" },
    voice: { bg: "rgba(34, 197, 94, 0.15)", text: "#4ade80", label: "VOICE" },
    tool: { bg: "rgba(168, 85, 247, 0.15)", text: "#c084fc", label: "TOOL" },
    permission: { bg: "rgba(245, 158, 11, 0.15)", text: "#fbbf24", label: "SECURITY" },
    productivity: { bg: "rgba(99, 102, 241, 0.15)", text: "#818cf8", label: "TASK" },
    system: { bg: "rgba(148, 163, 184, 0.15)", text: "#94a3b8", label: "SYSTEM" },
    error: { bg: "rgba(239, 68, 68, 0.15)", text: "#f87171", label: "ALERT" },
  };

  return (
    <div className="holo-deck-card assistant-activity-card" aria-label="Assistant Activity Timeline">
      <div className="activity-card-header">
        <div className="header-left">
          <ActivityIcon size={14} className="activity-pulse-icon" />
          <h3 className="card-title">ACTIVITY MATRIX</h3>
        </div>
        <div className="header-right">
          {macContext?.frontmostApp && (
            <span
              className="event-count-badge"
              style={{ borderColor: "rgba(56, 189, 248, 0.45)", color: "#38bdf8" }}
              title="Live frontmost macOS application"
            >
              MAC: {macContext.frontmostApp}
            </span>
          )}
          <span className="event-count-badge">{events.length} EVENTS</span>
          {events.length > 0 && onClearEvents && (
            <button
              type="button"
              className="clear-activity-btn"
              onClick={onClearEvents}
              title="Clear activity log"
              aria-label="Clear activity feed"
            >
              <TrashIcon size={12} />
            </button>
          )}
        </div>
      </div>

      {macContext && macContext.runningApps.length > 0 && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            padding: "8px 12px",
            borderBottom: "1px solid rgba(148, 163, 184, 0.14)",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: "10px", fontWeight: 700, letterSpacing: "0.08em", color: "#64748b" }}>
            RUNNING APPS:
          </span>
          {macContext.runningApps.slice(0, 7).map((app) => (
            <button
              key={app}
              type="button"
              onClick={() => onSelectApp?.(app)}
              style={{
                fontSize: "11px",
                padding: "2px 8px",
                borderRadius: "4px",
                border:
                  app === macContext.frontmostApp
                    ? "1px solid rgba(56, 189, 248, 0.6)"
                    : "1px solid rgba(148, 163, 184, 0.25)",
                background:
                  app === macContext.frontmostApp
                    ? "rgba(56, 189, 248, 0.15)"
                    : "rgba(15, 23, 42, 0.55)",
                color: app === macContext.frontmostApp ? "#38bdf8" : "#cbd5e1",
                cursor: "pointer",
              }}
              title={`Focus or launch ${app}`}
            >
              {app}
            </button>
          ))}
        </div>
      )}

      <div className="activity-events-list" role="list">
        {events.length === 0 ? (
          <div className="empty-activity-state">
            <span className="empty-dot" />
            <p>Telemetry standby. System operations will record here in real-time.</p>
          </div>
        ) : (
          events.slice(0, 15).map((evt) => {
            const badge = badgeColors[evt.type] || badgeColors.system;
            return (
              <div key={evt.id} className={`activity-event-row type-${evt.type}`} role="listitem">
                <div className="event-time-col">
                  <span className="event-time">{evt.timestamp}</span>
                </div>
                <div className="event-badge-col">
                  <span
                    className="event-type-badge"
                    style={{ backgroundColor: badge.bg, color: badge.text }}
                  >
                    {badge.label}
                  </span>
                </div>
                <div className="event-info-col">
                  <span className="event-title">{evt.title}</span>
                  {evt.details && <span className="event-details">{evt.details}</span>}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default AssistantActivityFeed;
