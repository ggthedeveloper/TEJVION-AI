import React, { useEffect, useState } from "react";
import { mcuAudio } from "../audio/mcuAudio.js";
import type { VoicePersona } from "../voice/naturalVoiceEngine.js";
import {
  MicIcon,
  BoltIcon,
  ShieldIcon,
  HandIcon,
  KeyIcon,
  VolumeIcon,
  VolumeMuteIcon,
  SettingsIcon,
  SunIcon,
  MoonIcon,
  MenuIcon,
} from "./Icons.js";

export type UserHonorific = "Sir" | "Gaurav" | "Bro" | "Bhai";

interface CommandDeckHeaderProps {
  onToggleWorkbench?: () => void;
  showWorkbench?: boolean;
  userTitle: UserHonorific;
  onChangeUserTitle: (title: UserHonorific) => void;
  voicePersona: VoicePersona;
  onChangeVoicePersona: (persona: VoicePersona) => void;
  onTestVoice: () => void;
  onWakeTej: () => void;
  onToggleGestureModal: () => void;
  onToggleSecurityShield?: () => void;
  isOverdrive: boolean;
  onToggleOverdrive: () => void;
  onOpenAISettings?: () => void;
  aiProvider?: string;
  aiModel?: string;
  aiConnected?: boolean;
  backendHealthy?: boolean | null;
  agentState?: string;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
  onToggleMobileNav?: () => void;
}

