import React from "react";
import type { ConversationTurn } from "../voice/agentChatEngine.js";
import { mcuAudio } from "../audio/mcuAudio.js";
import { WaveformIcon, StopIcon, KeyIcon, GlobeIcon, ArrowRightIcon } from "./Icons.js";

export type AgentLiveState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "streaming"
  | "tool_execution"
  | "error";

export interface LiveDialogueStreamProps {
  turns: ConversationTurn[];
  agentState: AgentLiveState;
  audioLevel: number;
  userTitle: string;
  onInterrupt?: () => void;
  onClearHistory?: () => void;
  onOpenSettings?: () => void;
  onToggleContinuous?: () => void;
  isContinuous?: boolean;
  onToggleHandsFree?: () => void;
  isHandsFree?: boolean;
  onActivateLiveTalk?: () => void;
  onQuickPrompt?: (prompt: string) => void;
}

export function LiveDialogueStream({
  turns,
  agentState,
  audioLevel,
  userTitle,
  onInterrupt,
  onClearHistory,
  onOpenSettings,
  onToggleContinuous,
  isContinuous = false,
  onToggleHandsFree,
  isHandsFree = false,
  onActivateLiveTalk,
  onQuickPrompt,
}: LiveDialogueStreamProps) {
  const latestTurn = turns.length > 0 ? turns[turns.length - 1] : null;

  // Calculate heights for 20 equalizer frequency bars driven by audioLevel
  const barCount = 20;
  const bars = Array.from({ length: barCount }).map((_, i) => {
    if (agentState === "idle") {
      // Gentle holographic breathing wave when idle
      return 5 + Math.sin(i * 0.45) * 3;
    }
    const centerFactor = 1 - Math.abs(i - barCount / 2) / (barCount / 2);
    const dynamicLevel = audioLevel * 100 * centerFactor;
    const jitter = Math.sin(Date.now() * 0.01 + i) * 6;
    return Math.max(6, Math.min(64, dynamicLevel * 0.85 + jitter + 10));
  });

  const handleLiveTalkClick = () => {
    if (onActivateLiveTalk) {
      onActivateLiveTalk();
    } else if (onToggleContinuous) {
      onToggleContinuous();
    }
  };

  return (
    <div className={`live-dialogue-stream-card state-${agentState}`} aria-live="polite">
      {/* Top Telemetry Header Row with Corner Controls */}
      <div className="stream-header-row">
        <div className="state-badge-cluster">
          <span
            className={`live-status-dot state-${agentState} ${
              isHandsFree && agentState === "idle" ? "hands-free-dot" : ""
            }`}
          />
          <span className="live-status-text">
            {agentState === "idle" && (
              isHandsFree
                ? '⚡ AUTO STANDBY // SAY "HEY TEJ" TO WAKE'
                : isContinuous
                ? "● LIVE TALK ACTIVE // LISTENING..."
                : `AGENT READY // ${userTitle.toUpperCase()}`
            )}
            {agentState === "listening" && "ACOUSTIC SENSORS CAPTURING SPEECH..."}
            {agentState === "thinking" && "QUANTUM NEURAL MATRIX PROCESSING..."}
            {agentState === "speaking" && "VOCAL MATRIX BROADCASTING..."}
            {agentState === "streaming" && "STREAMING NEURAL RESPONSE..."}
            {agentState === "tool_execution" && "EXECUTING SYSTEM OPERATION..."}
            {agentState === "error" && "PROVIDER ALERT // RECONNECTING..."}
          </span>
        </div>

        {/* High-Tech Corner Action Tools */}
        <div className="stream-action-tools">
          {/* LIVE TALK ACTIVATOR BUTTON */}
          <button
            type="button"
            className={`stream-mini-btn live-talk-btn ${isContinuous ? "continuous-on" : ""}`}
            onClick={handleLiveTalkClick}
            title={
              isContinuous
                ? "Live Talk active: Continuous hands-free dialogue"
                : "Click to ACTIVATE Live Talk conversation immediately"
            }
            aria-label={isContinuous ? "Live Talk active" : "Activate Live Talk conversation"}
          >
            <span className="btn-indicator-dot" />
            <span>{isContinuous ? "● LIVE TALK ON" : "○ LIVE TALK"}</span>
          </button>

          {/* HANDS-FREE AUTO MODE BUTTON */}
          {onToggleHandsFree && (
            <button
              type="button"
              className={`stream-mini-btn hands-free-btn ${isHandsFree ? "hands-free-on" : ""}`}
              onClick={onToggleHandsFree}
              title={
                isHandsFree
                  ? 'Hands-Free AUTO Mode ON: Say "Hey TEJ" to activate dialogue anytime'
                  : 'Click to enable Hands-Free AUTO Mode ("Hey TEJ" wake listener)'
              }
              aria-label={
                isHandsFree
                  ? 'Hands-Free Auto Mode ON: Say "Hey TEJ" to talk'
                  : "Enable Hands-Free Auto Mode"
              }
            >
              <span className="btn-indicator-bolt" aria-hidden="true">⚡</span>
              <span>{isHandsFree ? "AUTO: HEY TEJ" : "AUTO: OFF"}</span>
            </button>
          )}

          {/* MUTE / INTERRUPT SPEECH */}
          {agentState === "speaking" && onInterrupt && (
            <button
              type="button"
              className="stream-mini-btn interrupt-btn"
              onClick={() => {
                mcuAudio.playHudChirp(1200);
                onInterrupt();
              }}
              title="Mute / Interrupt Active Speech"
              aria-label="Mute or interrupt speech playback"
            >
              <StopIcon size={12} style={{ display: "inline-block", marginRight: "4px", verticalAlign: "middle" }} />
              <span>MUTE</span>
            </button>
          )}

          {/* AI ENGINE & KEY SETTINGS */}
          {onOpenSettings && (
            <button
              type="button"
              className="stream-mini-btn settings-btn"
              onClick={onOpenSettings}
              title="Configure API Key & Voice Persona"
              aria-label="Configure AI Key and Voice Settings"
            >
              <KeyIcon size={12} style={{ display: "inline-block", marginRight: "4px", verticalAlign: "middle" }} />
              <span>AI ENGINE</span>
            </button>
          )}

          {/* CLEAR HISTORY */}
          {turns.length > 0 && onClearHistory && (
            <button
              type="button"
              className="stream-mini-btn clear-btn"
              onClick={onClearHistory}
              title="Clear Dialogue Stream"
              aria-label="Clear dialogue stream"
            >
              <span>CLEAR</span>
            </button>
          )}
        </div>
      </div>

      {/* Audio Reactive Holographic Equalizer Spectrum */}
      <div className="audio-reactive-visualizer" aria-hidden="true">
        {bars.map((height, idx) => (
          <div
            key={idx}
            className="eq-bar"
            style={{
              height: `${height}px`,
              opacity: agentState === "idle" ? 0.35 : 0.95,
            }}
          />
        ))}
      </div>

      {/* Conversational Stream Body */}
      <div className="stream-body">
        {latestTurn ? (
          <div className="latest-turn-display animate-fade-in">
            <div className={`turn-bubble turn-${latestTurn.sender}`}>
              <div className="turn-meta">
                <span className="turn-sender">
                  {latestTurn.sender === "user" ? userTitle.toUpperCase() : "TEJVION"}
                </span>
                <span className="turn-time">{latestTurn.timestamp}</span>
                {latestTurn.provider && latestTurn.sender === "agent" && (
                  <span className="turn-provider-badge">{latestTurn.provider.toUpperCase()}</span>
                )}
              </div>
              <p className="turn-text">{latestTurn.text}</p>
              {latestTurn.linkUrl && (
                <div className="turn-action-row" style={{ marginTop: "10px" }}>
                  <a
                    href={latestTurn.linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="turn-action-link-pill"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "8px 16px",
                      background: "rgba(56, 189, 248, 0.15)",
                      border: "1px solid rgba(56, 189, 248, 0.5)",
                      borderRadius: "20px",
                      color: "#38bdf8",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      textDecoration: "none",
                      boxShadow: "0 0 15px rgba(56, 189, 248, 0.2)",
                    }}
                  >
                    <GlobeIcon size={14} />
                    <span>Open in New Tab</span>
                    <ArrowRightIcon size={14} />
                  </a>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="stream-placeholder">
            <div className="placeholder-top">
              <span className="placeholder-icon">
                <WaveformIcon size={18} />
              </span>
              <span className="placeholder-text">
                {isHandsFree ? (
                  <>
                    Hands-Free Auto Mode Active. Say <strong>"Hey TEJ"</strong> anytime to start speaking.
                  </>
                ) : (
                  <>
                    Click <strong>Live Talk</strong> or call <em>"Hey TEJ"</em> to begin conversation.
                  </>
                )}
              </span>
            </div>

            {/* Quick action suggestion chips */}
            <div className="quick-suggestions-row">
              {[
                { label: '⚡ "Hey TEJ, open Chrome"', prompt: "open Chrome" },
                { label: '📁 "Hey TEJ, open downloads"', prompt: "open downloads folder" },
                { label: '🎙️ "Hey TEJ, how are you?"', prompt: "how are you today" },
                { label: '🛡️ "System status"', prompt: "system status" },
              ].map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="quick-suggestion-chip"
                  onClick={() => onQuickPrompt?.(chip.prompt)}
                  title={`Run command: ${chip.prompt}`}
                >
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default LiveDialogueStream;
