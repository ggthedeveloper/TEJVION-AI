import React from "react";

interface CommandDeckNavProps {
  activeModule: string;
  onSelectModule: (moduleId: string) => void;
  onOpenQuickView?: (view: string) => void;
}

export function CommandDeckNav({
  activeModule,
  onSelectModule,
  onOpenQuickView,
}: CommandDeckNavProps) {
  const modules = [
    {
      id: "CORE",
      name: "TEJVION CORE",
      tag: "v0.1.0-STABLE",
      icon: "⚡",
      badge: "ACTIVE",
    },
    {
      id: "VISION",
      name: "VISION",
      tag: "SPATIAL_V2",
      icon: "👁️",
      badge: "ONLINE",
    },
    {
      id: "VOICE",
      name: "VOICE",
      tag: "ACOUSTIC_SYS",
      icon: "🎙️",
      badge: "READY",
    },
    {
      id: "MEMORY",
      name: "MEMORY",
      tag: "ATOMIC_PERSIST",
      icon: "🧠",
      badge: "SYNCED",
    },
    {
      id: "AUTONOMY",
      name: "AUTONOMY",
      tag: "GOAL_ENGINE",
      icon: "⚙️",
      badge: "STANDBY",
    },
    {
      id: "NEXUS",
      name: "NEXUS",
      tag: "SAFE_TOOLS",
      icon: "🔗",
      badge: "SECURE",
    },
  ];

  const bottomDock = [
    { id: "APPS", label: "APPS", icon: "⊞" },
    { id: "FILES", label: "FILES", icon: "📁" },
    { id: "PROJECTS", label: "PROJECTS", icon: "📐" },
    { id: "BROWSER", label: "BROWSER", icon: "🌐" },
    { id: "SETTINGS", label: "SETTINGS", icon: "⚙" },
  ];

  return (
    <nav className="holo-deck-card left-deck-nav" aria-label="System Modules Navigation">
      {/* HUD Corner Brackets */}
      <span className="hud-corner top-left" aria-hidden="true" />
      <span className="hud-corner top-right" aria-hidden="true" />
      <span className="hud-corner bottom-left" aria-hidden="true" />
      <span className="hud-corner bottom-right" aria-hidden="true" />

      {/* Header */}
      <div className="deck-card-header">
        <div className="header-title-row">
          <span className="header-radar-icon" aria-hidden="true" />
          <h2 className="deck-card-title">MODULES</h2>
        </div>
        <span className="header-code-tag">SYS.INDEX // 06</span>
      </div>

      {/* Vertical Module List */}
      <div className="deck-module-list">
        {modules.map((mod) => {
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              className={`deck-module-btn ${isActive ? "active" : ""}`}
              onClick={() => onSelectModule(mod.id)}
            >
              <div className="mod-left">
                <span className="mod-icon" aria-hidden="true">{mod.icon}</span>
                <div className="mod-info">
                  <span className="mod-name">{mod.name}</span>
                  <span className="mod-tag">{mod.tag}</span>
                </div>
              </div>
              <div className="mod-right">
                <span className={`mod-badge ${isActive ? "active-glow" : ""}`}>{mod.badge}</span>
                <span className="mod-arrow">›</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Subsystem Dock */}
      <div className="deck-dock-strip">
        <div className="dock-strip-inner">
          {bottomDock.map((item) => (
            <button
              key={item.id}
              type="button"
              className="dock-strip-btn"
              onClick={() => onOpenQuickView && onOpenQuickView(item.id)}
              title={item.label}
            >
              <span className="dock-icon">{item.icon}</span>
              <span className="dock-label">{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </nav>
  );
}

export default CommandDeckNav;
