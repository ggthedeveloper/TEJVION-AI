import React, { useEffect, useRef, useState } from "react";
import { mcuAudio } from "../audio/mcuAudio.js";
import { HandIcon, EyeIcon } from "./Icons.js";

interface HandGestureTrackerProps {
  isOpen: boolean;
  onClose: () => void;
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onWakeTej: () => void;
}

export function HandGestureTracker({
  isOpen,
  onClose,
  onSwipeLeft,
  onSwipeRight,
  onZoomIn,
  onZoomOut,
  onWakeTej,
}: HandGestureTrackerProps) {
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastDetectedGesture, setLastDetectedGesture] = useState<string>("Standby (Perform gesture)");
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Trigger feedback
  const triggerGesture = (name: string, callback: () => void) => {
    setLastDetectedGesture(name);
    mcuAudio.playHudChirp(1800);
    callback();
    setTimeout(() => {
      setLastDetectedGesture("Standby (Listening for gesture)");
    }, 1200);
  };

  // Start Camera
  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Webcam not supported in this environment.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: "user" },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraActive(true);
        setIsProcessing(true);
      }
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : "Camera access denied");
      setCameraActive(false);
    }
  };

  // Stop Camera
  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }
    setCameraActive(false);
    setIsProcessing(false);
  };

  // Video motion processing loop
  useEffect(() => {
    if (!cameraActive || !isProcessing) return;

    let lastActionTime = 0;

    const processFrame = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) {
        animFrameRef.current = requestAnimationFrame(processFrame);
        return;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, 80, 60);
      const frame = ctx.getImageData(0, 0, 80, 60);
      const data = frame.data;
      const prev = prevFrameRef.current;

      if (prev) {
        let leftMotion = 0;
        let rightMotion = 0;
        let totalMotion = 0;

        for (let i = 0; i < data.length; i += 4) {
          const diff = Math.abs(data[i] - prev[i]);
          if (diff > 35) {
            totalMotion++;
            const x = (i / 4) % 80;
            if (x < 40) leftMotion++;
            else rightMotion++;
          }
        }

        const now = Date.now();
        if (now - lastActionTime > 1200) {
          // Significant motion detected
          if (totalMotion > 350) {
            if (leftMotion > rightMotion * 1.8) {
              lastActionTime = now;
              triggerGesture("← Hand Swipe Left", onSwipeLeft);
            } else if (rightMotion > leftMotion * 1.8) {
              lastActionTime = now;
              triggerGesture("Hand Swipe Right →", onSwipeRight);
            } else if (totalMotion > 800) {
              lastActionTime = now;
              triggerGesture("Wave Detected! Calling Tej...", onWakeTej);
            }
          }
        }
      }

      prevFrameRef.current = new Uint8ClampedArray(data);
      animFrameRef.current = requestAnimationFrame(processFrame);
    };

    animFrameRef.current = requestAnimationFrame(processFrame);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [cameraActive, isProcessing, onSwipeLeft, onSwipeRight, onWakeTej]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  if (!isOpen) return null;

  return (
    <div className="gesture-modal-overlay" role="dialog" aria-modal="true" aria-label="MCU Hand Gesture Control">
      <div className="gesture-modal-panel">
        <span className="hud-corner top-left" aria-hidden="true" />
        <span className="hud-corner top-right" aria-hidden="true" />
        <span className="hud-corner bottom-left" aria-hidden="true" />
        <span className="hud-corner bottom-right" aria-hidden="true" />

        {/* Header */}
        <div className="gesture-modal-header">
          <div className="header-title-flex">
            <span className="gesture-holo-icon">
              <HandIcon size={20} />
            </span>
            <div>
              <h3 className="gesture-modal-title">MCU HOLOGRAPHIC GESTURE SENSOR</h3>
              <p className="gesture-modal-sub">Optical Motion & Gesture Command Engine</p>
            </div>
          </div>
          <button type="button" className="gesture-close-btn" onClick={() => { stopCamera(); onClose(); }}>
            CLOSE
          </button>
        </div>

        {/* Sensor Video / HUD View */}
        <div className="gesture-video-wrapper">
          <video ref={videoRef} className={`gesture-video-feed ${cameraActive ? "active" : ""}`} playsInline muted />
          <canvas ref={canvasRef} width="80" height="60" style={{ display: "none" }} />

          {/* Holographic targeting scanlines overlay */}
          <div className="gesture-scanner-crosshair" aria-hidden="true">
            <div className="scanner-target-box" />
            <div className="scanner-line-sweep" />
          </div>

          {!cameraActive && (
            <div className="gesture-standby-placeholder">
              <span className="standby-icon">
                <EyeIcon size={24} />
              </span>
              <p className="standby-text">Camera Gesture Recognition Inactive</p>
              {cameraError && <p className="camera-err-msg">{cameraError}</p>}
              <button type="button" className="gesture-enable-cam-btn" onClick={startCamera}>
                Enable Spatial Camera Tracking
              </button>
            </div>
          )}
        </div>

        {/* Live Detected Gesture Readout */}
        <div className="gesture-status-bar">
          <span className="gesture-status-label">CURRENT GESTURE:</span>
          <span className="gesture-status-val">{lastDetectedGesture}</span>
        </div>

        {/* MCU Tactile Gesture Simulator Controls */}
        <div className="gesture-simulator-section">
          <h4 className="simulator-title">MANUAL GESTURE SIMULATOR & OVERRIDES:</h4>
          <div className="gesture-buttons-grid">
            <button
              type="button"
              className="gesture-trigger-pill"
              onClick={() => triggerGesture("Swipe Left", onSwipeLeft)}
              title="Cycle to Previous Module"
            >
              <span>Swipe Left</span>
              <span className="trigger-sub">Prev Module</span>
            </button>

            <button
              type="button"
              className="gesture-trigger-pill"
              onClick={() => triggerGesture("Swipe Right", onSwipeRight)}
              title="Cycle to Next Module"
            >
              <span>Swipe Right</span>
              <span className="trigger-sub">Next Module</span>
            </button>

            <button
              type="button"
              className="gesture-trigger-pill"
              onClick={() => triggerGesture("Push (Zoom In)", onZoomIn)}
              title="Expand Arc Reactor"
            >
              <span>Push Forward</span>
              <span className="trigger-sub">Zoom In "T"</span>
            </button>

            <button
              type="button"
              className="gesture-trigger-pill"
              onClick={() => triggerGesture("Pull (Zoom Out)", onZoomOut)}
              title="Minimize Arc Reactor"
            >
              <span>Pull Back</span>
              <span className="trigger-sub">Zoom Out "T"</span>
            </button>

            <button
              type="button"
              className="gesture-trigger-pill highlight-wake"
              onClick={() => triggerGesture("Wave Hand", onWakeTej)}
              title="Wake TEJVION Voice Engine"
            >
              <span>Wave / Call "Tej"</span>
              <span className="trigger-sub">Wake Voice AI</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HandGestureTracker;
