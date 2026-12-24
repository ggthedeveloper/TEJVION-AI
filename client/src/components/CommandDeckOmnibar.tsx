import React, { useEffect, useRef, useState } from "react";
import {
  MicIcon,
  ArrowRightIcon,
  CodeIcon,
  GlobeIcon,
  TerminalIcon,
  NotesIcon,
  GithubIcon,
  MusicIcon,
  PlayIcon,
  MailIcon,
  PlusIcon,
  CrossIcon,
} from "./Icons.js";
import { mcuAudio } from "../audio/mcuAudio.js";

interface CommandDeckOmnibarProps {
  onStartVoice?: () => void;
  onSubmitPrompt?: (prompt: string) => void;
  onLaunchApp?: (appName: string) => void;
  isListening?: boolean;
  isHandsFree?: boolean;
  isContinuous?: boolean;
}

export function CommandDeckOmnibar({
  onStartVoice,
  onSubmitPrompt,
  onLaunchApp,
  isListening = false,
  isHandsFree = false,
  isContinuous = false,
}: CommandDeckOmnibarProps) {
  const [prompt, setPrompt] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim() && onSubmitPrompt) {
      mcuAudio.playHudChirp(2200);
      onSubmitPrompt(prompt.trim());
      setPrompt("");
    }
  };

  const handleClear = () => {
    setPrompt("");
    mcuAudio.playHudChirp(1400);
  };

  const handleAppClick = (appName: string) => {
    mcuAudio.playHudChirp(1900);
    onLaunchApp?.(appName);
  };

  const apps = [
    { id: "vscode", name: "VS Code", Icon: CodeIcon, color: "#38bdf8" },
    { id: "chrome", name: "Chrome", Icon: GlobeIcon, color: "#60a5fa" },
    { id: "terminal", name: "Terminal", Icon: TerminalIcon, color: "#4ade80" },
    { id: "notion", name: "Notion", Icon: NotesIcon, color: "#e2e8f0" },
    { id: "github", name: "GitHub", Icon: GithubIcon, color: "#cbd5e1" },
    { id: "spotify", name: "Spotify", Icon: MusicIcon, color: "#22c55e" },
    { id: "youtube", name: "YouTube", Icon: PlayIcon, color: "#f87171" },
    { id: "gmail", name: "Gmail", Icon: MailIcon, color: "#fb923c" },
    { id: "add", name: "Add App", Icon: PlusIcon, color: "#38bdf8" },
  ];

  return (
    <div className="deck-bottom-controller" aria-label="Command Deck Controller">
      {/* FLOATING CAPSULE OMNIBAR */}
      <form className="deck-omnibar-capsule" onSubmit={handleSubmit}>
        <div className="omnibar-glow-halo" aria-hidden="true" />

        {/* Microphone Action Trigger Button */}
        <button
          type="button"
          className={`omnibar-mic-btn ${isListening ? "listening-pulse" : ""} ${
            isHandsFree ? "hands-free-ready" : ""
          } ${isContinuous ? "continuous-active" : ""}`}
          onClick={onStartVoice}
          title={
            isListening
              ? "Listening actively... Speak your command"
              : isHandsFree
              ? 'Hands-Free AUTO Mode active (Say "Hey TEJ" or click to speak)'
              : "Activate Voice Command"
          }
          aria-label="Activate voice command"
        >
          <span className="mic-outer-ring" aria-hidden="true" />
          <span className="mic-icon" aria-hidden="true">
            <MicIcon size={18} />
          </span>
          {isHandsFree && !isListening && (
            <span className="mic-bolt-badge" title='Say "Hey TEJ" to activate'>⚡</span>
          )}
        </button>

        {/* Omnibar Input */}
        <div className="omnibar-input-container">
          <input
            ref={inputRef}
            type="text"
            className="omnibar-input-field"
            placeholder="Tell me, how can I help you today? (⌘K)"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            aria-label="Ask TEJVION AI"
          />
          {prompt.trim().length > 0 && (
            <button
              type="button"
              className="omnibar-clear-btn"
              onClick={handleClear}
              title="Clear input"
              aria-label="Clear input text"
            >
              <CrossIcon size={13} />
            </button>
          )}
        </div>

        {/* Action Button & Shortcut Hint */}
        <div className="omnibar-action-group">
          {prompt.trim().length > 0 ? (
            <button
              type="submit"
              className="omnibar-send-btn active"
              title="Send Command (Enter)"
              aria-label="Submit command"
            >
              <span className="send-arrow" aria-hidden="true">
                <ArrowRightIcon size={16} />
              </span>
            </button>
          ) : (
            <span className="omnibar-shortcut-hint" aria-hidden="true">
              <kbd className="cmd-kbd">⌘K</kbd>
            </span>
          )}
        </div>
      </form>

      {/* QUICK LAUNCH APP DOCK */}
      <div className="deck-app-launcher-dock">
        <div className="launcher-glass-shelf">
          {apps.map((app) => {
            const AppIcon = app.Icon;
            return (
              <button
                key={app.id}
                type="button"
                className="launcher-dock-item"
                onClick={() => handleAppClick(app.name)}
                title={app.name}
              >
                <div className="dock-icon-box" style={{ borderColor: `${app.color}33` }}>
                  <span className="dock-item-icon" style={{ color: app.color }}>
                    <AppIcon size={18} />
                  </span>
                </div>
                <span className="dock-item-tooltip">{app.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default CommandDeckOmnibar;
