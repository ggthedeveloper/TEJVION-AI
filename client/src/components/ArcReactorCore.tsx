import React, { useState, useEffect, useRef } from "react";
import { mcuAudio } from "../audio/mcuAudio.js";
import { JarvisHologram3D, type HologramAgentState } from "./JarvisHologram3D.js";

interface ArcReactorProps {
  onSelectNode?: (nodeId: string) => void;
  activeNode?: string | null;
  isOverdrive?: boolean;
  isWakeActive?: boolean;
  onWakeTej?: () => void;
  userTitle?: string;
  agentState?: HologramAgentState;
  audioLevel?: number;
}

export function ArcReactorCore({
  activeNode: _activeNode,
  onSelectNode: _onSelectNode,
  isOverdrive = false,
  isWakeActive = false,
  onWakeTej,
  userTitle = "Sir",
  agentState = "idle",
  audioLevel = 0,
}: ArcReactorProps) {
  const [centerViewMode, setCenterViewMode] = useState<"3d" | "2d">("3d");
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragRotation, setDragRotation] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [rippleActive, setRippleActive] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  // Trigger ripple when wake active
  useEffect(() => {
    if (isWakeActive) {
      setRippleActive(true);
      const timer = setTimeout(() => setRippleActive(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [isWakeActive]);

  // Pointer Drag-to-Rotate (Ultron 3D Gesture Interaction)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width - 0.5) * 16;
      const y = ((e.clientY - rect.top) / rect.height - 0.5) * -16;
      setTilt({ x: parseFloat(y.toFixed(2)), y: parseFloat(x.toFixed(2)) });
    } else {
      const deltaX = (e.clientX - dragStart.x) * 0.35;
      const deltaY = (dragStart.y - e.clientY) * 0.35;
      setDragRotation((prev) => ({
        x: Math.max(-35, Math.min(35, prev.x + deltaY)),
        y: Math.max(-45, Math.min(45, prev.y + deltaX)),
      }));
      setDragStart({ x: e.clientX, y: e.clientY });
    }
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const handlePointerLeave = () => {
    setIsDragging(false);
    setTilt({ x: 0, y: 0 });
  };

  const handleCenterTClick = () => {
    mcuAudio.playPowerPulse(isOverdrive);
    setRippleActive(true);
    setTimeout(() => setRippleActive(false), 1600);
    if (onWakeTej) {
      onWakeTej();
    }
  };

  return (
    <div
      ref={containerRef}
      className={`arc-reactor-nexus clean-hero-stage ${isOverdrive ? "overdrive-mode" : ""} ${isWakeActive ? "wake-active-mode" : ""}`}
      aria-label="TEJVION Holographic Arc Reactor"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {/* Subtle Mode Switcher Floater */}
      <div className="reactor-mode-pill">
        <button
          type="button"
          className={`mode-toggle-btn ${centerViewMode === "3d" ? "active" : ""}`}
          onClick={() => {
            setCenterViewMode("3d");
            mcuAudio.playHudChirp(2100);
          }}
          title="Switch to 3D J.A.R.V.I.S. Hologram"
        >
          3D HOLOGRAM
        </button>
        <button
          type="button"
          className={`mode-toggle-btn ${centerViewMode === "2d" ? "active" : ""}`}
          onClick={() => {
            setCenterViewMode("2d");
            mcuAudio.playHudChirp(1800);
          }}
          title="Switch to 2D Arc Reactor"
        >
          2D CORE
        </button>
      </div>

      {/* CENTER HOLOGRAPHIC HERO */}
      <div
        className="reactor-centerpiece"
        style={{
          transform: `perspective(1000px) rotateX(${tilt.x + dragRotation.x}deg) rotateY(${tilt.y + dragRotation.y}deg)`,
          transition: isDragging ? "none" : "transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
          cursor: isDragging ? "grabbing" : "grab",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {/* Ripple Wave on Wake/Click */}
        {rippleActive && (
          <div className="arc-energy-ripple" aria-hidden="true" />
        )}

        {/* 3D Three.js J.A.R.V.I.S. Hologram OR 2D SVG Arc Reactor */}
        {centerViewMode === "3d" ? (
          <div className="reactor-3d-wrapper">
            <JarvisHologram3D
              state={agentState}
              audioLevel={audioLevel}
              isOverdrive={isOverdrive}
              onWakeTej={onWakeTej}
              userTitle={userTitle}
            />
          </div>
        ) : (
          <div className="reactor-svg-wrapper">
            <svg viewBox="0 0 500 500" className="reactor-svg" aria-hidden="true">
              <defs>
                <filter id="reactorCyanGlow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="6" result="blur1" />
                  <feGaussianBlur stdDeviation="14" result="blur2" />
                  <feMerge>
                    <feMergeNode in="blur2" />
                    <feMergeNode in="blur1" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <linearGradient id="chromeGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="35%" stopColor="#cbd5e1" />
                  <stop offset="65%" stopColor="#64748b" />
                  <stop offset="100%" stopColor="#334155" />
                </linearGradient>
              </defs>

              <circle cx="250" cy="250" r="170" fill="none" stroke="rgba(56, 189, 248, 0.2)" strokeWidth="1.5" />
              <circle cx="250" cy="250" r="130" fill="none" stroke="rgba(56, 189, 248, 0.35)" strokeWidth="2" strokeDasharray="8 6" />
              <circle cx="250" cy="250" r="90" fill="rgba(15, 23, 42, 0.85)" stroke="#38bdf8" strokeWidth="2" />

              {/* T Emblem Button */}
              <g
                className="arc-central-t"
                onClick={handleCenterTClick}
                style={{ cursor: "pointer" }}
              >
                <path
                  d="M 215 210 L 285 210 L 280 225 L 259 225 L 259 290 L 241 290 L 241 225 L 220 225 Z"
                  fill="url(#chromeGradient)"
                  stroke="#ffffff"
                  strokeWidth="0.8"
                />
                <circle cx="250" cy="250" r="3.5" fill="#38bdf8" />
              </g>
            </svg>
          </div>
        )}

        {/* Status Callout Below Sphere */}
        <div className="hologram-live-status-pill" onClick={handleCenterTClick}>
          <span className={`status-dot state-${agentState}`} />
          <span className="status-label">
            {agentState === "speaking"
              ? "VOCAL SYNTHESIS ACTIVE"
              : agentState === "listening"
              ? "ACOUSTIC SENSORS ACTIVE"
              : agentState === "thinking"
              ? "NEURAL COMPUTATION ACTIVE"
              : agentState === "streaming"
              ? "STREAMING RESPONSE..."
              : agentState === "tool_execution"
              ? "TOOL OPERATION IN PROGRESS"
              : agentState === "error"
              ? "PROVIDER RECONNECTING / ALERT"
              : `ONLINE // READY FOR ${userTitle.toUpperCase()}`}
          </span>
        </div>
      </div>
    </div>
  );
}

export default ArcReactorCore;