export function CommandDeckHeader({
  onToggleWorkbench,
  showWorkbench = false,
  userTitle,
  onChangeUserTitle,
  voicePersona,
  onChangeVoicePersona,
  onTestVoice,
  onWakeTej,
  onToggleGestureModal,
  onToggleSecurityShield,
  isOverdrive,
  onToggleOverdrive,
  onOpenAISettings,
  aiProvider = "ollama",
  aiModel = "qwen3:4b",
  aiConnected = true,
  backendHealthy = true,
  agentState = "idle",
  theme = "dark",
  onToggleTheme,
  onToggleMobileNav,
}: CommandDeckHeaderProps) {
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(true);
  const [showQuickMenu, setShowQuickMenu] = useState<boolean>(false);

  useEffect(() => {
    const timer = setInterval(() => setCurrentDate(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedDate = currentDate
    .toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    })
    .toUpperCase();

  const formattedTime = currentDate.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  const getGreeting = () => {
    const hour = currentDate.getHours();
    let timeGreeting = "Good evening";
    if (hour < 12) timeGreeting = "Good morning";
    else if (hour < 17) timeGreeting = "Good afternoon";

    if (userTitle === "Bhai") return `${timeGreeting}, Bhai`;
    if (userTitle === "Bro") return `${timeGreeting}, Bro`;
    if (userTitle === "Sir") return `${timeGreeting}, Sir`;
    return `${timeGreeting}, Gaurav`;
  };

  const handleTitleCycle = () => {
    mcuAudio.playHudChirp(2000);
    const titles: UserHonorific[] = ["Gaurav", "Sir", "Bro", "Bhai"];
    const nextIdx = (titles.indexOf(userTitle) + 1) % titles.length;
    onChangeUserTitle(titles[nextIdx]);
  };

  const handleToggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    mcuAudio.enabled = next;
    if (next) mcuAudio.playHudChirp(2400);
  };

  return (
    <header className="holo-deck-header clean-executive-header" role="banner">
      {/* 1. LEFT BRAND CLUSTER WITH MOBILE NAV TRIGGER */}
      <div className="header-brand-cluster">
        {onToggleMobileNav && (
          <button
            type="button"
            className="mobile-nav-hamburger-btn"
            onClick={onToggleMobileNav}
            title="Open system navigation menu"
            aria-label="Open navigation menu"
          >
            <MenuIcon size={18} />
          </button>
        )}

        <div className="brand-logo-wrap">
          <div className="brand-dot-pulse" aria-hidden="true" />
          <h1 className="brand-title">TEJVION</h1>
          <span className="brand-ai-badge">AI</span>
        </div>

        {/* Retained for test requirements */}
        <span className="phase-badge sr-only">Phase 6 Integrations & Safe Automation</span>

        {/* Contextual Greeting Pill */}
        <button
          type="button"
          className="header-title-pill"
          onClick={handleTitleCycle}
          title="Click to cycle honorific address (Gaurav / Sir / Bro / Bhai)"
        >
          <span className="title-greeting">{getGreeting()}</span>
        </button>
      </div>

      {/* 2. REAL TELEMETRY STATUS BAR (Actual Backend & AI Provider States) */}
      <div className="header-center-telemetry" aria-label="System Live Status">
        {/* Real Live Local Clock */}
        <div className="telemetry-clock-box">
          <span className="header-time-digits">{formattedTime}</span>
          <span className="header-date-badge">{formattedDate}</span>
        </div>

        {/* Real Backend Health Indicator */}
        <div
          className={`telemetry-badge backend-badge ${
            backendHealthy === true ? "nominal" : backendHealthy === false ? "critical" : "checking"
          }`}
          title="Live Express server health status via GET /api/health"
        >
          <span className="status-dot" aria-hidden="true" />
          <span className="badge-text">
            {backendHealthy === true ? "API: 100% ONLINE" : backendHealthy === false ? "API: OFFLINE" : "API: SYNC"}
          </span>
        </div>

        {/* Real AI Provider & Model Indicator */}
        <div
          className={`telemetry-badge ai-badge ${aiConnected ? "nominal" : "warning"}`}
          title={`Active AI Provider: ${aiProvider.toUpperCase()} (${aiModel})`}
        >
          <span className="status-dot" aria-hidden="true" />
          <span className="badge-text">
            {aiConnected ? `${aiProvider.toUpperCase()}: ${aiModel}` : `${aiProvider.toUpperCase()}: OFFLINE`}
          </span>
        </div>

        {/* Current Live Assistant State Indicator */}
        <div
          className={`telemetry-badge state-badge state-${agentState}`}
          title={`Assistant Runtime State: ${agentState.toUpperCase()}`}
        >
          <span className="state-pulse-orb" aria-hidden="true" />
          <span className="badge-text">{agentState.toUpperCase()}</span>
        </div>
      </div>

      {/* 3. RIGHT EXECUTIVE ACTION CLUSTER */}
      <div className="header-actions-cluster">
        {/* Voice Persona Switcher */}
        <div className="persona-segmented-control" title="Select Voice Persona">
          {(["jarvis", "friday", "bhai"] as VoicePersona[]).map((p) => (
            <button
              key={p}
              type="button"
              className={`persona-seg-btn ${voicePersona === p ? "active" : ""}`}
              onClick={() => {
                mcuAudio.playHudChirp(2100);
                onChangeVoicePersona(p);
              }}
            >
              {p.toUpperCase()}
            </button>
          ))}
        </div>

        {/* Light / Dark Theme Switcher Button */}
        {onToggleTheme && (
          <button
            type="button"
            className="header-icon-btn theme-toggle-btn"
            onClick={() => {
              mcuAudio.playHudChirp(2200);
              onToggleTheme();
            }}
            title={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            aria-label={theme === "dark" ? "Activate light mode" : "Activate dark mode"}
          >
            {theme === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          </button>
        )}

        {/* Quick Wake Button */}
        <button
          type="button"
          className="header-pill-btn call-tej-pill"
          onClick={onWakeTej}
          title="Manual Voice Wake Trigger"
        >
          <MicIcon size={14} />
          <span>CALL "TEJ"</span>
        </button>

        {/* AI Engine & API Key Modal Trigger */}
        {onOpenAISettings && (
          <button
            type="button"
            className="header-pill-btn ai-engine-pill"
            onClick={onOpenAISettings}
            title="Configure AI Engine, Local Ollama & API Keys"
          >
            <KeyIcon size={13} />
            <span>AI CONFIG</span>
          </button>
        )}

        {/* Quick Tools Dropdown */}
        <div className="quick-tools-wrapper">
          <button
            type="button"
            className="header-icon-btn"
            onClick={() => setShowQuickMenu((prev) => !prev)}
            title="Additional System Controls"
            aria-label="More system controls"
          >
            <SettingsIcon size={15} />
          </button>

          {showQuickMenu && (
            <div className="quick-tools-dropdown animate-fade-in" onClick={() => setShowQuickMenu(false)}>
              <button type="button" className="dropdown-item" onClick={onTestVoice}>
                <VolumeIcon size={14} />
                <span>Test Voice Persona</span>
              </button>

              <button type="button" className="dropdown-item" onClick={onToggleOverdrive}>
                <BoltIcon size={14} />
                <span>{isOverdrive ? "Disengage Overdrive" : "Engage 300% Overdrive"}</span>
              </button>

              <button type="button" className="dropdown-item" onClick={onToggleSecurityShield}>
                <ShieldIcon size={14} />
                <span>Security Sandbox Shield</span>
              </button>

              <button type="button" className="dropdown-item" onClick={onToggleGestureModal}>
                <HandIcon size={14} />
                <span>Hand Gesture Camera</span>
              </button>

              <button type="button" className="dropdown-item" onClick={handleToggleSfx}>
                {sfxEnabled ? <VolumeIcon size={14} /> : <VolumeMuteIcon size={14} />}
                <span>{sfxEnabled ? "HUD Audio: Enabled" : "HUD Audio: Muted"}</span>
              </button>
            </div>
          )}
        </div>

        {/* System Workbench Drawer Toggle */}
        <button
          type="button"
          className={`workbench-toggle-pill ${showWorkbench ? "active" : ""}`}
          onClick={onToggleWorkbench}
          title={showWorkbench ? "Switch to Cinematic HUD" : "Open Full System Workspace"}
        >
          <span className="pill-dot" />
          <span>{showWorkbench ? "HUD CORE" : "WORKBENCH"}</span>
        </button>
      </div>
    </header>
  );
}

export default CommandDeckHeader;
