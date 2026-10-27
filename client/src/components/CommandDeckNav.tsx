import React from "react";
import {
  BoltIcon,
  ChatIcon,
  MicIcon,
  BrainIcon,
  CpuIcon,
  NetworkIcon,
  GlobeIcon,
  SettingsIcon,
  ActivityIcon,
  CrossIcon,
  ArrowRightIcon,
} from "./Icons.js";
import { mcuAudio } from "../audio/mcuAudio.js";

export type NavDestination =
  | "home"
  | "chat"
  | "voice"
  | "productivity"
  | "memory"
  | "permissions"
  | "integrations"
  | "diagnostics"
  | "settings";

interface CommandDeckNavProps {
  activeModule: string;
  onSelectModule: (destinationId: string) => void;
  onOpenQuickView?: (view: string) => void;
  onCloseMobile?: () => void;
  isMobileDrawer?: boolean;
}

export function CommandDeckNav({
  activeModule,
  onSelectModule,
  onOpenQuickView: _onOpenQuickView,
  onCloseMobile,
  isMobileDrawer = false,
}: CommandDeckNavProps) {
  const navItems = [
    {
      id: "home",
      legacyId: "CORE",
      name: "Assistant / Home",
      desc: "Central Core & HUD",
      Icon: BoltIcon,
      badge: "LIVE",
    },
    {
      id: "chat",
      legacyId: "CHAT",
      name: "Conversations",
      desc: "Multi-Turn Neural Chat",
      Icon: ChatIcon,
      badge: "AI",
    },
    {
      id: "voice",
      legacyId: "VOICE",
      name: "Voice Studio",
      desc: "Acoustics & Synthesis",
      Icon: MicIcon,
      badge: "READY",
    },
    {
      id: "productivity",
      legacyId: "AUTONOMY",
      name: "Productivity",
      desc: "Tasks, Notes & Plans",
      Icon: CpuIcon,
      badge: "SYNCED",
    },
    {
      id: "memory",
      legacyId: "MEMORY",
      name: "Memory & Privacy",
      desc: "Opt-In Persona Matrix",
      Icon: BrainIcon,
      badge: "ATOMIC",
    },
    {
      id: "permissions",
      legacyId: "NEXUS",
      name: "Tools & Permissions",
      desc: "Action Approval Center",
      Icon: NetworkIcon,
      badge: "SECURE",
    },
    {
      id: "integrations",
      legacyId: "INTEGRATIONS",
      name: "Integrations & Auto",
      desc: "Verified Connections",
      Icon: GlobeIcon,
      badge: "SANDBOX",
    },
    {
      id: "diagnostics",
      legacyId: "HEALTH",
      name: "Diagnostics & Health",
      desc: "Subsystem Telemetry",
      Icon: ActivityIcon,
      badge: "100%",
    },
    {
      id: "settings",
      legacyId: "SETTINGS",
      name: "System Settings",
      desc: "Theme, Model & Keys",
      Icon: SettingsIcon,
      badge: "CONFIG",
    },
  ];

  const handleItemClick = (id: string, _legacyId: string) => {
    mcuAudio.playHudChirp(1900);
    onSelectModule(id);
    // Also pass legacy ID if handler expects it
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <nav
      className={`holo-deck-card left-deck-nav ${isMobileDrawer ? "mobile-drawer-view" : ""}`}
      aria-label="System Navigation Menu"
    >
      {/* HUD Corner Brackets */}
      <span className="hud-corner top-left" aria-hidden="true" />
      <span className="hud-corner top-right" aria-hidden="true" />
      <span className="hud-corner bottom-left" aria-hidden="true" />
      <span className="hud-corner bottom-right" aria-hidden="true" />

      {/* Navigation Header */}
      <div className="deck-card-header">
        <div className="header-title-row">
          <div className="compact-animated-logo" aria-hidden="true">
            <span className="logo-ring outer" />
            <span className="logo-ring inner" />
            <span className="logo-letter">T</span>
          </div>
          <div className="header-titles">
            <h2 className="deck-card-title">TEJVION</h2>
            <span className="deck-card-subtitle">AI COMMAND MATRIX</span>
          </div>
        </div>

        {isMobileDrawer && onCloseMobile && (
          <button
            type="button"
            className="mobile-close-btn"
            onClick={onCloseMobile}
            title="Close navigation drawer"
            aria-label="Close menu"
          >
            <CrossIcon size={16} />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <div className="deck-module-list" role="list">
        {navItems.map((item) => {
          const isSelected =
            activeModule === item.id ||
            activeModule === item.legacyId ||
            (item.id === "home" && (activeModule === "CORE" || activeModule === "home"));
          const ItemIcon = item.Icon;

          return (
            <button
              key={item.id}
              role="listitem"
              type="button"
              className={`deck-module-btn ${isSelected ? "active" : ""}`}
              onClick={() => handleItemClick(item.id, item.legacyId)}
              aria-current={isSelected ? "page" : undefined}
            >
              <div className="mod-left">
                <span className="mod-icon" aria-hidden="true">
                  <ItemIcon size={16} />
                </span>
                <div className="mod-info">
                  <span className="mod-name">{item.name}</span>
                  <span className="mod-tag">{item.desc}</span>
                </div>
              </div>
              <div className="mod-right">
                <span className={`mod-badge ${isSelected ? "active-glow" : ""}`}>
                  {item.badge}
                </span>
                <span className="mod-arrow" aria-hidden="true">
                  <ArrowRightIcon size={12} />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer System Status */}
      <div className="nav-footer-status">
        <span className="sys-status-indicator online" />
        <span className="sys-status-label">ALL PROTOCOLS NOMINAL</span>
      </div>
    </nav>
  );
}

export default CommandDeckNav;
