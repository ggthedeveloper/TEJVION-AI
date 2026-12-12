import React, { useState, useEffect } from "react";
import {
  getAIConfig,
  saveAIConfig,
  type AIConfig,
  type AIProvider,
  type OpenAIVoice,
  fetchOpenAITTSAudio,
} from "../voice/agentChatEngine.js";
import { requestAIChat, fetchAIStatus, fetchAvailableModels } from "../api.js";
import { mcuAudio } from "../audio/mcuAudio.js";
import {
  BoltIcon,
  ShieldIcon,
  BrainIcon,
  SparklesIcon,
  CheckIcon,
  RefreshIcon,
  VolumeIcon,
} from "./Icons.js";

interface AISettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved?: (config: AIConfig) => void;
}

export function AISettingsModal({ isOpen, onClose, onConfigSaved }: AISettingsModalProps) {
  const [config, setConfig] = useState<AIConfig>(getAIConfig());
  const [showOpenAIKey, setShowOpenAIKey] = useState<boolean>(false);
  const [showGeminiKey, setShowGeminiKey] = useState<boolean>(false);
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const [isTestingVoice, setIsTestingVoice] = useState<boolean>(false);
  const [isTestingChat, setIsTestingChat] = useState<boolean>(false);

  // Ollama specific
  const [ollamaReachable, setOllamaReachable] = useState<boolean | null>(null);
  const [installedModels, setInstalledModels] = useState<string[]>([]);
  const [isCheckingOllama, setIsCheckingOllama] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setConfig(getAIConfig());
      setTestStatus(null);
      checkOllamaHealth();
    }
  }, [isOpen]);

  const checkOllamaHealth = async () => {
    setIsCheckingOllama(true);
    try {
      const status = await fetchAIStatus();
      setOllamaReachable(status.reachable);
      if (status.availableModels && status.availableModels.length > 0) {
        setInstalledModels(status.availableModels);
      } else {
        const models = await fetchAvailableModels();
        setInstalledModels(models);
      }
    } catch {
      setOllamaReachable(false);
    } finally {
      setIsCheckingOllama(false);
    }
  };

  if (!isOpen) return null;

  const handleSave = () => {
    saveAIConfig(config);
    mcuAudio.playHudChirp(2400);
    onConfigSaved?.(config);
    setTestStatus("Settings saved successfully.");
    setTimeout(() => {
      onClose();
    }, 600);
  };

  const handleClearKeys = () => {
    const resetConfig: AIConfig = {
      provider: "ollama",
      openaiKey: "",
      openaiModel: "gpt-4o-mini",
      openaiVoice: "onyx",
      geminiKey: "",
      geminiModel: "gemini-3.5-flash-lite",
      ollamaModel: "qwen3:4b",
      ollamaBaseUrl: "http://127.0.0.1:11434",
      autoSpeak: true,
      continuousVoice: false,
    };
    setConfig(resetConfig);
    saveAIConfig(resetConfig);
    mcuAudio.playHudChirp(1800);
    setTestStatus("All cloud API keys removed. System configured for Local Ollama Neural Engine.");
  };

  const handleTestStudioVoice = async () => {
    if (!config.openaiKey.trim()) {
      setTestStatus("Please enter your OpenAI API key first to test Studio voices.");
      return;
    }

    setIsTestingVoice(true);
    setTestStatus("Synthesizing studio voice with OpenAI TTS...");
    try {
      const sampleText =
        config.openaiVoice === "onyx"
          ? "All systems operational. J.A.R.V.I.S. neural matrix is fully synchronized."
          : "Good to go! Friday audio matrix is online and listening.";

      const blob = await fetchOpenAITTSAudio(config.openaiKey, config.openaiVoice, sampleText);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      await audio.play();
      setTestStatus(`Playing sample in [${config.openaiVoice.toUpperCase()}] voice.`);
    } catch (err) {
      setTestStatus(`Voice Test Failed: ${err instanceof Error ? err.message : "Error connecting to OpenAI"}`);
    } finally {
      setIsTestingVoice(false);
    }
  };

  const handleTestChatCompletion = async () => {
    setIsTestingChat(true);
    setTestStatus(`Testing live connection to ${config.provider.toUpperCase()}...`);

    try {
      if (config.provider === "ollama") {
        const data = await requestAIChat({
          provider: "ollama",
          model: config.ollamaModel || "qwen3:4b",
          prompt: "Say in 5 words: TEJVION local core operational.",
          userTitle: "Sir",
          persona: "jarvis",
        });
        setTestStatus(`Ollama Connected: "${data.text}"`);
        mcuAudio.playTargetLock();
      } else if (config.provider === "openai" || config.provider === "gemini") {
        const data = await requestAIChat({
          provider: config.provider,
          model: config.provider === "openai" ? config.openaiModel : config.geminiModel,
          apiKey: config.provider === "openai" ? config.openaiKey : config.geminiKey,
          prompt: "Respond with one short sentence: TEJVION AI online, all nominal.",
          userTitle: "Gaurav",
          persona: "jarvis",
        });
        setTestStatus(`Connected: "${data.text}"`);
        mcuAudio.playTargetLock();
      } else {
        setTestStatus("Local Heuristic Mode verified: MCU speech synthesis ready.");
        mcuAudio.playTargetLock();
      }
    } catch (err) {
      setTestStatus(`Connection Failed: ${err instanceof Error ? err.message : "Network error"}`);
    } finally {
      setIsTestingChat(false);
    }
  };

  return (
    <div
      className="holo-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
    >
      <div className="holo-modal-container ai-settings-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="holo-modal-header">
          <div className="header-title-cluster">
            <span className="modal-glow-crest" aria-hidden="true">
              <BoltIcon size={18} />
            </span>
            <div>
              <h2 id="ai-settings-title" className="modal-heading">
                AI & Neural Engine Configuration
              </h2>
              <p className="modal-sub">
                Configure Local Ollama (private on-device LLM), OpenAI (GPT-4o & Studio Voices), or Google Gemini.
              </p>
            </div>
          </div>
          <button type="button" className="holo-modal-close" onClick={onClose} aria-label="Close Settings">
            ✕
          </button>
        </div>

        {/* Modal Body */}
        <div className="holo-modal-body">
          {/* Provider Selection Tabs */}
          <div className="provider-selector-cluster">
            <label className="field-label">AI Intelligence Engine Provider:</label>
            <div className="provider-pill-grid">
              {[
                {
                  id: "ollama" as AIProvider,
                  name: "Local Ollama LLM",
                  badge: "Private Local Model",
                  Icon: BoltIcon,
                },
                {
                  id: "local" as AIProvider,
                  name: "Offline Heuristic Mode",
                  badge: "100% Free / In-Browser",
                  Icon: ShieldIcon,
                },
                {
                  id: "openai" as AIProvider,
                  name: "OpenAI GPT-4o & TTS",
                  badge: "Cloud API",
                  Icon: BrainIcon,
                },
                {
                  id: "gemini" as AIProvider,
                  name: "Google Gemini",
                  badge: "Cloud API",
                  Icon: SparklesIcon,
                },
              ].map((p) => {
                const ProviderIcon = p.Icon;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`provider-card-btn ${config.provider === p.id ? "active" : ""}`}
                    onClick={() => {
                      setConfig((prev) => ({ ...prev, provider: p.id }));
                      mcuAudio.playHudChirp(2000);
                    }}
                  >
                    <span className="p-icon">
                      <ProviderIcon size={18} />
                    </span>
                    <div className="p-text">
                      <span className="p-name">{p.name}</span>
                      <span className="p-badge">{p.badge}</span>
                    </div>
                    {config.provider === p.id && <span className="p-active-dot" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* OLLAMA LOCAL CONFIGURATION */}
          {config.provider === "ollama" && (
            <div className="provider-subpanel animate-fade-in">
              <div className="ollama-status-card">
                <div className="card-top-row">
                  <span className={`status-pill-dot ${ollamaReachable ? "online" : "offline"}`} />
                  <span className="status-title">
                    {ollamaReachable ? "Ollama Service Online & Reachable" : "Ollama Service Disconnected"}
                  </span>
                  <button
                    type="button"
                    className="btn btn-xs btn-outline"
                    onClick={checkOllamaHealth}
                    disabled={isCheckingOllama}
                  >
                    <RefreshIcon size={12} />
                    <span>{isCheckingOllama ? "Checking..." : "Refresh"}</span>
                  </button>
                </div>

                {!ollamaReachable && (
                  <div className="ollama-setup-guide">
                    <p className="guide-intro">
                      Local Ollama service was not detected at <code>{config.ollamaBaseUrl || "http://127.0.0.1:11434"}</code>. Follow these safe steps to enable your local AI:
                    </p>
                    <ol className="setup-steps-list">
                      <li>
                        <strong>Install Ollama:</strong> <code>brew install ollama</code> (macOS) or download from ollama.com
                      </li>
                      <li>
                        <strong>Start the service:</strong> Run <code>ollama serve</code> in a terminal
                      </li>
                      <li>
                        <strong>Pull your local model:</strong> Run <code>ollama pull qwen3:4b</code> (or <code>llama3.2:3b</code>)
                      </li>
                    </ol>
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginTop: "1rem" }}>
                <label htmlFor="ollama-model-select" className="field-label">
                  Local Ollama Model
                </label>
                {installedModels.length > 0 ? (
                  <select
                    id="ollama-model-select"
                    className="holo-select"
                    value={config.ollamaModel || installedModels[0]}
                    onChange={(e) => setConfig((prev) => ({ ...prev, ollamaModel: e.target.value }))}
                  >
                    {installedModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="ollama-model-select"
                    type="text"
                    className="holo-input"
                    value={config.ollamaModel || "qwen3:4b"}
                    onChange={(e) => setConfig((prev) => ({ ...prev, ollamaModel: e.target.value }))}
                    placeholder="qwen3:4b"
                  />
                )}
              </div>

              <div className="form-group">
                <label htmlFor="ollama-url-input" className="field-label">
                  Ollama Service Base URL (Loopback Only)
                </label>
                <input
                  id="ollama-url-input"
                  type="text"
                  className="holo-input"
                  value={config.ollamaBaseUrl || "http://127.0.0.1:11434"}
                  onChange={(e) => setConfig((prev) => ({ ...prev, ollamaBaseUrl: e.target.value }))}
                  placeholder="http://127.0.0.1:11434"
                />
              </div>

              <div className="test-action-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleTestChatCompletion}
                  disabled={isTestingChat}
                >
                  {isTestingChat ? "Testing Connection..." : "Test Ollama Response"}
                </button>
              </div>
            </div>
          )}

          {/* OPENAI CONFIGURATION */}
          {config.provider === "openai" && (
            <div className="provider-subpanel animate-fade-in">
              <div className="form-group">
                <label htmlFor="openai-key-input" className="field-label">
                  OpenAI API Key
                </label>
                <div className="input-with-action">
                  <input
                    id="openai-key-input"
                    type={showOpenAIKey ? "text" : "password"}
                    className="holo-input"
                    placeholder="sk-proj-..."
                    value={config.openaiKey}
                    onChange={(e) => setConfig((prev) => ({ ...prev, openaiKey: e.target.value }))}
                    autoComplete="off"
                    spellCheck="false"
                  />
                  <button
                    type="button"
                    className="btn-toggle-visibility"
                    onClick={() => setShowOpenAIKey((prev) => !prev)}
                    title={showOpenAIKey ? "Hide key" : "Show key"}
                  >
                    {showOpenAIKey ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="openai-model-select" className="field-label">
                  Language Model
                </label>
                <select
                  id="openai-model-select"
                  className="holo-select"
                  value={config.openaiModel}
                  onChange={(e) => setConfig((prev) => ({ ...prev, openaiModel: e.target.value }))}
                >
                  <option value="gpt-4o-mini">gpt-4o-mini (Fast & Recommended)</option>
                  <option value="gpt-4o">gpt-4o (Omni High Intelligence)</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="openai-voice-select" className="field-label">
                  Neural TTS-1 Voice Persona
                </label>
                <select
                  id="openai-voice-select"
                  className="holo-select"
                  value={config.openaiVoice}
                  onChange={(e) => setConfig((prev) => ({ ...prev, openaiVoice: e.target.value as OpenAIVoice }))}
                >
                  <option value="onyx">Onyx (Deep, authoritative J.A.R.V.I.S. timbre)</option>
                  <option value="nova">Nova (Bright, warm Friday tone)</option>
                  <option value="echo">Echo (Balanced conversational voice)</option>
                  <option value="alloy">Alloy (Clear, articulate tone)</option>
                  <option value="fable">Fable (Warm British accent style)</option>
                  <option value="shimmer">Shimmer (Clear melodic voice)</option>
                </select>
              </div>

              <div className="test-action-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleTestStudioVoice}
                  disabled={isTestingVoice}
                >
                  <VolumeIcon size={14} />
                  <span>{isTestingVoice ? "Synthesizing..." : "Test Studio Voice"}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleTestChatCompletion}
                  disabled={isTestingChat}
                >
                  {isTestingChat ? "Testing..." : "Test Chat Completion"}
                </button>
              </div>
            </div>
          )}

          {/* GEMINI CONFIGURATION */}
          {config.provider === "gemini" && (
            <div className="provider-subpanel animate-fade-in">
              <div className="form-group">
                <label htmlFor="gemini-key-input" className="field-label">
                  Google Gemini API Key
                </label>
                <div className="input-with-action">
                  <input
                    id="gemini-key-input"
                    type={showGeminiKey ? "text" : "password"}
                    className="holo-input"
                    placeholder="AIzaSy..."
                    value={config.geminiKey}
                    onChange={(e) => setConfig((prev) => ({ ...prev, geminiKey: e.target.value }))}
                    autoComplete="off"
                    spellCheck="false"
                  />
                  <button
                    type="button"
                    className="btn-toggle-visibility"
                    onClick={() => setShowGeminiKey((prev) => !prev)}
                    title={showGeminiKey ? "Hide key" : "Show key"}
                  >
                    {showGeminiKey ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="gemini-model-select" className="field-label">
                  Gemini Model
                </label>
                <select
                  id="gemini-model-select"
                  className="holo-select"
                  value={config.geminiModel}
                  onChange={(e) => setConfig((prev) => ({ ...prev, geminiModel: e.target.value }))}
                >
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast, efficient)</option>
                </select>
              </div>

              <div className="test-action-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleTestChatCompletion}
                  disabled={isTestingChat}
                >
                  {isTestingChat ? "Testing Gemini..." : "Test Gemini Completion"}
                </button>
              </div>
            </div>
          )}

          {/* OFFLINE HEURISTIC INFO */}
          {config.provider === "local" && (
            <div className="provider-subpanel animate-fade-in">
              <div className="local-feature-box">
                <span className="check-icon">
                  <CheckIcon size={16} />
                </span>
                <div>
                  <strong>Zero Network Dependence & 100% In-Browser:</strong>
                  <p>
                    All conversational intents, productivity scheduling, and system diagnostics execute
                    entirely inside your browser using calibrated speech synthesis.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* BEHAVIORAL TOGGLES */}
          <div className="behavior-toggles-cluster">
            <label className="toggle-switch-row">
              <input
                type="checkbox"
                checked={config.autoSpeak}
                onChange={(e) => setConfig((prev) => ({ ...prev, autoSpeak: e.target.checked }))}
              />
              <span className="toggle-label-text">
                <strong>Auto-Speak Agent Responses Aloud</strong>
                <span className="toggle-sub">TEJVION speaks replies automatically through speech synthesis</span>
              </span>
            </label>

            <label className="toggle-switch-row">
              <input
                type="checkbox"
                checked={config.continuousVoice}
                onChange={(e) => setConfig((prev) => ({ ...prev, continuousVoice: e.target.checked }))}
              />
              <span className="toggle-label-text">
                <strong>Continuous Live Talking Mode</strong>
                <span className="toggle-sub">
                  Resumes microphone listening during explicit active Live Talk sessions
                </span>
              </span>
            </label>
          </div>

          {/* Test Feedback Status Banner */}
          {testStatus && (
            <div className="test-status-banner" role="status">
              <span className="status-spark">●</span>
              <span>{testStatus}</span>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="holo-modal-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClearKeys}>
            Reset to Default
          </button>
          <div className="footer-right-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleSave}>
              Save & Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AISettingsModal;
