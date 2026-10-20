import React, { useEffect, useState } from "react";
import { HolographicGlobe } from "./HolographicGlobe.js";
import { mcuAudio } from "../audio/mcuAudio.js";
import type { VoicePersona } from "../voice/naturalVoiceEngine.js";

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
}: CommandDeckHeaderProps) {
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(true);

  useEffect(() => {
    const timer = setInterval(() => setCurrentDate(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedDate = currentDate.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).toUpperCase();

  const formattedTime = currentDate.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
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

  const handleTitleSelect = (t: UserHonorific) => {
    mcuAudio.playHudChirp(2000);
    onChangeUserTitle(t);
  };

  const handleToggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    mcuAudio.enabled = next;
    if (next) mcuAudio.playHudChirp(2400);
  };

  return (
    <header className="holo-deck-header" role="banner">
      {/* TOP LEFT: DATE, TIME, TITLE SELECTOR & GREETING */}
      <div className="header-widget top-left-widget">
        <div className="time-date-container">
          <span className="live-date-badge">{formattedDate}</span>
          <span className="live-clock-digits">{formattedTime}</span>
          <div className="greeting-row">
            <span className="user-greeting-text">{getGreeting()}</span>
            {/* Title Selector Pills */}
            <div className="title-selector-pills" title="Select how TEJVION addresses you">
              {(["Gaurav", "Sir", "Bro", "Bhai"] as UserHonorific[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`title-pill-btn ${userTitle === t ? "active" : ""}`}
                  onClick={() => handleTitleSelect(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* TOP CENTER: BRAND IDENTITY, PHASE 6 BADGE, MOTTO & WEATHER */}
      <div className="header-widget top-center-widget">
        <div className="center-brand-group">
          <div className="brand-h1-row">
            <span className="brand-holo-crest" aria-hidden="true">◆</span>
            <h1 className="brand-title-holo">TEJVION</h1>
            <span className="brand-ai-badge">AI</span>
          </div>
          <span className="phase-badge">Phase 6 Integrations & Safe Automation</span>
          <p className="brand-sub-motto">INSPIRED BY BRILLIANCE. BUILT FOR THE FUTURE.</p>
        </div>

        {/* WEATHER SUB-PILL */}
        <div className="weather-holo-pill" title="Live Meteorological Telemetry">
          <span className="weather-icon" aria-hidden="true">☀️</span>
          <span className="weather-location">New Delhi, India</span>
          <span className="weather-divider">|</span>
          <span className="weather-temp">32°C Clear Sky</span>
        </div>
      </div>

      {/* TOP RIGHT: MCU CONTROLS & HOLOGRAPHIC GLOBE */}
      <div className="header-widget top-right-widget">
        <div className="header-controls-row">
          {/* Top Controls: Voice Wake & Test Voice */}
          <div className="header-top-action-row">
            <div className="voice-persona-selector-pills" title="Natural Voice Persona Profile">
              {(["jarvis", "friday", "edith", "bhai"] as VoicePersona[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`voice-persona-pill ${voicePersona === p ? "active" : ""}`}
                  onClick={() => {
                    mcuAudio.playHudChirp(2100);
                    onChangeVoicePersona(p);
                  }}
                  title={`Switch voice to ${p.toUpperCase()} persona`}
                >
                  {p.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="mcu-mini-btn test-voice-btn"
              onClick={onTestVoice}
              title="Test Voice Speech Synthesis"
            >
              <span>🎧 TEST VOICE</span>
            </button>

            {/* Quick Call "Tej" Wake Button */}
            <button
              type="button"
              className="mcu-action-pill call-tej-btn"
              onClick={onWakeTej}
              title="Call Tej (Voice Wake Trigger)"
            >
              <span className="btn-glow-pip" />
              <span>🎙️ CALL "TEJ"</span>
            </button>
          </div>

          {/* Overdrive & Gesture controls */}
          <div className="mcu-button-cluster">
            <button
              type="button"
              className={`mcu-mini-btn ${isOverdrive ? "overdrive-engaged" : ""}`}
              onClick={onToggleOverdrive}
              title={isOverdrive ? "Disengage Overdrive" : "Engage 300% Arc Overdrive"}
            >
              <span>⚡ {isOverdrive ? "OVERDRIVE ON" : "OVERDRIVE"}</span>
            </button>

            <button
              type="button"
              className="mcu-mini-btn"
              onClick={onToggleSecurityShield}
              title="OpenJarvis Local Security and Sandbox Shield"
            >
              <span>🛡️ SECURITY</span>
            </button>

            <button
              type="button"
              className="mcu-mini-btn"
              onClick={onToggleGestureModal}
              title="Open MCU Hand Gesture Tracker"
            >
              <span>🖐️ GESTURES</span>
            </button>

            <button
              type="button"
              className={`mcu-mini-btn ${sfxEnabled ? "sfx-on" : "sfx-off"}`}
              onClick={handleToggleSfx}
              title="Toggle HUD Sound Synthesizer"
            >
              <span>{sfxEnabled ? "🔊 SFX" : "🔇 MUTED"}</span>
            </button>

            <button
              type="button"
              className="view-mode-toggle-btn"
              onClick={onToggleWorkbench}
              title={showWorkbench ? "Switch to Cinematic HUD" : "Open System Workspace"}
            >
              <span className="toggle-indicator-dot" />
              <span>{showWorkbench ? "HUD DECK" : "WORKBENCH"}</span>
            </button>
          </div>
        </div>

        <HolographicGlobe />
      </div>
    </header>
  );
}

export default CommandDeckHeader;
