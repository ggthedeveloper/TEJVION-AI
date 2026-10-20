import React, { useState } from "react";

interface CommandDeckOmnibarProps {
  onStartVoice?: () => void;
  onSubmitPrompt?: (prompt: string) => void;
  onLaunchApp?: (appName: string) => void;
  isListening?: boolean;
}

export function CommandDeckOmnibar({
  onStartVoice,
  onSubmitPrompt,
  onLaunchApp,
  isListening = false,
}: CommandDeckOmnibarProps) {
  const [prompt, setPrompt] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim() && onSubmitPrompt) {
      onSubmitPrompt(prompt.trim());
      setPrompt("");
    }
  };

  const apps = [
    { id: "vscode", name: "VS Code", icon: "💻", color: "#007acc" },
    { id: "chrome", name: "Chrome", icon: "🌐", color: "#4285f4" },
    { id: "terminal", name: "Terminal", icon: "📟", color: "#4af626" },
    { id: "notion", name: "Notion", icon: "📝", color: "#ffffff" },
    { id: "github", name: "GitHub", icon: "🐙", color: "#f0f6fc" },
    { id: "spotify", name: "Spotify", icon: "🎵", color: "#1db954" },
    { id: "youtube", name: "YouTube", icon: "▶️", color: "#ff0000" },
    { id: "gmail", name: "Gmail", icon: "✉️", color: "#ea4335" },
    { id: "add", name: "Add App", icon: "➕", color: "#00f0ff" },
  ];

  return (
    <div className="deck-bottom-controller" aria-label="Command Deck Controller">
      {/* FLOATING CAPSULE OMNIBAR */}
      <form className="deck-omnibar-capsule" onSubmit={handleSubmit}>
        <div className="omnibar-glow-halo" aria-hidden="true" />

        {/* Microphone Action Trigger Button */}
        <button
          type="button"
          className={`omnibar-mic-btn ${isListening ? "listening-pulse" : ""}`}
          onClick={onStartVoice}
          title={isListening ? "Listening actively..." : "Activate Voice Command"}
          aria-label="Activate voice command"
        >
          <span className="mic-outer-ring" aria-hidden="true" />
          <span className="mic-icon" aria-hidden="true">🎙️</span>
        </button>

        {/* Omnibar Input */}
        <div className="omnibar-input-container">
          <input
            type="text"
            className="omnibar-input-field"
            placeholder="Tell me, how can I help you today?"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            aria-label="Ask TEJVION AI"
          />
        </div>

        {/* Action Button */}
        <button
          type="submit"
          className="omnibar-send-btn"
          title="Send Command"
          aria-label="Submit command"
        >
          <span className="send-arrow" aria-hidden="true">›</span>
        </button>
      </form>

      {/* QUICK LAUNCH APP DOCK */}
      <div className="deck-app-launcher-dock">
        <div className="launcher-glass-shelf">
          {apps.map((app) => (
            <button
              key={app.id}
              type="button"
              className="launcher-dock-item"
              onClick={() => onLaunchApp && onLaunchApp(app.name)}
              title={app.name}
            >
              <div className="dock-icon-box" style={{ borderColor: `${app.color}40` }}>
                <span className="dock-item-icon">{app.icon}</span>
              </div>
              <span className="dock-item-tooltip">{app.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default CommandDeckOmnibar;
