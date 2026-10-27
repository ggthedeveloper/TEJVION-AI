import React from "react";
import { ActivityIcon, TrashIcon } from "./Icons.js";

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
}

export function AssistantActivityFeed({ events, onClearEvents }: AssistantActivityFeedProps) {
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
