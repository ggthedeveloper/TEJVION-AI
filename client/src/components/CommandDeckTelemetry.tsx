import React, { useState } from "react";

interface CommandDeckTelemetryProps {
  onOpenProductivity?: () => void;
  onOpenHealth?: () => void;
}

export function CommandDeckTelemetry({
  onOpenProductivity,
  onOpenHealth,
}: CommandDeckTelemetryProps) {
  const [tasks, setTasks] = useState([
    { id: 1, title: "Review Neural Architecture Docs", done: true, time: "09:30 AM" },
    { id: 2, title: "Run Security Sandbox Verification", done: true, time: "01:15 PM" },
    { id: 3, title: "Sync Memory Preferences & Context", done: false, time: "04:45 PM" },
    { id: 4, title: "Security & Sandbox Boundary Audit", done: true, time: "06:20 PM" },
  ]);

  const toggleTask = (id: number) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
    );
  };

  return (
    <aside className="holo-deck-card right-deck-telemetry" aria-label="System Telemetry and Schedule">
      {/* HUD Corner Brackets */}
      <span className="hud-corner top-left" aria-hidden="true" />
      <span className="hud-corner top-right" aria-hidden="true" />
      <span className="hud-corner bottom-left" aria-hidden="true" />
      <span className="hud-corner bottom-right" aria-hidden="true" />

      {/* SYSTEM STATUS HEADER */}
      <div className="deck-card-header">
        <div className="header-title-row">
          <span className="status-pulse-dot" aria-hidden="true" />
          <h2 className="deck-card-title">SYSTEM STATUS</h2>
        </div>
        <span className="operational-pill">OPERATIONAL</span>
      </div>

      <div className="status-sub-banner" onClick={onOpenHealth} title="Click to view health diagnostics">
        <span className="sub-beacon">●</span>
        <span>All Systems Operational</span>
        <span className="banner-chevron">›</span>
      </div>

      {/* CIRCULAR HEALTH GAUGE (98%) */}
      <div className="telemetry-gauge-row">
        <div className="circular-gauge-wrapper">
          <svg viewBox="0 0 120 120" className="gauge-svg" aria-hidden="true">
            <circle
              cx="60"
              cy="60"
              r="48"
              fill="none"
              stroke="rgba(0, 240, 255, 0.15)"
              strokeWidth="7"
            />
            {/* 98% progress arc (perimeter = 2 * PI * 48 ≈ 301.59. 98% is 295.5) */}
            <circle
              cx="60"
              cy="60"
              r="48"
              fill="none"
              stroke="#00f0ff"
              strokeWidth="7"
              strokeDasharray="301.6"
              strokeDashoffset="6.0"
              strokeLinecap="round"
              transform="rotate(-90 60 60)"
              className="gauge-arc-glow"
            />
          </svg>
          <div className="gauge-center-readout">
            <span className="gauge-num">98</span>
            <span className="gauge-unit">%</span>
          </div>
        </div>

        <div className="gauge-meta">
          <span className="gauge-title">SYSTEM INTEGRITY</span>
          <span className="gauge-desc">Core engines nominal, security sandbox uncompromised, zero leaked boundaries.</span>
        </div>
      </div>

      {/* RESOURCE TELEMETRY BARS */}
      <div className="telemetry-bars-list">
        <div className="telemetry-item">
          <div className="item-labels">
            <span className="metric-name">CPU LOAD</span>
            <span className="metric-val">24% • 4.8 GHz</span>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: "24%" }} />
          </div>
        </div>

        <div className="telemetry-item">
          <div className="item-labels">
            <span className="metric-name">NEURAL TOPS (GPU)</span>
            <span className="metric-val">42% • 38 TOPS</span>
          </div>
          <div className="bar-track">
            <div className="bar-fill cyan-bright" style={{ width: "42%" }} />
          </div>
        </div>

        <div className="telemetry-item">
          <div className="item-labels">
            <span className="metric-name">SYSTEM RAM</span>
            <span className="metric-val">5.8 / 16 GB</span>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: "36%" }} />
          </div>
        </div>

        <div className="telemetry-item">
          <div className="item-labels">
            <span className="metric-name">VFS STORAGE</span>
            <span className="metric-val">142 GB Free</span>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: "64%" }} />
          </div>
        </div>

        <div className="telemetry-item">
          <div className="item-labels">
            <span className="metric-name">LATENCY</span>
            <span className="metric-val">4 ms • 1.2 Gbps</span>
          </div>
          <div className="bar-track">
            <div className="bar-fill green-accent" style={{ width: "12%" }} />
          </div>
        </div>
      </div>

      {/* TODAY SCHEDULE CARD */}
      <div className="deck-today-schedule">
        <div className="today-header">
          <div className="today-title-group">
            <span className="today-tag">SCHEDULE</span>
            <h3 className="today-title">TODAY</h3>
          </div>
          <button
            type="button"
            className="today-hub-link"
            onClick={onOpenProductivity}
            title="Open Productivity Hub"
          >
            HUB ›
          </button>
        </div>

        <div className="today-tasks-list">
          {tasks.map((task) => (
            <label key={task.id} className={`today-task-row ${task.done ? "is-done" : ""}`}>
              <input
                type="checkbox"
                checked={task.done}
                onChange={() => toggleTask(task.id)}
                className="today-task-checkbox"
              />
              <span className="task-custom-checkbox" aria-hidden="true" />
              <span className="today-task-text">{task.title}</span>
              <span className="today-task-time">{task.time}</span>
            </label>
          ))}
        </div>
      </div>
    </aside>
  );
}

export default CommandDeckTelemetry;
