import React, { useState, useEffect, useRef } from "react";
import { mcuAudio } from "../audio/mcuAudio.js";

interface ArcReactorProps {
  onSelectNode?: (nodeId: string) => void;
  activeNode?: string | null;
  isOverdrive?: boolean;
  isWakeActive?: boolean;
  onWakeTej?: () => void;
  userTitle?: string;
}

export function ArcReactorCore({
  onSelectNode,
  activeNode,
  isOverdrive = false,
  isWakeActive = false,
  onWakeTej,
  userTitle = "Sir",
}: ArcReactorProps) {
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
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

  const leftNodes = [
    { id: "VISION", label: "VISION", subtitle: "Visual Engine", icon: "👁️" },
    { id: "VOICE", label: "VOICE", subtitle: "Acoustic AI", icon: "🎙️" },
    { id: "MEMORY", label: "MEMORY", subtitle: "Neural Recall", icon: "🧠" },
    { id: "AUTONOMY", label: "AUTONOMY", subtitle: "Safe Workflows", icon: "⚡" },
    { id: "INTEGRATION", label: "INTEGRATION", subtitle: "System Tools", icon: "🔗" },
    { id: "BEYOND", label: "BEYOND", subtitle: "Frontier Core", icon: "✨" },
  ];

  const rightCapabilities = [
    { id: "ANALYZE", label: "ANALYZE", desc: "Real-time stream parser" },
    { id: "REASON", label: "REASON", desc: "Multi-step logic chain" },
    { id: "PLAN", label: "PLAN", desc: "Goal decomposition" },
    { id: "EXECUTE", label: "EXECUTE", desc: "Deterministic runtime" },
    { id: "LEARN", label: "LEARN", desc: "Contextual adaptation" },
    { id: "ASSIST", label: "ASSIST", desc: "Human-in-the-loop pairing" },
  ];

  const handleNodeClick = (id: string) => {
    mcuAudio.playHudChirp(1900);
    if (onSelectNode) {
      onSelectNode(id);
    }
  };

  const handleZoom = (delta: number) => {
    setZoomLevel((prev) => {
      const next = Math.min(Math.max(prev + delta, 0.7), 1.6);
      mcuAudio.playZoomWhoosh(delta > 0);
      return parseFloat(next.toFixed(2));
    });
  };

  const resetZoom = () => {
    setZoomLevel(1.0);
    setDragRotation({ x: 0, y: 0 });
    mcuAudio.playHudChirp(1400);
  };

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

  const primaryGlow = isOverdrive ? "#ff9500" : "#00f0ff";
  const secondaryGlow = isOverdrive ? "#ff3b30" : "#0088ff";

  return (
    <div
      ref={containerRef}
      className={`arc-reactor-nexus ${isOverdrive ? "overdrive-mode" : ""} ${isWakeActive ? "wake-active-mode" : ""}`}
      aria-label="TEJVION Holographic Arc Reactor"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {/* Zoom Controls HUD Floater */}
      <div className="reactor-zoom-controls">
        <button
          type="button"
          className="zoom-btn"
          onClick={() => handleZoom(0.15)}
          title="Zoom In 'T' Emblem"
          aria-label="Zoom in Arc Reactor"
        >
          +
        </button>
        <span className="zoom-indicator">{Math.round(zoomLevel * 100)}%</span>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => handleZoom(-0.15)}
          title="Zoom Out 'T' Emblem"
          aria-label="Zoom out Arc Reactor"
        >
          −
        </button>
        {zoomLevel !== 1.0 && (
          <button
            type="button"
            className="zoom-reset-btn"
            onClick={resetZoom}
            title="Reset Zoom"
          >
            ↺
          </button>
        )}
      </div>

      {/* LEFT CONNECTED HUD BRANCH NODES */}
      <div className="nexus-nodes-left">
        {leftNodes.map((node) => {
          const isActive = activeNode === node.id;
          const isHovered = hoveredNode === node.id;
          return (
            <button
              key={node.id}
              type="button"
              className={`holo-node-pill left-pill ${isActive ? "active" : ""} ${isHovered ? "hovered" : ""}`}
              onClick={() => handleNodeClick(node.id)}
              onMouseEnter={() => {
                setHoveredNode(node.id);
                mcuAudio.playHudChirp(2600);
              }}
              onMouseLeave={() => setHoveredNode(null)}
              title={`Switch to ${node.label} capability`}
            >
              <span className="node-bracket left-bracket" aria-hidden="true" />
              <span className="node-icon" aria-hidden="true">{node.icon}</span>
              <div className="node-text">
                <span className="node-label">{node.label}</span>
                <span className="node-sub">{node.subtitle}</span>
              </div>
              <span className="node-connector-line" aria-hidden="true" />
              <span className="node-glow-pip" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {/* CENTER HOLOGRAPHIC ARC REACTOR */}
      <div
        className="reactor-centerpiece"
        style={{
          transform: `perspective(1000px) rotateX(${tilt.x + dragRotation.x}deg) rotateY(${tilt.y + dragRotation.y}deg)`,
          transition: isDragging ? "none" : "transform 0.18s ease-out",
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

        {/* SVG Holographic Rings & Chrome 3D Emblem */}
        <div
          className="reactor-svg-wrapper"
          style={{
            transform: `scale(${zoomLevel})`,
            transition: "transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)",
          }}
        >
          <svg viewBox="0 0 500 500" className="reactor-svg" aria-hidden="true">
            <defs>
              {/* Glow filters */}
              <filter id="reactorCyanGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="6" result="blur1" />
                <feGaussianBlur stdDeviation="14" result="blur2" />
                <feMerge>
                  <feMergeNode in="blur2" />
                  <feMergeNode in="blur1" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <filter id="intenseBlueGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="18" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              {/* Radial Gradients */}
              <radialGradient id="arcCoreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                <stop offset="25%" stopColor={primaryGlow} stopOpacity="0.8" />
                <stop offset="60%" stopColor={secondaryGlow} stopOpacity="0.35" />
                <stop offset="100%" stopColor="#001133" stopOpacity="0" />
              </radialGradient>

              {/* Chrome 3D Metallic Gradient */}
              <linearGradient id="chromeGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="20%" stopColor={isOverdrive ? "#ffe5cc" : "#dce8f5"} />
                <stop offset="45%" stopColor={isOverdrive ? "#f59e0b" : "#7a95b8"} />
                <stop offset="50%" stopColor={isOverdrive ? "#b45309" : "#304868"} />
                <stop offset="55%" stopColor={isOverdrive ? "#fde68a" : "#a3c4e8"} />
                <stop offset="80%" stopColor="#ffffff" />
                <stop offset="100%" stopColor={isOverdrive ? "#d97706" : "#8ba4c4"} />
              </linearGradient>

              <linearGradient id="chromeBevel" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={primaryGlow} stopOpacity="0.9" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="0.4" />
                <stop offset="100%" stopColor={isOverdrive ? "#78350f" : "#002b66"} stopOpacity="0.8" />
              </linearGradient>
            </defs>

            {/* Outermost Data Compass Ring */}
            <circle
              cx="250"
              cy="250"
              r="230"
              fill="none"
              stroke={primaryGlow}
              strokeWidth="0.8"
              strokeDasharray="4 8 20 8"
              opacity="0.35"
              className={isOverdrive ? "spin-cw-fast" : "spin-cw-slow"}
            />

            {/* Cardinal Degree Markers */}
            <text x="250" y="32" textAnchor="middle" fill={primaryGlow} fontSize="9" letterSpacing="2" opacity="0.6">000° NORTH</text>
            <text x="470" y="254" textAnchor="end" fill={primaryGlow} fontSize="9" letterSpacing="2" opacity="0.6">090°</text>
            <text x="250" y="475" textAnchor="middle" fill={primaryGlow} fontSize="9" letterSpacing="2" opacity="0.6">180° SOUTH</text>
            <text x="30" y="254" textAnchor="start" fill={primaryGlow} fontSize="9" letterSpacing="2" opacity="0.6">270°</text>

            {/* Segmented Outer Arc HUD */}
            <circle
              cx="250"
              cy="250"
              r="205"
              fill="none"
              stroke={primaryGlow}
              strokeWidth="2.5"
              strokeDasharray="90 30 140 40 60 20"
              filter="url(#reactorCyanGlow)"
              className={isOverdrive ? "spin-ccw-fast" : "spin-ccw-medium"}
              opacity="0.85"
            />

            {/* Secondary Concentric Dotted Caliper Ring */}
            <circle
              cx="250"
              cy="250"
              r="178"
              fill="none"
              stroke={isOverdrive ? "#ffcc00" : "#00ffff"}
              strokeWidth="1.2"
              strokeDasharray="3 6"
              className={isOverdrive ? "spin-cw-fast" : "spin-cw-medium"}
              opacity="0.6"
            />

            {/* Radial Ticks Ring */}
            <g className="reactor-ticks" opacity="0.5">
              {Array.from({ length: 36 }).map((_, i) => (
                <line
                  key={i}
                  x1="250"
                  y1="90"
                  x2="250"
                  y2={i % 3 === 0 ? "80" : "85"}
                  stroke={primaryGlow}
                  strokeWidth={i % 3 === 0 ? "1.5" : "0.8"}
                  transform={`rotate(${i * 10} 250 250)`}
                />
              ))}
            </g>

            {/* Geometric Inner Hex Ring / Aperture */}
            <circle
              cx="250"
              cy="250"
              r="140"
              fill="none"
              stroke={secondaryGlow}
              strokeWidth="1"
              strokeDasharray="30 15 60 15"
              opacity="0.75"
              className="spin-cw-medium"
            />

            {/* Inner Glowing Reactor Well */}
            <circle cx="250" cy="250" r="115" fill="url(#arcCoreGlow)" filter="url(#intenseBlueGlow)" />
            <circle
              cx="250"
              cy="250"
              r="115"
              fill="none"
              stroke={primaryGlow}
              strokeWidth="2"
              filter="url(#reactorCyanGlow)"
              className="pulse-glow"
            />

            {/* High-tech Reactor Arc Blades */}
            <g className={isOverdrive ? "spin-ccw-fast" : "spin-ccw-medium"} opacity="0.85">
              <path
                d="M 250 155 A 95 95 0 0 1 345 250"
                fill="none"
                stroke="#ffffff"
                strokeWidth="3.5"
                strokeLinecap="round"
                filter="url(#reactorCyanGlow)"
              />
              <path
                d="M 250 345 A 95 95 0 0 1 155 250"
                fill="none"
                stroke={primaryGlow}
                strokeWidth="3.5"
                strokeLinecap="round"
                filter="url(#reactorCyanGlow)"
              />
            </g>

            {/* Audio-Reactive Energy Particle Orbit Ring (Ultron-inspired) */}
            <g className={isWakeActive ? "spin-cw-fast" : "spin-cw-medium"} opacity={isWakeActive ? "1" : "0.6"}>
              {Array.from({ length: 16 }).map((_, i) => {
                const angle = (i * 22.5 * Math.PI) / 180;
                return (
                  <circle
                    key={i}
                    cx={250 + Math.cos(angle) * (isWakeActive ? 155 : 150)}
                    cy={250 + Math.sin(angle) * (isWakeActive ? 155 : 150)}
                    r={isWakeActive ? (i % 2 === 0 ? "3.5" : "2") : (i % 2 === 0 ? "2.5" : "1.2")}
                    fill={i % 2 === 0 ? "#ffffff" : primaryGlow}
                    filter="url(#reactorCyanGlow)"
                  />
                );
              })}
            </g>

            {/* Central Holographic Sphere Backlight */}
            <circle cx="250" cy="250" r="65" fill="#001833" stroke={primaryGlow} strokeWidth="1.5" />
            <circle cx="250" cy="250" r="58" fill="url(#arcCoreGlow)" />

            {/* ======================================================== */}
            {/* 3D METALLIC CHROME "T" EMBLEM (TEJVION HOLOGRAPHIC LOGO) */}
            {/* Clickable & Animated */}
            {/* ======================================================== */}
            <g
              className={`chrome-t-emblem ${isWakeActive ? "t-wake-pulse" : ""}`}
              filter="url(#reactorCyanGlow)"
              onClick={handleCenterTClick}
              style={{ cursor: "pointer" }}
            >
              {/* Outer Glow Halo for the T */}
              <path
                d="M 210 205 L 290 205 L 285 228 L 262 228 L 262 295 L 238 295 L 238 228 L 215 228 Z"
                fill={primaryGlow}
                opacity="0.5"
                filter="url(#intenseBlueGlow)"
              />

              {/* Base 3D Chrome Bevel */}
              <path
                d="M 212 207 L 288 207 L 283 227 L 261 227 L 261 293 L 239 293 L 239 227 L 217 227 Z"
                fill="url(#chromeBevel)"
              />

              {/* Main Chrome Polished Face */}
              <path
                d="M 215 210 L 285 210 L 280 225 L 259 225 L 259 290 L 241 290 L 241 225 L 220 225 Z"
                fill="url(#chromeGradient)"
                stroke="#ffffff"
                strokeWidth="0.8"
              />

              {/* Internal Energy Slit / Core Light */}
              <line x1="250" y1="214" x2="250" y2="284" stroke={isOverdrive ? "#ffffff" : "#00ffff"} strokeWidth="2.2" filter="url(#reactorCyanGlow)" />
              <line x1="225" y1="215" x2="275" y2="215" stroke="#ffffff" strokeWidth="1.2" opacity="0.9" />

              {/* Central Energy Spark */}
              <circle cx="250" cy="250" r="3.5" fill="#ffffff" filter="url(#intenseBlueGlow)" />
            </g>
          </svg>
        </div>

        {/* Emitter Pedestal Base & Conical Light Beam */}
        <div className="emitter-pedestal">
          <div className="emitter-beam-cone" aria-hidden="true" />
          <div className="emitter-base-disc" aria-hidden="true">
            <div className="disc-ring-outer" />
            <div className="disc-ring-inner" />
            <div className="disc-glow-core" />
          </div>
          <div className="emitter-label">
            <span className="emitter-status-pip" />
            <span>
              {isOverdrive
                ? "ARC.OVERDRIVE // 300% POWER"
                : `HOLO.EMITTER // ${userTitle.toUpperCase()}_SYNCED`}
            </span>
          </div>
        </div>
      </div>

      {/* RIGHT CONNECTED CAPABILITY BADGES */}
      <div className="nexus-capabilities-right">
        {rightCapabilities.map((cap) => {
          const isActive = activeNode === cap.id;
          const isHovered = hoveredNode === cap.id;
          return (
            <button
              key={cap.id}
              type="button"
              className={`holo-node-pill right-pill ${isActive ? "active" : ""} ${isHovered ? "hovered" : ""}`}
              onClick={() => handleNodeClick(cap.id)}
              onMouseEnter={() => {
                setHoveredNode(cap.id);
                mcuAudio.playHudChirp(2800);
              }}
              onMouseLeave={() => setHoveredNode(null)}
              title={`${cap.label}: ${cap.desc}`}
            >
              <span className="node-connector-line right-line" aria-hidden="true" />
              <span className="node-glow-pip right-pip" aria-hidden="true" />
              <div className="node-text right-align">
                <span className="node-label">{cap.label}</span>
                <span className="node-sub">{cap.desc}</span>
              </div>
              <span className="node-bracket right-bracket" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default ArcReactorCore;
