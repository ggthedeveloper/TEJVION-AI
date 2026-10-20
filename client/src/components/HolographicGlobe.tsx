import React, { useEffect, useState } from "react";

export function HolographicGlobe() {
  const [time, setTime] = useState<Date>(new Date());

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Format world clock times
  const formatTime = (timeZone: string) => {
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(time);
    } catch {
      return "--:--";
    }
  };

  return (
    <div className="holo-globe-card">
      <div className="holo-globe-visual">
        <svg
          viewBox="0 0 160 160"
          className="holo-globe-svg"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="globeAtmosphere" cx="50%" cy="50%" r="50%">
              <stop offset="60%" stopColor="#00f0ff" stopOpacity="0.08" />
              <stop offset="85%" stopColor="#00a8ff" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#00f0ff" stopOpacity="0.6" />
            </radialGradient>
            <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00d2ff" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#0044aa" stopOpacity="0" />
            </radialGradient>
            <filter id="cyanGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer Rotating Data Orbit */}
          <circle
            cx="80"
            cy="80"
            r="72"
            fill="none"
            stroke="#00f0ff"
            strokeWidth="0.8"
            strokeDasharray="4 8 12 8"
            className="globe-orbit-cw"
            opacity="0.4"
          />

          {/* Secondary Orbit ring */}
          <ellipse
            cx="80"
            cy="80"
            rx="75"
            ry="24"
            fill="none"
            stroke="#00d2ff"
            strokeWidth="1"
            strokeDasharray="6 4"
            transform="rotate(-25 80 80)"
            className="globe-orbit-ccw"
            opacity="0.5"
          />

          {/* Planet Sphere Background with Glow */}
          <circle cx="80" cy="80" r="54" fill="url(#coreGlow)" />
          <circle
            cx="80"
            cy="80"
            r="54"
            fill="url(#globeAtmosphere)"
            stroke="#00f0ff"
            strokeWidth="1.5"
            filter="url(#cyanGlow)"
          />

          {/* Longitude Ellipses (Simulating 3D Rotation) */}
          <g className="globe-longitudes">
            <ellipse cx="80" cy="80" rx="46" ry="54" fill="none" stroke="#00f0ff" strokeWidth="0.8" opacity="0.5" />
            <ellipse cx="80" cy="80" rx="32" ry="54" fill="none" stroke="#00f0ff" strokeWidth="0.9" opacity="0.65" />
            <ellipse cx="80" cy="80" rx="16" ry="54" fill="none" stroke="#00f0ff" strokeWidth="1" opacity="0.8" />
            <line x1="80" y1="26" x2="80" y2="134" stroke="#00f0ff" strokeWidth="1.2" opacity="0.9" />
          </g>

          {/* Latitude Lines */}
          <ellipse cx="80" cy="80" rx="54" ry="12" fill="none" stroke="#00f0ff" strokeWidth="1.2" opacity="0.75" />
          <ellipse cx="80" cy="62" rx="50" ry="10" fill="none" stroke="#00f0ff" strokeWidth="0.8" opacity="0.5" />
          <ellipse cx="80" cy="98" rx="50" ry="10" fill="none" stroke="#00f0ff" strokeWidth="0.8" opacity="0.5" />
          <ellipse cx="80" cy="44" rx="38" ry="7" fill="none" stroke="#00f0ff" strokeWidth="0.7" opacity="0.4" />
          <ellipse cx="80" cy="116" rx="38" ry="7" fill="none" stroke="#00f0ff" strokeWidth="0.7" opacity="0.4" />

          {/* Pulsing Data Nodes / Continents Dots */}
          <circle cx="92" cy="68" r="2.5" fill="#ffffff" filter="url(#cyanGlow)" className="globe-pulse-dot" />
          <circle cx="68" cy="88" r="2" fill="#00f0ff" className="globe-pulse-dot" />
          <circle cx="102" cy="82" r="2" fill="#00f0ff" className="globe-pulse-dot" />
          <circle cx="58" cy="64" r="2" fill="#00f0ff" className="globe-pulse-dot" />
          <circle cx="78" cy="50" r="2.5" fill="#ffffff" filter="url(#cyanGlow)" className="globe-pulse-dot" />
        </svg>
      </div>

      {/* World Clocks List */}
      <div className="holo-world-clocks">
        <div className="world-clock-row active">
          <span className="clock-city">NEW DELHI</span>
          <span className="clock-time">{formatTime("Asia/Kolkata")}</span>
        </div>
        <div className="world-clock-row">
          <span className="clock-city">SAN FRANCISCO</span>
          <span className="clock-time">{formatTime("America/Los_Angeles")}</span>
        </div>
        <div className="world-clock-row">
          <span className="clock-city">LONDON</span>
          <span className="clock-time">{formatTime("Europe/London")}</span>
        </div>
        <div className="world-clock-row">
          <span className="clock-city">TOKYO</span>
          <span className="clock-time">{formatTime("Asia/Tokyo")}</span>
        </div>
      </div>
    </div>
  );
}
