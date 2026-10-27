import React, { useEffect, useRef, useState, useCallback } from "react";
import * as THREE from "three";
import { mcuAudio } from "../audio/mcuAudio.js";

export type HologramAgentState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "streaming"
  | "tool_execution"
  | "error";

interface JarvisHologram3DProps {
  state?: HologramAgentState;
  audioLevel?: number; // 0.0 to 1.0
  isOverdrive?: boolean;
  onWakeTej?: () => void;
  userTitle?: string;
  activeToolName?: string;
}

export function JarvisHologram3D({
  state = "idle",
  audioLevel = 0,
  isOverdrive = false,
  onWakeTej,
  userTitle = "Sir",
  activeToolName,
}: JarvisHologram3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webGlSupported, setWebGlSupported] = useState<boolean>(true);
  const [fps, setFps] = useState<number>(60);
  const [isHovered, setIsHovered] = useState<boolean>(false);

  // References to keep animation loop decoupled from React state changes
  const stateRef = useRef<HologramAgentState>(state);
  const audioLevelRef = useRef<number>(audioLevel);
  const isOverdriveRef = useRef<boolean>(isOverdrive);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    audioLevelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    isOverdriveRef.current = isOverdrive;
  }, [isOverdrive]);

  const handleCoreClick = useCallback(() => {
    mcuAudio.playArcCoreHum();
    mcuAudio.playHudChirp(2400);
    if (onWakeTej) {
      onWakeTej();
    }
  }, [onWakeTej]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect WebGL capability safely (checks window.WebGLRenderingContext first to avoid JSDOM warnings)
    if (typeof window === "undefined" || !("WebGLRenderingContext" in window)) {
      setWebGlSupported(false);
      return;
    }

    try {
      const testCanvas = document.createElement("canvas");
      const gl = testCanvas.getContext("webgl") || testCanvas.getContext("experimental-webgl");
      if (!gl) {
        setWebGlSupported(false);
        return;
      }
    } catch {
      setWebGlSupported(false);
      return;
    }

    let animationFrameId: number;
    const width = container.clientWidth || 340;
    const height = container.clientHeight || 340;

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.z = 7.5;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      container.appendChild(renderer.domElement);
    } catch {
      setWebGlSupported(false);
      return;
    }

    // 2. Holographic Particle Cloud Sphere (2,000 points)
    const particleCount = 2000;
    const particleGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const basePositions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);

    const cyanColor = new THREE.Color("#00f0ff");
    const blueColor = new THREE.Color("#0088ff");
    const overdriveColor = new THREE.Color("#ff0055");
    const amberColor = new THREE.Color("#ffaa00");
    const streamingColor = new THREE.Color("#00f5d4");
    const toolColor = new THREE.Color("#a855f7");
    const errorColor = new THREE.Color("#ef4444");

    // Fibonacci sphere distribution for uniform spherical coverage
    const phi = Math.PI * (3 - Math.sqrt(5)); // Golden angle
    const sphereRadius = 2.0;

    for (let i = 0; i < particleCount; i++) {
      const y = 1 - (i / (particleCount - 1)) * 2; // y goes from 1 to -1
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = phi * i;

      const x = Math.cos(theta) * radiusAtY;
      const z = Math.sin(theta) * radiusAtY;

      const px = x * sphereRadius;
      const py = y * sphereRadius;
      const pz = z * sphereRadius;

      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;

      basePositions[i * 3] = px;
      basePositions[i * 3 + 1] = py;
      basePositions[i * 3 + 2] = pz;

      // Color gradient
      const mixRatio = (y + 1) / 2;
      const c = cyanColor.clone().lerp(blueColor, mixRatio);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    // Particle Material with additive glow blending
    const particleMat = new THREE.PointsMaterial({
      size: 0.055,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const particleSphere = new THREE.Points(particleGeo, particleMat);
    scene.add(particleSphere);

    // 3. Inner Holographic Core (Wireframe Icosahedron)
    const innerGeo = new THREE.IcosahedronGeometry(1.0, 1);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
    });
    const innerCore = new THREE.Mesh(innerGeo, innerMat);
    scene.add(innerCore);

    // 4. Central Glowing "T" / Reactor Prism
    const prismGroup = new THREE.Group();
    const barHGeo = new THREE.BoxGeometry(0.8, 0.16, 0.16);
    const barMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
    });
    const barH = new THREE.Mesh(barHGeo, barMat);
    barH.position.y = 0.28;
    prismGroup.add(barH);

    const barVGeo = new THREE.BoxGeometry(0.18, 0.7, 0.16);
    const barV = new THREE.Mesh(barVGeo, barMat);
    barV.position.y = -0.08;
    prismGroup.add(barV);

    scene.add(prismGroup);

    // 5. Orbital Gyroscopic Coordinate Rings
    const createRing = (radius: number, color: number, dashes: boolean) => {
      const segments = 120;
      const ringGeo = new THREE.BufferGeometry();
      const ringPoints: THREE.Vector3[] = [];

      for (let i = 0; i <= segments; i++) {
        if (dashes && i % 4 >= 2) continue;
        const angle = (i / segments) * Math.PI * 2;
        ringPoints.push(new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0));
      }

      ringGeo.setFromPoints(ringPoints);
      const ringMat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      });

      return new THREE.Line(ringGeo, ringMat);
    };

    // Ring A (Z rotation, equatorial)
    const ringA = createRing(2.6, 0x00f0ff, true);
    scene.add(ringA);

    // Ring B (X rotation, polar tilted)
    const ringB = createRing(3.0, 0x00a8ff, false);
    ringB.rotation.x = Math.PI / 3;
    scene.add(ringB);

    // Ring C (Y rotation, diagonal coordinate)
    const ringC = createRing(3.3, 0x00f0ff, true);
    ringC.rotation.y = Math.PI / 4;
    ringC.rotation.z = Math.PI / 6;
    scene.add(ringC);

    // 6. Targeting Crosshair / Cardinal Ticks
    const reticleGroup = new THREE.Group();
    const reticleMat = new THREE.LineBasicMaterial({ color: 0x00f0ff, opacity: 0.45, transparent: true });
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
      const tickGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(Math.cos(angle) * 3.35, Math.sin(angle) * 3.35, 0),
        new THREE.Vector3(Math.cos(angle) * 3.55, Math.sin(angle) * 3.55, 0),
      ]);
      reticleGroup.add(new THREE.Line(tickGeo, reticleMat));
    }
    scene.add(reticleGroup);

    // Mouse Interaction Parallax
    let targetRotationX = 0;
    let targetRotationY = 0;
    let mouseX = 0;
    let mouseY = 0;

    const handleMouseMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      targetRotationX = mouseY * 0.4;
      targetRotationY = mouseX * 0.6;
    };

    container.addEventListener("mousemove", handleMouseMove);

    // Animation Loop
    const clock = new THREE.Clock();
    let frameCount = 0;
    let lastFpsUpdate = performance.now();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);

      const _delta = clock.getDelta();
      const time = clock.getElapsedTime();
      const currentState = stateRef.current;
      const currentAudio = audioLevelRef.current;
      const isOvd = isOverdriveRef.current;

      // FPS counter (sampled every 500ms)
      frameCount++;
      const now = performance.now();
      if (now - lastFpsUpdate >= 500) {
        setFps(Math.round((frameCount * 1000) / (now - lastFpsUpdate)));
        frameCount = 0;
        lastFpsUpdate = now;
      }

      // 7 Explicit Distinguishable States Speed Multipliers
      let speedMult = 1.0;
      if (currentState === "thinking") speedMult = 3.6;
      else if (currentState === "streaming") speedMult = 2.4;
      else if (currentState === "speaking") speedMult = 1.6;
      else if (currentState === "listening") speedMult = 1.2;
      else if (currentState === "tool_execution") speedMult = 2.8;
      else if (currentState === "error") speedMult = 0.5;
      if (isOvd) speedMult *= 1.8;

      // Smooth camera parallax
      scene.rotation.x += (targetRotationX - scene.rotation.x) * 0.05;
      scene.rotation.y += (targetRotationY - scene.rotation.y) * 0.05;

      // Ring rotations (independent 3D axes)
      ringA.rotation.z += 0.006 * speedMult;
      ringB.rotation.y += 0.008 * speedMult;
      ringC.rotation.x += 0.005 * speedMult;
      reticleGroup.rotation.z -= 0.003 * speedMult;

      // Central core & prism spin
      innerCore.rotation.x += 0.01 * speedMult;
      innerCore.rotation.y += 0.015 * speedMult;
      prismGroup.rotation.y += 0.02 * speedMult;

      // Particle Displacement and Breathing
      const posAttr = particleGeo.getAttribute("position") as THREE.BufferAttribute;
      const posArray = posAttr.array as Float32Array;

      // Amplitude driven by audio level & state
      let amplitude = 0.08 + currentAudio * 0.55;
      if (currentState === "listening") amplitude += 0.14;
      if (currentState === "speaking") amplitude += 0.22;
      if (currentState === "streaming") amplitude += 0.16;
      if (currentState === "tool_execution") amplitude += 0.20;
      if (isOvd) amplitude += 0.18;

      const pulseFreq =
        currentState === "thinking"
          ? 8
          : currentState === "streaming"
          ? 6
          : currentState === "tool_execution"
          ? 5
          : 3;

      for (let i = 0; i < particleCount; i++) {
        const bx = basePositions[i * 3];
        const by = basePositions[i * 3 + 1];
        const bz = basePositions[i * 3 + 2];

        // Spherical organic harmonic wave
        const wave = Math.sin(time * pulseFreq + by * 2.5 + bx * 2.0) * amplitude;
        const scale = 1.0 + wave;

        posArray[i * 3] = bx * scale;
        posArray[i * 3 + 1] = by * scale;
        posArray[i * 3 + 2] = bz * scale;
      }
      posAttr.needsUpdate = true;

      // Color interpolation according to 7 States
      let activeColor = cyanColor;
      if (isOvd) {
        activeColor = overdriveColor;
      } else if (currentState === "thinking") {
        activeColor = amberColor;
      } else if (currentState === "streaming") {
        activeColor = streamingColor;
      } else if (currentState === "speaking") {
        activeColor = cyanColor;
      } else if (currentState === "listening") {
        activeColor = blueColor;
      } else if (currentState === "tool_execution") {
        activeColor = toolColor;
      } else if (currentState === "error") {
        activeColor = errorColor;
      }

      particleMat.color.lerp(activeColor, 0.08);
      barMat.color.lerp(activeColor, 0.1);
      innerMat.color.lerp(activeColor, 0.08);

      // Pulse inner core scale with audio & state
      const baseScale = currentState === "streaming" ? 1.15 : 1.0;
      const coreScale = baseScale + currentAudio * 0.35 + Math.sin(time * 4) * 0.05;
      innerCore.scale.set(coreScale, coreScale, coreScale);

      // Render
      renderer.render(scene, camera);
    };

    animate();

    // Resize Handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 340;
      const h = container.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener("resize", handleResize);

    // Cleanup resources to prevent WebGL memory leaks
    return () => {
      window.removeEventListener("resize", handleResize);
      container.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(animationFrameId);

      particleGeo.dispose();
      particleMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      barHGeo.dispose();
      barVGeo.dispose();
      barMat.dispose();
      renderer.dispose();

      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Graceful 2D Fallback if WebGL is unavailable
  if (!webGlSupported) {
    return (
      <div className="jarvis-3d-hologram-fallback" onClick={handleCoreClick}>
        <div className="fallback-pulse-ring" />
        <div className="fallback-core-t">T</div>
        <p className="fallback-label">Hologram Engine: WebGL Standby</p>
      </div>
    );
  }

  return (
    <div
      className={`jarvis-3d-hologram-container ${isHovered ? "hovered" : ""} ${
        isOverdrive ? "overdrive-active" : ""
      } state-${state}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={handleCoreClick}
      title="Click 3D J.A.R.V.I.S. Core to engage TEJVION"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          handleCoreClick();
        }
      }}
      aria-label="Interactive 3D J.A.R.V.I.S. Hologram Core"
    >
      {/* 3D WebGL Canvas Mount */}
      <div ref={mountRef} className="webgl-canvas-mount" />

      {/* Holographic HUD Overlay Elements */}
      <div className="holo-hud-overlay" aria-hidden="true">
        <div className="hud-corner-bracket top-left" />
        <div className="hud-corner-bracket top-right" />
        <div className="hud-corner-bracket bottom-left" />
        <div className="hud-corner-bracket bottom-right" />

        {/* State Badge */}
        <div className="holo-status-readout">
          <span className={`status-orb state-${state}`} />
          <span className="status-label">
            {state === "listening" && "ACOUSTIC SENSORS ACTIVE"}
            {state === "thinking" && "NEURAL COMPUTATION ACTIVE"}
            {state === "streaming" && "STREAMING LIVE RESPONSE..."}
            {state === "speaking" && "VOCAL MATRIX SYNCHRONIZED"}
            {state === "tool_execution" && (activeToolName ? `RUNNING: ${activeToolName.toUpperCase()}` : "TOOL EXECUTION ACTIVE")}
            {state === "error" && "PROVIDER OFFLINE / ALERT"}
            {state === "idle" && `TEJVION READY // ${userTitle.toUpperCase()}`}
          </span>
          <span className="fps-counter">{fps} FPS</span>
        </div>

        {/* Dynamic Center Tap Prompt */}
        <div className="holo-tap-prompt">
          <span className="tap-text">TAP CORE TO ENGAGE</span>
        </div>
      </div>
    </div>
  );
}

export default JarvisHologram3D;
