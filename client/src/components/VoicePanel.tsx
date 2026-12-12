import React, { useState, useEffect, useRef } from "react";
import {
  type RecognitionState,
  type SynthesisState,
  type SpeechLanguage,
  type VoiceOption,
  type VoiceSettings,
  type VoiceProfileId,
  SUPPORTED_LANGUAGES,
  DEFAULT_VOICE_SETTINGS,
  VOICE_PROFILES,
  getVoiceProfile,
} from "../voice/types.js";
import {
  SpeechRecognizer,
  isSpeechRecognitionSupported,
} from "../voice/speechRecognition.js";
import {
  SpeechSynthesizer,
  isSpeechSynthesisSupported,
  findBestVoiceForProfile,
  getVoiceFallbackInfo,
} from "../voice/speechSynthesis.js";
import { MicIcon, VolumeIcon, StopIcon, SettingsIcon } from "./Icons.js";

export function VoicePanel() {
  const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [recognitionState, setRecognitionState] = useState<RecognitionState>("idle");
  const [synthesisState, setSynthesisState] = useState<SynthesisState>("idle");
  const [isPreviewSpeaking, setIsPreviewSpeaking] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string>("");
  const [interimText, setInterimText] = useState<string>("");
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const [synthesisError, setSynthesisError] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>([]);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const recognizerRef = useRef<SpeechRecognizer | null>(null);
  const synthesizerRef = useRef<SpeechSynthesizer | null>(null);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    try {
      window.localStorage.setItem("tejvion_voice_language", settings.language);
    } catch {
      // ignore storage failures
    }
  }, [settings.language]);

  const recognitionSupported = isSpeechRecognitionSupported();
  const synthesisSupported = isSpeechSynthesisSupported();

  useEffect(() => {
    recognizerRef.current = new SpeechRecognizer();
    synthesizerRef.current = new SpeechSynthesizer();

    let isMounted = true;
    if (synthesisSupported && synthesizerRef.current) {
      synthesizerRef.current.getAvailableVoices().then((voices) => {
        if (!isMounted) return;
        setAvailableVoices(voices);
        if (voices.length > 0) {
          setSettings((prev) => {
            if (prev.voiceURI && voices.some((v) => v.voiceURI === prev.voiceURI)) {
              return prev;
            }
            const matched = findBestVoiceForProfile(
              voices,
              getVoiceProfile(prev.profile),
              prev.language
            );
            return {
              ...prev,
              voiceURI: matched ? matched.voiceURI : voices[0].voiceURI,
            };
          });
        }
      });
    }

    return () => {
      isMounted = false;
      recognizerRef.current?.abort();
      synthesizerRef.current?.stop();
    };
  }, [synthesisSupported]);

  // Voice Input Handlers
  const handleStartListening = () => {
    if (!recognitionSupported) {
      setRecognitionError(
        "Speech recognition is not supported in this browser. Please type directly in the composer."
      );
      return;
    }

    if (!settings.voiceInputEnabled) {
      setRecognitionError("Voice input is currently disabled in Voice Settings.");
      return;
    }

    setRecognitionError(null);
    setInterimText("");

    recognizerRef.current?.start(settings.language, {
      onStateChange: (state) => {
        setRecognitionState(state);
      },
      onInterimResult: (text) => {
        setInterimText(text);
      },
      onFinalResult: (text) => {
        setTranscript((prev) => (prev ? `${prev} ${text}` : text));
        setInterimText("");
      },
      onError: (errorMsg) => {
        setRecognitionError(errorMsg);
        setInterimText("");
      },
    });
  };

  const handleStopListening = () => {
    recognizerRef.current?.stop();
  };

  const handleCancelListening = () => {
    recognizerRef.current?.abort();
    setRecognitionState("idle");
    setInterimText("");
    setRecognitionError(null);
  };

  // Speech Output Handlers
  const handleSpeak = () => {
    if (!synthesisSupported) {
      setSynthesisError("Speech synthesis is not supported in this browser.");
      return;
    }

    if (!settings.speechOutputEnabled) {
      setSynthesisError("Speech playback is disabled in Voice Settings.");
      return;
    }

    const textToSpeak = transcript.trim();
    if (!textToSpeak) {
      setSynthesisError("No text available to speak. Enter text or speak into the microphone first.");
      return;
    }

    setSynthesisError(null);
    setIsPreviewSpeaking(false);
    setSynthesisState("speaking");

    synthesizerRef.current?.speak(
      textToSpeak,
      {
        voiceURI: settings.voiceURI,
        rate: settings.rate,
        pitch: settings.pitch,
        lang: settings.language === "hi-IN" ? "hi-IN" : settings.language === "hinglish" ? "en-IN" : settings.language,
      },
      {
        onStart: () => setSynthesisState("speaking"),
        onEnd: () => setSynthesisState("idle"),
        onPause: () => setSynthesisState("paused"),
        onResume: () => setSynthesisState("speaking"),
        onError: (errMsg) => {
          setSynthesisState("idle");
          setSynthesisError(errMsg);
        },
      }
    );
  };

  const handlePauseResume = () => {
    if (synthesisState === "speaking") {
      synthesizerRef.current?.pause();
      setSynthesisState("paused");
    } else if (synthesisState === "paused") {
      synthesizerRef.current?.resume();
      setSynthesisState("speaking");
    }
  };

  const handleStopSpeaking = () => {
    synthesizerRef.current?.stop();
    setSynthesisState("idle");
    setIsPreviewSpeaking(false);
  };

  const handleProfileChange = (profileId: VoiceProfileId) => {
    // Cancel any ongoing speech or preview
    synthesizerRef.current?.stop();
    setSynthesisState("idle");
    setIsPreviewSpeaking(false);
    setSynthesisError(null);

    const newProfile = getVoiceProfile(profileId);
    const matched = findBestVoiceForProfile(
      availableVoices,
      newProfile,
      settings.language
    );

    setSettings((prev) => ({
      ...prev,
      profile: profileId,
      rate: newProfile.defaultRate,
      pitch: newProfile.defaultPitch,
      voiceURI: matched ? matched.voiceURI : prev.voiceURI,
    }));
  };

  const handleLanguageChange = (lang: SpeechLanguage) => {
    // Cancel any ongoing speech or preview
    synthesizerRef.current?.stop();
    setSynthesisState("idle");
    setIsPreviewSpeaking(false);
    setSynthesisError(null);

    const currentProfile = getVoiceProfile(settings.profile);
    const matched = findBestVoiceForProfile(
      availableVoices,
      currentProfile,
      lang
    );

    setSettings((prev) => ({
      ...prev,
      language: lang,
      voiceURI: matched ? matched.voiceURI : prev.voiceURI,
    }));
  };

  const handlePreviewProfile = () => {
    if (!synthesisSupported) {
      setSynthesisError("Speech synthesis is not supported in this browser.");
      return;
    }

    if (!settings.speechOutputEnabled) {
      setSynthesisError("Speech playback is disabled in Voice Settings.");
      return;
    }

    // Toggle stop if already speaking preview
    if (isPreviewSpeaking) {
      synthesizerRef.current?.stop();
      setIsPreviewSpeaking(false);
      return;
    }

    // Cancel any active composer speech
    synthesizerRef.current?.stop();
    setSynthesisState("idle");
    setSynthesisError(null);

    const currentProfile = getVoiceProfile(settings.profile);
    const samplePhrase =
      settings.language === "hi-IN" || settings.language === "hinglish"
        ? currentProfile.samplePhrases.hi
        : currentProfile.samplePhrases.en;

    const synthesisLang =
      settings.language === "hi-IN" ? "hi-IN" : settings.language === "hinglish" ? "en-IN" : settings.language;

    setIsPreviewSpeaking(true);

    synthesizerRef.current?.speak(
      samplePhrase,
      {
        voiceURI: settings.voiceURI,
        rate: settings.rate,
        pitch: settings.pitch,
        lang: synthesisLang,
      },
      {
        onStart: () => setIsPreviewSpeaking(true),
        onEnd: () => setIsPreviewSpeaking(false),
        onPause: () => setIsPreviewSpeaking(false),
        onResume: () => setIsPreviewSpeaking(true),
        onError: (errMsg) => {
          setIsPreviewSpeaking(false);
          setSynthesisError(errMsg);
        },
      }
    );
  };

  const handleClearTranscript = () => {
    setTranscript("");
    setInterimText("");
    setRecognitionError(null);
    setSynthesisError(null);
  };

  const handleCopyTranscript = async () => {
    if (!transcript) return;
    try {
      await navigator.clipboard.writeText(transcript);
      setCopyFeedback("Copied to clipboard!");
      setTimeout(() => setCopyFeedback(null), 2500);
    } catch {
      setCopyFeedback("Copy failed. Please copy manually.");
      setTimeout(() => setCopyFeedback(null), 2500);
    }
  };

  const isListening =
    recognitionState === "listening" || recognitionState === "requesting_permission";

  const currentProfile = getVoiceProfile(settings.profile);
  const selectedVoice = availableVoices.find((v) => v.voiceURI === settings.voiceURI);
  const fallbackInfo = getVoiceFallbackInfo(
    selectedVoice,
    currentProfile,
    settings.language
  );

  return (
    <section className="voice-card-section" aria-labelledby="voice-heading">
      <div className="section-header-row">
        <div>
          <h3 id="voice-heading" className="section-heading">
            Voice Experience & Controls
          </h3>
          <p className="section-desc">
            Opt-in, user-initiated speech-to-text input and controllable speech playback with MCU-inspired voice profiles.
          </p>
        </div>
        <div className="voice-status-badges" aria-live="polite">
          {isListening && (
            <span className="badge badge-listening">
              <span className="beacon-dot" aria-hidden="true" />
              Microphone Active
            </span>
          )}
          {synthesisState === "speaking" && (
            <span className="badge badge-speaking">
              <span className="audio-wave" aria-hidden="true" />
              Playing Audio
            </span>
          )}
          {isPreviewSpeaking && (
            <span className="badge badge-preview">
              <span className="audio-wave" aria-hidden="true" />
              Previewing Profile
            </span>
          )}
        </div>
      </div>

      {/* Unsupported Browser Alerts */}
      {!recognitionSupported && (
        <div className="alert-box alert-warning" role="alert">
          <strong>Notice:</strong> Your current browser does not support the Web Speech Recognition API.
          Voice input is unavailable, but you can type directly into the composer below.
        </div>
      )}

      {/* Primary Voice Action Bar */}
      <div className="voice-action-bar">
        {!isListening ? (
          <button
            type="button"
            className="btn btn-primary btn-voice"
            onClick={handleStartListening}
            disabled={!recognitionSupported || !settings.voiceInputEnabled}
            aria-label="Start voice input"
          >
            <MicIcon size={16} style={{ display: "inline-block", marginRight: "6px", verticalAlign: "middle" }} aria-hidden="true" />
            <span>Click to Speak</span>
          </button>
        ) : (
          <div className="active-voice-controls">
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleStopListening}
              aria-label="Stop recording and process transcript"
            >
              <span>Done Speaking</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCancelListening}
              aria-label="Cancel voice input without saving"
            >
              <span>Cancel</span>
            </button>
          </div>
        )}

        {/* Recognition State Indicator */}
        <div className="recognition-state-indicator" aria-live="polite">
          <span className={`state-badge state-${recognitionState}`}>
            Status: {recognitionState.replace("_", " ")}
          </span>
          {interimText && <span className="interim-text">"{interimText}"</span>}
        </div>
      </div>

      {/* Recognition Error Message */}
      {recognitionError && (
        <div className="alert-box alert-error" role="alert" aria-live="assertive">
          <strong>Voice Error:</strong> {recognitionError}
        </div>
      )}

      {/* Editable Transcript Composer */}
      <div className="composer-container">
        <div className="composer-header">
          <label htmlFor="voice-transcript-editor" className="composer-label">
            Spoken Transcript & Text Composer (Editable before use)
          </label>
          <span className="char-count">{transcript.length} characters</span>
        </div>

        <textarea
          id="voice-transcript-editor"
          className="composer-textarea"
          rows={4}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Spoken words will appear here. You can also type or edit this text freely..."
          aria-describedby="composer-hint"
        />

        <p id="composer-hint" className="composer-hint">
          Privacy Notice: Text is not submitted or sent to any external service automatically.
        </p>

        <div className="composer-toolbar">
          <div className="composer-buttons-left">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopyTranscript}
              disabled={!transcript.trim()}
              aria-label="Copy transcript text to clipboard"
            >
              Copy Text
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleClearTranscript}
              disabled={!transcript.trim()}
              aria-label="Clear transcript editor"
            >
              Clear
            </button>
            {copyFeedback && <span className="copy-feedback" role="status">{copyFeedback}</span>}
          </div>

          {/* Speech Playback Controls */}
          <div className="composer-buttons-right">
            {synthesisState === "idle" ? (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleSpeak}
                disabled={!synthesisSupported || !settings.speechOutputEnabled || !transcript.trim()}
                aria-label="Play transcript text using speech synthesis"
              >
                <VolumeIcon size={14} style={{ display: "inline-block", marginRight: "4px", verticalAlign: "middle" }} />
                <span>Speak Text</span>
              </button>
            ) : (
              <div className="tts-active-controls">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={handlePauseResume}
                  aria-label={synthesisState === "paused" ? "Resume speech playback" : "Pause speech playback"}
                >
                  {synthesisState === "paused" ? "Resume" : "Pause"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleStopSpeaking}
                  aria-label="Stop speech playback"
                >
                  Stop
                </button>
              </div>
            )}
          </div>
        </div>

        {synthesisError && (
          <div className="alert-box alert-error" role="alert" aria-live="assertive">
            {synthesisError}
          </div>
        )}
      </div>

      {/* Voice Settings & Privacy Options */}
      <details className="voice-settings-accordion">
        <summary className="voice-settings-summary">
          <SettingsIcon size={14} style={{ display: "inline-block", marginRight: "6px", verticalAlign: "middle" }} />
          <span>Voice Settings & Privacy Controls (MCU Profiles)</span>
        </summary>

        <div className="voice-settings-body">
          {/* Profile Details & Preview Banner */}
          <div className="profile-preview-card" data-testid="profile-preview-card">
            <div className="profile-preview-header">
              <div className="profile-title-block">
                <span className="profile-title">{currentProfile.label}</span>
                <span className="profile-tagline">{currentProfile.personaTagline}</span>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${isPreviewSpeaking ? "btn-danger" : "btn-outline"}`}
                onClick={handlePreviewProfile}
                disabled={!synthesisSupported || !settings.speechOutputEnabled}
                aria-label={
                  isPreviewSpeaking
                    ? "Stop profile voice preview"
                    : `Preview ${currentProfile.label} voice`
                }
              >
                {isPreviewSpeaking ? (
                  <>
                    <StopIcon size={12} style={{ display: "inline-block", marginRight: "4px", verticalAlign: "middle" }} />
                    <span>Stop Preview</span>
                  </>
                ) : (
                  <>
                    <VolumeIcon size={12} style={{ display: "inline-block", marginRight: "4px", verticalAlign: "middle" }} />
                    <span>Preview Profile</span>
                  </>
                )}
              </button>
            </div>

            <div className="profile-sample-phrase">
              <span className="sample-label">
                Sample ({settings.language === "hi-IN" ? "Hindi" : settings.language === "hinglish" ? "Hinglish/Hindi" : "English"}):
              </span>
              <p className="sample-text">
                "{settings.language === "hi-IN" || settings.language === "hinglish"
                  ? currentProfile.samplePhrases.hi
                  : currentProfile.samplePhrases.en}"
              </p>
            </div>

            <div
              className={`profile-fallback-status ${
                fallbackInfo.isFallback ? "fallback-notice" : "fallback-optimal"
              }`}
              role="status"
            >
              <span>{fallbackInfo.message}</span>
            </div>
          </div>

          <div className="settings-grid">
            {/* MCU Profile Selection */}
            <div className="setting-item">
              <label htmlFor="voice-profile-select" className="setting-label">
                Voice Personality Profile (MCU-inspired)
              </label>
              <select
                id="voice-profile-select"
                className="select-input"
                value={settings.profile}
                onChange={(e) => handleProfileChange(e.target.value as VoiceProfileId)}
                aria-label="Voice Personality Profile (MCU-inspired)"
              >
                {VOICE_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.name})
                  </option>
                ))}
              </select>
              <p className="setting-help">
                Four distinct archetypes: JARVIS, VISION, EDITH, and FRIDAY.
              </p>
            </div>

            {/* Language Selection */}
            <div className="setting-item">
              <label htmlFor="voice-language-select" className="setting-label">
                Recognition Language
              </label>
              <select
                id="voice-language-select"
                className="select-input"
                value={settings.language}
                onChange={(e) => handleLanguageChange(e.target.value as SpeechLanguage)}
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
              <p className="setting-help">
                English (US/IN) and Hindi. Hinglish is best-effort and experimental.
              </p>
            </div>

            {/* Voice Selection */}
            <div className="setting-item">
              <label htmlFor="voice-synthesis-select" className="setting-label">
                System Voice (TTS)
              </label>
              <select
                id="voice-synthesis-select"
                className="select-input"
                value={settings.voiceURI}
                disabled={availableVoices.length === 0}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    voiceURI: e.target.value,
                  }))
                }
              >
                {availableVoices.length === 0 ? (
                  <option value="">No browser voices loaded</option>
                ) : (
                  availableVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))
                )}
              </select>
              <p className="setting-help">
                Discovered dynamically from your browser and operating system.
              </p>
            </div>

            {/* Speaking Rate / Speed */}
            <div className="setting-item">
              <label htmlFor="voice-speed-select" className="setting-label">
                Speaking Speed: {settings.rate}x
              </label>
              <select
                id="voice-speed-select"
                className="select-input"
                value={settings.rate}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    rate: parseFloat(e.target.value),
                  }))
                }
              >
                <option value="0.75">0.75x (Calm / Deliberate)</option>
                <option value="0.85">0.85x (Contemplative / Vision)</option>
                <option value="0.95">0.95x (Measured / Jarvis)</option>
                <option value="1.0">1.0x (Standard)</option>
                <option value="1.05">1.05x (Precise / Edith)</option>
                <option value="1.1">1.1x (Agile / Friday)</option>
                <option value="1.25">1.25x (Brisk)</option>
                <option value="1.5">1.5x (Fast)</option>
              </select>
            </div>

            {/* Input Toggle */}
            <div className="setting-item">
              <label className="switch-label">
                <input
                  type="checkbox"
                  checked={settings.voiceInputEnabled}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      voiceInputEnabled: e.target.checked,
                    }))
                  }
                />
                <span>Enable Voice Input (Microphone)</span>
              </label>
              <p className="setting-help">
                When disabled, microphone capture is locked.
              </p>
            </div>

            {/* Output Toggle */}
            <div className="setting-item">
              <label className="switch-label">
                <input
                  type="checkbox"
                  checked={settings.speechOutputEnabled}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      speechOutputEnabled: e.target.checked,
                    }))
                  }
                />
                <span>Enable Speech Output (TTS)</span>
              </label>
              <p className="setting-help">
                Allows reading composer text and profile previews aloud.
              </p>
            </div>
          </div>

          <div className="voice-privacy-box">
            <h4>Privacy & Voice Profile Authenticity Disclosure</h4>
            <p>
              • <strong>MCU-Inspired Voice Profiles:</strong> Personalities ("JARVIS-inspired", "VISION-inspired", "EDITH-inspired", "FRIDAY-inspired") are character archetypes calibrated using speech synthesis pitch, speaking rate, and local system voice discovery. They are NOT official character voices, cloned actor voices, or licensed Marvel audio.
            </p>
            <p>
              • <strong>Point-of-Use Access:</strong> Microphone access is requested only when you click "Click to Speak". Choosing or previewing a profile never accesses the microphone.
            </p>
            <p>
              • <strong>Zero Background Recording:</strong> TEJVION contains no wake-words, hidden listeners, or continuous capture.
            </p>
            <p>
              • <strong>Local / Browser Native:</strong> Audio processing and TTS occur locally within your browser's configured speech engine. No raw audio, voice profiles, or transcripts are stored on servers or transmitted to external AI providers.
            </p>
          </div>
        </div>
      </details>
    </section>
  );
}

export default VoicePanel;
