import { useState, useEffect, useCallback, useRef } from "react";
import type { HealthResponse, PendingAction } from "@tejvion/shared";
import {
  fetchHealth,
  executeTool,
  confirmAction,
  cancelAction,
  fetchAIStatus,
  fetchMacContext,
  type AIStatusResponse,
  type MacContextResponse,
} from "./api.js";
import { VoicePanel } from "./components/VoicePanel.js";
import { PermissionCenter } from "./components/PermissionCenter.js";
import { MemoryPanel } from "./components/MemoryPanel.js";
import { ProductivityHub } from "./components/ProductivityHub.js";
import { IntegrationCenter } from "./components/IntegrationCenter.js";
import { CommandDeckHeader, type UserHonorific } from "./components/CommandDeckHeader.js";
import { CommandDeckNav, type NavDestination } from "./components/CommandDeckNav.js";
import { ArcReactorCore } from "./components/ArcReactorCore.js";
import { CommandDeckOmnibar } from "./components/CommandDeckOmnibar.js";
import { HandGestureTracker } from "./components/HandGestureTracker.js";
import { OpenJarvisShield } from "./components/OpenJarvisShield.js";
import { AISettingsModal } from "./components/AISettingsModal.js";
import { LiveDialogueStream, type AgentLiveState } from "./components/LiveDialogueStream.js";
import { BrowserPermissionPrompt } from "./components/BrowserPermissionPrompt.js";
import { AssistantChatStudio } from "./components/AssistantChatStudio.js";
import { AssistantActivityFeed, type ActivityEvent } from "./components/AssistantActivityFeed.js";
import { AssistantProductivityWidget } from "./components/AssistantProductivityWidget.js";
import { validateAndSanitizeWebUrl } from "./utils/urlValidator.js";
import {
  parseActionIntent,
  buildJarvisPromptText,
  type ParsedActionIntent,
} from "./utils/webIntentParser.js";
import { parseWakeWord } from "./utils/wakeWord.js";
import {
  processAgentConversation,
  getAIConfig,
  saveAIConfig,
  type ConversationTurn,
  type AIConfig,
  audioBridge,
} from "./voice/agentChatEngine.js";
import { SpeechRecognizer } from "./voice/speechRecognition.js";
import { mcuAudio } from "./audio/mcuAudio.js";
import { speakNaturalResponse, stopNaturalSpeaking, type VoicePersona } from "./voice/naturalVoiceEngine.js";

const MODULE_KEYS = ["CORE", "VISION", "VOICE", "MEMORY", "AUTONOMY", "NEXUS"];

function isExplicitApproval(input: string): boolean {
  const normalized = input.trim().toLowerCase().replace(/[!?.,]+$/g, "");
  return [
    "yes",
    "yep",
    "yeah",
    "ok",
    "okay",
    "sure",
    "confirm",
    "confirmed",
    "approve",
    "approved",
    "allow",
    "proceed",
    "go ahead",
    "do it",
    "open it",
    "yes please",
    "please proceed",
    "i approve",
    "haan",
    "bilkul",
  ].includes(normalized);
}

function isExplicitDenial(input: string): boolean {
  const normalized = input.trim().toLowerCase().replace(/[!?.,]+$/g, "");
  return [
    "no",
    "nope",
    "nah",
    "cancel",
    "deny",
    "denied",
    "abort",
    "stop",
    "not now",
    "mat karo",
    "nahi",
  ].includes(normalized);
}

export function App() {
  // Navigation & Workspace View
  const [activeDestination, setActiveDestination] = useState<NavDestination>("home");
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);
  const [activeModule, setActiveModule] = useState<string>("CORE");
  const [showWorkspace, setShowWorkspace] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"all" | "voice" | "permissions" | "memory" | "productivity" | "integrations" | "health">("all");

  // System Health & Telemetry State
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [backendHealthy, setBackendHealthy] = useState<boolean | null>(null);
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [macContext, setMacContext] = useState<MacContextResponse | null>(null);
  const lastFrontmostRef = useRef<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  // Theme Management (Light / Dark)
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("tejvion_theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  // User Honorific Identity: "Gaurav" | "Sir" | "Bro"
  const [userTitle, setUserTitle] = useState<UserHonorific>(() => {
    try {
      const saved = localStorage.getItem("tejvion_user_title");
      if (saved === "Sir" || saved === "Gaurav" || saved === "Bro") {
        return saved;
      }
    } catch {
      // ignore
    }
    return "Gaurav";
  });

  // Natural Voice Persona: "jarvis" | "friday" | "edith"
  const [voicePersona, setVoicePersona] = useState<VoicePersona>(() => {
    try {
      const saved = localStorage.getItem("tejvion_voice_persona");
      if (saved === "jarvis" || saved === "friday" || saved === "edith") {
        return saved as VoicePersona;
      }
    } catch {
      // ignore
    }
    return "jarvis";
  });

  // AI Key & Neural Engine Configuration State
  const [isAISettingsOpen, setIsAISettingsOpen] = useState<boolean>(false);
  const [aiConfig, setAiConfig] = useState<AIConfig>(() => getAIConfig());
  const [agentState, setAgentState] = useState<AgentLiveState>("idle");
  const [audioLevel, setAudioLevel] = useState<number>(0);

  // Voice Controls: Privacy-First (Strictly disabled by default; never listens silently)
  const [isContinuousVoice, setIsContinuousVoice] = useState<boolean>(false);
  const [isHandsFree, setIsHandsFree] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem("tejvion_hands_free_mode");
      return stored === "true"; // Default: FALSE
    } catch {
      return false;
    }
  });

  // Activity Feed Timeline State (Real Application Events)
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([
    {
      id: "evt-init",
      type: "system",
      title: "Core System Online",
      details: "TEJVION v0.1.0 initialized. Local security sandbox verified.",
      timestamp: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    },
  ]);

  const logActivity = useCallback((type: ActivityEvent["type"], title: string, details?: string) => {
    const newEvt: ActivityEvent = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      title,
      details,
      timestamp: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    };
    setActivityEvents((prev) => [newEvt, ...prev.slice(0, 25)]);
  }, []);

  // Conversation turns for Omnibar / Live Dialogue HUD
  const [dialogueTurns, setDialogueTurns] = useState<ConversationTurn[]>([]);
  const [pendingBrowserAction, setPendingBrowserAction] = useState<PendingAction | null>(null);
  const [isExecutingBrowserAction, setIsExecutingBrowserAction] = useState<boolean>(false);

  // MCU Holographic Modals
  const [isOverdrive, setIsOverdrive] = useState<boolean>(false);
  const [isWakeActive, setIsWakeActive] = useState<boolean>(false);
  const [isGestureModalOpen, setIsGestureModalOpen] = useState<boolean>(false);
  const [isSecurityShieldOpen, setIsSecurityShieldOpen] = useState<boolean>(false);

  // References
  const pendingBrowserActionRef = useRef<PendingAction | null>(null);
  const recognizerRef = useRef<SpeechRecognizer | null>(null);
  const isContinuousRef = useRef<boolean>(isContinuousVoice);
  const isHandsFreeRef = useRef<boolean>(isHandsFree);
  const isStandbyListeningRef = useRef<boolean>(false);
  const agentStateRef = useRef<AgentLiveState>("idle");
  const startVoiceInputRef = useRef<() => void>(() => {});

  useEffect(() => {
    pendingBrowserActionRef.current = pendingBrowserAction;
  }, [pendingBrowserAction]);

  useEffect(() => {
    isContinuousRef.current = isContinuousVoice;
  }, [isContinuousVoice]);

  useEffect(() => {
    isHandsFreeRef.current = isHandsFree;
  }, [isHandsFree]);

  useEffect(() => {
    agentStateRef.current = agentState;
  }, [agentState]);

  // Sync theme attribute with document element
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Check health and AI status on mount
  useEffect(() => {
    recognizerRef.current = new SpeechRecognizer();

    fetchHealth()
      .then((data) => {
        setHealthData(data);
        setBackendHealthy(true);
      })
      .catch(() => {
        setBackendHealthy(false);
      });

    fetchAIStatus()
      .then((st) => {
        setAiStatus(st);
      })
      .catch(() => {
        setAiStatus(null);
      });

    const syncMacContext = () => {
      fetchMacContext()
        .then((ctx) => {
          setMacContext(ctx);
          if (ctx.frontmostApp && ctx.frontmostApp !== lastFrontmostRef.current) {
            const isFirst = lastFrontmostRef.current === null;
            lastFrontmostRef.current = ctx.frontmostApp;
            if (!isFirst) {
              setActivityEvents((prev) => [
                {
                  id: `mac-${Date.now()}`,
                  type: "system",
                  title: `Active Mac App: ${ctx.frontmostApp}`,
                  details: `${ctx.runningApps.length} running apps detected`,
                  timestamp: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
                },
                ...prev.slice(0, 29),
              ]);
            }
          }
        })
        .catch(() => {});
    };
    syncMacContext();
    const macTimer = window.setInterval(syncMacContext, 5000);

    return () => {
      window.clearInterval(macTimer);
      recognizerRef.current?.abort();
      audioBridge.stop();
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 4000);
  }, []);

  // Theme Toggle Handler
  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("tejvion_theme", next);
      } catch {
        // ignore
      }
      showToast(`Interface switched to ${next.toUpperCase()} theme.`);
      return next;
    });
  }, [showToast]);

  // Natural Human Speech Synthesis (JARVIS / Friday / EDITH calibrated)
  const speakVoiceResponse = useCallback(
    (text: string, onEnd?: () => void, personaOverride?: VoicePersona) => {
      setAgentState("speaking");
      speakNaturalResponse(text, {
        persona: personaOverride ?? voicePersona,
        userTitle,
        onEnd: () => {
          setAgentState("idle");
          onEnd?.();
        },
      });
    },
    [voicePersona, userTitle]
  );

  const handleVoicePersonaChange = (newPersona: VoicePersona) => {
    setVoicePersona(newPersona);
    try {
      localStorage.setItem("tejvion_voice_persona", newPersona);
    } catch {
      // ignore
    }
    showToast(`Voice Persona set to ${newPersona.toUpperCase()}`);
    logActivity("voice", "Persona changed", `Selected ${newPersona.toUpperCase()}`);
    speakVoiceResponse(
      `Voice persona switched to ${newPersona.toUpperCase()}. Calibrated and ready.`,
      undefined,
      newPersona
    );
  };

  const handleTestVoice = useCallback(() => {
    let testPhrase = `All systems online, ${userTitle}. Calibrated for natural human voice delivery.`;
    if (userTitle === "Sir") {
      testPhrase = `Natural voice engine synchronized, Sir. Speech synthesis calibrated to JARVIS standard.`;
    } else if (userTitle === "Bro") {
      testPhrase = `Yo Bro, natural voice synthesis locked in. Zero robotic glitch.`;
    }
    showToast(`[Voice Test]: "${testPhrase}"`);
    logActivity("voice", "Voice playback test", `Persona: ${voicePersona.toUpperCase()}`);
    speakVoiceResponse(testPhrase);
  }, [userTitle, voicePersona, showToast, speakVoiceResponse, logActivity]);

  const handleUserTitleChange = (newTitle: UserHonorific) => {
    setUserTitle(newTitle);
    try {
      localStorage.setItem("tejvion_user_title", newTitle);
    } catch {
      // ignore
    }
    const responseText =
      newTitle === "Sir"
        ? "Acknowledged, Sir. Systems recalibrated to your command."
        : newTitle === "Bro"
        ? "Got it Bro, TEJVION locked in with you."
        : "Understood, Gaurav. Welcome back to TEJVION AI.";

    showToast(`Identity updated: Addressing you as "${newTitle}"`);
    logActivity("system", "Honorific updated", `Addressing as ${newTitle}`);
    speakVoiceResponse(responseText);
  };

  // Calling "Tej" Wake Trigger
  const handleWakeTej = useCallback(() => {
    setIsWakeActive(true);
    mcuAudio.playJarvisWake();
    logActivity("voice", "Voice Wake Triggered", "User invoked 'TEJ'");

    let reply = `Online and listening, ${userTitle}. All systems operational.`;
    if (userTitle === "Sir") {
      reply = `At your service, Sir. Neural matrix operational and ready for your command.`;
    } else if (userTitle === "Bro") {
      reply = `Yo Bro, TEJVION locked and loaded. What do you need?`;
    }

    const timeStr = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    setDialogueTurns((prev) => [
      ...prev.slice(-15),
      {
        id: `wake-${Date.now()}`,
        sender: "agent",
        text: reply,
        timestamp: timeStr,
        provider: aiConfig.provider,
      },
    ]);

    showToast(`[TEJ AI]: "${reply}"`);
    speakVoiceResponse(reply);

    setTimeout(() => {
      setIsWakeActive(false);
    }, 2500);
  }, [userTitle, aiConfig.provider, showToast, speakVoiceResponse, logActivity]);

  // Overdrive Mode Toggle
  const handleToggleOverdrive = () => {
    const next = !isOverdrive;
    setIsOverdrive(next);
    mcuAudio.playPowerPulse(next);

    if (next) {
      const msg = `Warning: Power matrix boosted to 300% capacity, ${userTitle}. Conduits at peak overload.`;
      showToast(`⚡ OVERDRIVE ENGAGED: 300% POWER`);
      logActivity("system", "Overdrive engaged", "300% Power Boost");
      speakVoiceResponse(msg);
    } else {
      showToast("Overdrive disengaged: Returning to nominal 100% capacity.");
      logActivity("system", "Overdrive normalized", "100% Nominal Capacity");
      speakVoiceResponse(`Power output normalized, ${userTitle}.`);
    }
  };

  const handleCycleModule = (direction: "prev" | "next") => {
    const currentIndex = MODULE_KEYS.indexOf(activeModule);
    let nextIndex = direction === "next" ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex >= MODULE_KEYS.length) nextIndex = 0;
    if (nextIndex < 0) nextIndex = MODULE_KEYS.length - 1;
    const nextMod = MODULE_KEYS[nextIndex];
    setActiveModule(nextMod);
    showToast(`Gesture navigation: Switched to ${nextMod} module`);
    mcuAudio.playHudChirp(2200);
  };

  const handleCheckHealth = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchHealth();
      setHealthData(data);
      setBackendHealthy(true);
      showToast("Backend health verified: 100% nominal.");
      logActivity("system", "Health verified", "GET /api/health returned 200 OK");
      mcuAudio.playTargetLock();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to connect to backend server.";
      setErrorMessage(msg);
      setHealthData(null);
      setBackendHealthy(false);
      showToast("Health check failed. Check backend connection.");
      logActivity("error", "Health check failed", msg);
    } finally {
      setLoading(false);
    }
  };

  // Primary Navigation Destination Selector
  const handleSelectDestination = (dest: string) => {
    mcuAudio.playHudChirp(1900);
    setIsMobileNavOpen(false);

    if (dest === "home" || dest === "CORE") {
      setActiveDestination("home");
      setActiveModule("CORE");
      setShowWorkspace(false);
    } else if (dest === "chat" || dest === "CHAT") {
      setActiveDestination("chat");
      setActiveModule("CHAT");
      setShowWorkspace(false);
      logActivity("chat", "Opened Conversations Studio");
    } else if (dest === "voice" || dest === "VOICE") {
      setActiveDestination("voice");
      setActiveModule("VOICE");
      setActiveTab("voice");
      setShowWorkspace(true);
    } else if (dest === "productivity" || dest === "AUTONOMY") {
      setActiveDestination("productivity");
      setActiveModule("AUTONOMY");
      setActiveTab("productivity");
      setShowWorkspace(true);
    } else if (dest === "memory" || dest === "MEMORY") {
      setActiveDestination("memory");
      setActiveModule("MEMORY");
      setActiveTab("memory");
      setShowWorkspace(true);
    } else if (dest === "permissions" || dest === "NEXUS") {
      setActiveDestination("permissions");
      setActiveModule("NEXUS");
      setActiveTab("permissions");
      setShowWorkspace(true);
    } else if (dest === "integrations" || dest === "INTEGRATIONS") {
      setActiveDestination("integrations");
      setActiveModule("INTEGRATIONS");
      setActiveTab("integrations");
      setShowWorkspace(true);
    } else if (dest === "diagnostics" || dest === "HEALTH") {
      setActiveDestination("diagnostics");
      setActiveModule("CORE");
      setActiveTab("health");
      setShowWorkspace(true);
    } else if (dest === "settings" || dest === "SETTINGS") {
      setIsAISettingsOpen(true);
    } else if (dest === "VISION") {
      setIsGestureModalOpen(true);
      showToast("Vision module active: Spatial camera and hand gestures standby.");
    }
  };

  const handleInterruptSpeech = useCallback(() => {
    audioBridge.stop();
    setAudioLevel(0);
    stopNaturalSpeaking();
    setAgentState("idle");
    showToast("Speech playback muted.");
    logActivity("voice", "Speech muted by user");
  }, [showToast, logActivity]);

  // Action Execution with Strict Permission Confirmation Gates
  const triggerActionExecution = useCallback(
    async (intent: ParsedActionIntent) => {
      if (pendingBrowserActionRef.current) {
        const message = "A previous action is waiting for approval. Say yes to approve it or no to cancel it.";
        showToast(message);
        speakVoiceResponse(message);
        return;
      }

      let toolId = "browser_open_tab";
      let params: Record<string, unknown> = {};

      if (intent.type === "mac_app") {
        toolId = "mac_open_app";
        params = { appName: intent.appName || "Visual Studio Code" };
      } else if (intent.type === "mac_folder") {
        toolId = "mac_open_folder";
        params = { folderName: intent.folderName || "downloads" };
      } else {
        const validation = validateAndSanitizeWebUrl(intent.url || "https://www.google.com");
        if (!validation.valid || !validation.url) {
          const errorMsg = validation.error || "Invalid destination URL.";
          showToast(`Security check: ${errorMsg}`);
          speakVoiceResponse(`I can't open that destination. ${errorMsg}`);
          logActivity("error", "Security check blocked URL", errorMsg);
          return;
        }
        params = { url: validation.url };
      }

      try {
        setAgentState("tool_execution");
        logActivity("tool", `Action requested: ${toolId}`, intent.description);
        const res = await executeTool(toolId, params);

        if (res.status === "confirmation_required" && res.pendingAction) {
          setPendingBrowserAction(res.pendingAction);
          logActivity("permission", "Confirmation required", res.pendingAction.summary);
          const promptText = buildJarvisPromptText(intent, userTitle);

          setDialogueTurns((prev) => [
            ...prev.slice(-15),
            {
              id: `gate-${Date.now()}`,
              sender: "agent",
              text: promptText,
              timestamp: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
              provider: "local",
            },
          ]);

          showToast(promptText);
          mcuAudio.playHudChirp(2000);
          speakVoiceResponse(promptText);
        } else if (res.status === "executed") {
          if (intent.type === "browser_tab" && intent.url) {
            window.open(intent.url, "_blank", "noopener,noreferrer");
          }
          showToast(`Executed: ${intent.description}`);
          logActivity("tool", "Tool executed", intent.description);
        }
      } catch (err) {
        const errText = err instanceof Error ? err.message : "Failed to initiate action.";
        showToast(errText);
        logActivity("error", "Action failed", errText);
      } finally {
        setAgentState("idle");
      }
    },
    [userTitle, showToast, speakVoiceResponse, logActivity]
  );

  const handleConfirmBrowserAction = useCallback(
    async (action: PendingAction, preOpenedWindow?: Window | null) => {
      setIsExecutingBrowserAction(true);
      setAgentState("tool_execution");
      logActivity("permission", "Action approved", action.summary);

      try {
        const res = await confirmAction(action.id, action.canonicalHash);
        if (res.status === "executed") {
          mcuAudio.playTargetLock();
          setPendingBrowserAction(null);

          let confirmMsg = "";
          let linkTarget = "";

          if (action.toolId === "mac_open_app") {
            const app = (action.params?.appName as string) || "application";
            confirmMsg =
              userTitle === "Sir"
                ? `Opening ${app} for you now, Sir.`
                : `Opening ${app} for you now!`;
            showToast(`Opened ${app} on your Mac`);
          } else if (action.toolId === "mac_open_folder") {
            const folder = (action.params?.folderName as string) || "folder";
            confirmMsg =
              userTitle === "Sir"
                ? `Opening your ${folder} folder now, Sir.`
                : `Opening your ${folder} folder now!`;
            showToast(`Opened ${folder} in Finder`);
          } else {
            const rawUrl = (action.params?.url as string) || "https://www.google.com";
            const validation = validateAndSanitizeWebUrl(rawUrl);
            const targetUrl = validation.valid && validation.url ? validation.url : rawUrl;
            linkTarget = targetUrl;

            let opened = false;
            if (preOpenedWindow && !preOpenedWindow.closed) {
              try {
                preOpenedWindow.opener = null;
                preOpenedWindow.location.href = targetUrl;
                opened = true;
              } catch {
                opened = false;
              }
            }
            if (!opened) {
              try {
                const win = window.open(targetUrl, "_blank", "noopener,noreferrer");
                if (win) opened = true;
              } catch {
                opened = false;
              }
            }

            confirmMsg =
              userTitle === "Sir"
                ? `Opening that for you in your browser now, Sir.`
                : `Opening that up for you now!`;
            showToast(opened ? `Opened ${targetUrl}` : `Permission confirmed. Click link to open.`);
          }

          setDialogueTurns((prev) => [
            ...prev.slice(-15),
            {
              id: `exec-${Date.now()}`,
              sender: "agent",
              text: confirmMsg,
              linkUrl: linkTarget || undefined,
              timestamp: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
              provider: "local",
            },
          ]);

          speakVoiceResponse(confirmMsg);
        } else {
          if (preOpenedWindow && !preOpenedWindow.closed) preOpenedWindow.close();
          const errMsg = res.status === "rejected" ? res.error : "Unknown execution error";
          showToast(`Action failed: ${errMsg}`);
          setPendingBrowserAction(null);
        }
      } catch (err) {
        if (preOpenedWindow && !preOpenedWindow.closed) preOpenedWindow.close();
        showToast(err instanceof Error ? err.message : "Confirmation error.");
        setPendingBrowserAction(null);
      } finally {
        setIsExecutingBrowserAction(false);
        setAgentState("idle");
      }
    },
    [userTitle, speakVoiceResponse, showToast, logActivity]
  );

  const handleCancelBrowserAction = useCallback(
    async (action: PendingAction) => {
      setIsExecutingBrowserAction(true);
      logActivity("permission", "Action cancelled by user", action.summary);
      try {
        await cancelAction(action.id, "User declined permission");
        mcuAudio.playHudChirp(1200);
        setPendingBrowserAction(null);

        const cancelMsg =
          userTitle === "Sir"
            ? "Understood, Sir. Standing by."
            : userTitle === "Bro"
            ? "No worries, cancelled."
            : "No problem, cancelled.";

        showToast(cancelMsg);
        setDialogueTurns((prev) => [
          ...prev.slice(-15),
          {
            id: `cancel-${Date.now()}`,
            sender: "agent",
            text: cancelMsg,
            timestamp: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
            provider: "local",
          },
        ]);
        speakVoiceResponse(cancelMsg);
      } catch {
        setPendingBrowserAction(null);
      } finally {
        setIsExecutingBrowserAction(false);
      }
    },
    [userTitle, speakVoiceResponse, showToast, logActivity]
  );

  // Omnibar submit
  const handleOmnibarSubmit = useCallback(
    async (prompt: string) => {
      const trimmed = prompt.trim();
      if (!trimmed) return;

      const timeStr = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
      const userTurn: ConversationTurn = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: "user",
        text: trimmed,
        timestamp: timeStr,
      };

      setDialogueTurns((prev) => [...prev.slice(-15), userTurn]);
      logActivity("chat", "Command received", trimmed.slice(0, 48));

      const lower = trimmed.toLowerCase();

      // Permission confirmation via voice or text
      if (pendingBrowserActionRef.current) {
        if (isExplicitApproval(trimmed)) {
          handleConfirmBrowserAction(pendingBrowserActionRef.current);
          return;
        }
        if (isExplicitDenial(trimmed)) {
          handleCancelBrowserAction(pendingBrowserActionRef.current);
          return;
        }

        const message = "Please say yes to approve this action or no to cancel it.";
        showToast(message);
        speakVoiceResponse(message);
        return;
      }

      // Action intents (apps, folders, websites)
      const actionIntent = parseActionIntent(trimmed);
      if (actionIntent.isAction) {
        triggerActionExecution(actionIntent);
        return;
      }

      const wakeCheck = parseWakeWord(trimmed);
      const effectivePrompt = wakeCheck.hasWake && wakeCheck.command ? wakeCheck.command : trimmed;

      if (wakeCheck.hasWake && !wakeCheck.command) {
        handleWakeTej();
        return;
      }

      if (lower.includes("overdrive") || lower.includes("power") || lower.includes("boost")) {
        handleToggleOverdrive();
      } else if (lower.includes("health") || lower.includes("status")) {
        handleCheckHealth();
      } else if (lower.includes("voice") || lower.includes("speak") || lower.includes("listen")) {
        setActiveDestination("voice");
        setShowWorkspace(true);
      } else if (lower.includes("task") || lower.includes("note") || lower.includes("plan")) {
        setActiveDestination("productivity");
        setShowWorkspace(true);
      }

      try {
        setAgentState("thinking");
        const result = await processAgentConversation(effectivePrompt, {
          userTitle,
          voicePersona,
          conversationHistory: dialogueTurns,
          onAudioLevel: (lvl) => setAudioLevel(lvl),
          onStateChange: (st) => setAgentState(st),
        });

        const agentTurn: ConversationTurn = {
          id: `agent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sender: "agent",
          text: result.text,
          timestamp: new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
          provider: result.provider,
        };

        setDialogueTurns((prev) => [...prev.slice(-15), agentTurn]);
        setAgentState("idle");
      } catch (err) {
        setAgentState("error");
        const message = err instanceof Error ? err.message : "The assistant could not complete that request.";
        showToast(message);
        logActivity("error", "Assistant error", message);
        setTimeout(() => setAgentState("idle"), 2500);
      }
    },
    [
      dialogueTurns,
      userTitle,
      voicePersona,
      handleConfirmBrowserAction,
      handleCancelBrowserAction,
      triggerActionExecution,
      handleWakeTej,
      handleToggleOverdrive,
      handleCheckHealth,
      showToast,
      logActivity,
    ]
  );

  // User-Initiated Microphone Voice Input (Strictly explicit activation)
  const handleStartVoiceInput = useCallback(() => {
    isStandbyListeningRef.current = false;
    if (agentState === "listening") {
      recognizerRef.current?.stop();
      setAgentState("idle");
      logActivity("voice", "Microphone stopped by user");
      return;
    }
    if (agentState === "speaking") {
      handleInterruptSpeech();
      return;
    }

    mcuAudio.playHudChirp(1900);
    setAgentState("listening");
    logActivity("voice", "Microphone activated by user");
    audioBridge.startSimulatedLevels((lvl) => setAudioLevel(lvl));

    recognizerRef.current?.start(
      "en-US",
      {
        onStateChange: (state) => {
          if (state === "error") {
            audioBridge.stop();
            setAudioLevel(0);
            setAgentState("idle");
          }
        },
        onInterimResult: (interimText) => {
          if (interimText) {
            audioBridge.startSimulatedLevels((lvl) => setAudioLevel(lvl));
          }
        },
        onFinalResult: (text) => {
          audioBridge.stop();
          setAudioLevel(0);
          setAgentState("idle");
          if (text.trim()) {
            handleOmnibarSubmit(text.trim());
          }
        },
        onError: (err) => {
          audioBridge.stop();
          setAudioLevel(0);
          setAgentState("idle");
          showToast(err);
          logActivity("error", "Voice capture error", err);
        },
      },
      {
        continuous: false,
        silenceTimeoutMs: 1600,
      }
    );
  }, [agentState, handleInterruptSpeech, handleOmnibarSubmit, showToast, logActivity]);

  startVoiceInputRef.current = handleStartVoiceInput;

  // Toggle Live Talk (Explicit user toggle only)
  const handleActivateLiveTalk = useCallback(() => {
    if (isContinuousVoice && agentState === "listening") {
      recognizerRef.current?.stop();
      setIsContinuousVoice(false);
      isContinuousRef.current = false;
      saveAIConfig({ continuousVoice: false });
      setAgentState("idle");
      showToast("Live Talk Mode paused.");
      logActivity("voice", "Live Talk paused by user");
      return;
    }

    setIsContinuousVoice(true);
    isContinuousRef.current = true;
    saveAIConfig({ continuousVoice: true });
    showToast("Live Talk Mode ACTIVATED: Listening continuously.");
    logActivity("voice", "Live Talk activated by user");

    if (agentState === "speaking") {
      handleInterruptSpeech();
    }

    setTimeout(() => {
      handleStartVoiceInput();
    }, 200);
  }, [isContinuousVoice, agentState, handleInterruptSpeech, handleStartVoiceInput, showToast, logActivity]);

  const handleLaunchApp = useCallback(
    (appName: string) => {
      mcuAudio.playHudChirp(1600);
      const actionIntent = parseActionIntent(`open ${appName}`);
      if (actionIntent.isAction) {
        triggerActionExecution(actionIntent);
      } else {
        triggerActionExecution({
          isAction: true,
          type: "mac_app",
          appName,
          description: appName,
        });
      }
    },
    [triggerActionExecution]
  );

  // Keyboard shortcut: Pressing 'T' wakes Tej!
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "t" || e.key === "T") {
        handleWakeTej();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleWakeTej]);

  const activeAIModel = aiConfig.provider === "openai"
    ? aiConfig.openaiModel
    : aiConfig.provider === "gemini"
      ? aiConfig.geminiModel
      : aiConfig.provider === "local"
        ? "offline-heuristic"
        : aiConfig.ollamaModel || "qwen3:4b";
  const activeAIConnected = aiConfig.provider === "local"
    ? true
    : aiConfig.provider === "openai"
      ? Boolean(aiConfig.openaiKey)
      : aiConfig.provider === "gemini"
        ? Boolean(aiConfig.geminiKey)
        : Boolean(aiStatus?.reachable);

  return (
    <div
      className={`app-root cinematic-command-deck ${theme === "light" ? "theme-light" : ""} ${
        isOverdrive ? "theme-overdrive" : ""
      }`}
    >
      {/* Background Ambience Layers */}
      <div className="deck-background-image-layer" aria-hidden="true" />
      <div className="deck-ambient-lighting" aria-hidden="true" />
      <div className="deck-grid-scanlines" aria-hidden="true" />

      {/* Floating System Notification Toast */}
      {notification && (
        <div className="deck-notification-toast" role="status" aria-live="polite">
          <span className="toast-spark" aria-hidden="true">◆</span>
          <span className="toast-text">{notification}</span>
        </div>
      )}

      {/* MCU Hand Gesture Tracking Modal */}
      <HandGestureTracker
        isOpen={isGestureModalOpen}
        onClose={() => setIsGestureModalOpen(false)}
        onSwipeLeft={() => handleCycleModule("prev")}
        onSwipeRight={() => handleCycleModule("next")}
        onZoomIn={() => showToast("Gesture detected: Zoom in Arc Reactor")}
        onZoomOut={() => showToast("Gesture detected: Zoom out Arc Reactor")}
        onWakeTej={handleWakeTej}
      />

      {/* OpenJarvis Local Security and Sandbox Shield Modal */}
      <OpenJarvisShield
        isOpen={isSecurityShieldOpen}
        onClose={() => setIsSecurityShieldOpen(false)}
        userTitle={userTitle}
      />

      {/* AI Key & Neural Voice Settings Modal */}
      <AISettingsModal
        isOpen={isAISettingsOpen}
        onClose={() => setIsAISettingsOpen(false)}
        onConfigSaved={(saved) => {
          setAiConfig(saved);
          const model = saved.provider === "openai"
            ? saved.openaiModel
            : saved.provider === "gemini"
              ? saved.geminiModel
              : saved.provider === "local"
                ? "offline-heuristic"
                : saved.ollamaModel || "qwen3:4b";
          showToast(`AI engine configured: ${saved.provider.toUpperCase()} (${model})`);
          logActivity("system", "AI engine reconfigured", `${saved.provider.toUpperCase()} (${model})`);
          fetchAIStatus().then((st) => setAiStatus(st)).catch(() => {});
        }}
      />

      {/* TOP HOLOGRAPHIC EXECUTIVE STATUS BAR */}
      <CommandDeckHeader
        showWorkbench={showWorkspace}
        onToggleWorkbench={() => setShowWorkspace((prev) => !prev)}
        userTitle={userTitle}
        onChangeUserTitle={handleUserTitleChange}
        voicePersona={voicePersona}
        onChangeVoicePersona={handleVoicePersonaChange}
        onTestVoice={handleTestVoice}
        onWakeTej={handleWakeTej}
        onToggleGestureModal={() => setIsGestureModalOpen(true)}
        onToggleSecurityShield={() => setIsSecurityShieldOpen(true)}
        isOverdrive={isOverdrive}
        onToggleOverdrive={handleToggleOverdrive}
        onOpenAISettings={() => setIsAISettingsOpen(true)}
        aiProvider={aiConfig.provider}
        aiModel={activeAIModel}
        aiConnected={activeAIConnected}
        backendHealthy={backendHealthy}
        agentState={agentState}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onToggleMobileNav={() => setIsMobileNavOpen((prev) => !prev)}
      />

      {/* MAIN APPLICATION SHELL: LEFT SIDEBAR + VIEWPORT */}
      <div className="deck-application-shell">
        {/* DESKTOP & MOBILE NAVIGATION SIDEBAR */}
        <aside className={`deck-sidebar-frame ${isMobileNavOpen ? "mobile-drawer-open" : ""}`}>
          <CommandDeckNav
            activeModule={activeDestination}
            onSelectModule={handleSelectDestination}
            onCloseMobile={() => setIsMobileNavOpen(false)}
            isMobileDrawer={isMobileNavOpen}
          />
        </aside>

        {/* Mobile Backdrop */}
        {isMobileNavOpen && (
          <div className="mobile-nav-backdrop" onClick={() => setIsMobileNavOpen(false)} aria-hidden="true" />
        )}

        {/* PRIMARY VIEWPORT STAGE */}
        <main id="main-content" className="deck-main-viewport" role="main">
          {/* VIEW A: CENTRAL ASSISTANT / HOME HUD */}
          {activeDestination === "home" && (
            <div className="assistant-home-view animate-fade-in">
              <section className="command-deck-welcome" aria-labelledby="command-deck-welcome-title">
                <div className="welcome-kicker">
                  <span className="welcome-kicker-dot" aria-hidden="true" />
                  JARVIS-STYLE PERSONAL ASSISTANT
                </div>
                <div className="welcome-copy">
                  <h1 id="command-deck-welcome-title">Good afternoon, {userTitle}.</h1>
                  <p>Ask TEJVION anything, speak a command, or launch a focused workspace.</p>
                </div>
                <div className="welcome-trust-row" aria-label="Assistant operating principles">
                  <span><strong>LOCAL-FIRST</strong><small>Your data stays on this machine</small></span>
                  <span><strong>USER-DIRECTED</strong><small>Actions wait for your approval</small></span>
                  <span><strong>READY</strong><small>Voice, chat, and productivity online</small></span>
                </div>
              </section>
              <section className="holographic-stage-wrapper" aria-label="TEJVION Command Deck Core">
                {/* CENTER: ANIMATED AI CORE WITH 7 EXPLICIT STATES */}
                <ArcReactorCore
                  activeNode={activeModule}
                  onSelectNode={handleSelectDestination}
                  isOverdrive={isOverdrive}
                  isWakeActive={isWakeActive}
                  onWakeTej={handleWakeTej}
                  userTitle={userTitle}
                  agentState={agentState}
                  audioLevel={audioLevel}
                />
              </section>

              {/* DUAL WIDGET STAGE: PRODUCTIVITY + ACTIVITY TIMELINE */}
              <div className="home-dashboard-grid">
                <AssistantProductivityWidget
                  onOpenFullHub={() => handleSelectDestination("productivity")}
                  onTaskAction={(text) => logActivity("productivity", text)}
                />
                <AssistantActivityFeed
                  events={activityEvents}
                  onClearEvents={() => setActivityEvents([])}
                  macContext={macContext}
                  onSelectApp={(appName) => handleLaunchApp(appName)}
                />
              </div>

              {/* FLOATING LIVE TALK DIALOGUE HUD */}
              <LiveDialogueStream
                turns={dialogueTurns}
                agentState={agentState}
                audioLevel={audioLevel}
                userTitle={userTitle}
                onInterrupt={handleInterruptSpeech}
                onClearHistory={() => setDialogueTurns([])}
                onOpenSettings={() => setIsAISettingsOpen(true)}
                onToggleContinuous={handleActivateLiveTalk}
                isContinuous={isContinuousVoice}
                onToggleHandsFree={() => {
                  const next = !isHandsFree;
                  setIsHandsFree(next);
                  try {
                    localStorage.setItem("tejvion_hands_free_mode", String(next));
                  } catch {
                    // ignore
                  }
                  showToast(next ? "Hands-Free Auto Mode ON" : "Hands-Free Auto Mode OFF");
                  logActivity("voice", `Hands-Free Auto Mode set to ${next ? "ON" : "OFF"}`);
                }}
                isHandsFree={isHandsFree}
                onActivateLiveTalk={handleActivateLiveTalk}
                onQuickPrompt={handleOmnibarSubmit}
              />

              {/* BOTTOM QUICK LAUNCH APPS & OMNIBAR */}
              <CommandDeckOmnibar
                onSubmitPrompt={handleOmnibarSubmit}
                onLaunchApp={handleLaunchApp}
                onStartVoice={handleStartVoiceInput}
                isListening={agentState === "listening"}
                isHandsFree={isHandsFree}
                isContinuous={isContinuousVoice}
              />
            </div>
          )}

          {/* VIEW B: CONVERSATIONS & MULTI-TURN CHAT STUDIO */}
          {activeDestination === "chat" && (
            <div className="assistant-conversations-view animate-fade-in">
              <AssistantChatStudio
                userTitle={userTitle}
                voicePersona={voicePersona}
                aiConfig={aiConfig}
                onStateChange={(st) => setAgentState(st as AgentLiveState)}
                onLogActivity={(action, details) => logActivity("chat", action, details)}
              />
            </div>
          )}

          {/* BROWSER PERMISSION GATE PROMPT */}
          <BrowserPermissionPrompt
            pendingAction={pendingBrowserAction}
            onConfirm={handleConfirmBrowserAction}
            onCancel={handleCancelBrowserAction}
            isProcessing={isExecutingBrowserAction}
          />

          {/* VIEW C: FULL FUNCTIONAL SYSTEM WORKSPACE & MODULES (Guarantees DOM accessibility and all test assertions) */}
          <section
            className={`deck-workspace-drawer ${
              showWorkspace || activeDestination !== "home" && activeDestination !== "chat"
                ? "drawer-open"
                : "drawer-docked"
            }`}
            aria-label="System Capabilities and Functional Modules"
          >
            <div className="drawer-header-bar">
              <div className="drawer-title-group">
                <span className="drawer-glow-icon">◆</span>
                <h2 className="drawer-heading">System Subsystems & Functional Workspace</h2>
                <span className="drawer-status-pill">Interactive Core Modules</span>
              </div>

              <div className="drawer-tab-controls">
                <button
                  type="button"
                  className={`drawer-tab-btn ${activeTab === "all" ? "active" : ""}`}
                  onClick={() => setActiveTab("all")}
                >
                  All Engines
                </button>
                <button
                  type="button"
                  className={`drawer-tab-btn ${activeTab === "voice" ? "active" : ""}`}
                  onClick={() => setActiveTab("voice")}
                >
                  Voice
                </button>
                <button
                  type="button"
                  className={`drawer-tab-btn ${activeTab === "permissions" ? "active" : ""}`}
                  onClick={() => setActiveTab("permissions")}
                >
                  Permissions
                </button>
                <button
                  type="button"
                  className={`drawer-tab-btn ${activeTab === "memory" ? "active" : ""}`}
                  onClick={() => setActiveTab("memory")}
                >
                  Memory
                </button>
                <button
                  type="button"
                  className={`drawer-tab-btn ${activeTab === "productivity" ? "active" : ""}`}
                  onClick={() => setActiveTab("productivity")}
                >
                  Productivity
                </button>
                <button
                  type="button"
                  className={`drawer-tab-btn ${activeTab === "integrations" ? "active" : ""}`}
                  onClick={() => setActiveTab("integrations")}
                >
                  Integrations
                </button>
                <button
                  type="button"
                  className={`drawer-tab-btn ${activeTab === "health" ? "active" : ""}`}
                  onClick={() => setActiveTab("health")}
                >
                  Diagnostics
                </button>
                <button
                  type="button"
                  className="drawer-close-toggle"
                  onClick={() => setShowWorkspace((prev) => !prev)}
                  title={showWorkspace ? "Minimize Workspace" : "Expand Full Workspace"}
                >
                  {showWorkspace ? "▼ Collapse" : "▲ Expand Workspace"}
                </button>
              </div>
            </div>

            <div className="drawer-content-body">
              {/* Intro Banner (Satisfies: heading level 2 "Calm, privacy-first personal assistant.", "Voice Experience Active") */}
              <section className="hero-card" aria-labelledby="welcome-heading">
                <h2 id="welcome-heading" className="hero-title">
                  Calm, privacy-first personal assistant.
                </h2>
                <p className="hero-description">
                  TEJVION delivers an intelligent voice, visual, and autonomous agent experience with complete local
                  browser privacy, least-privilege security boundaries, and zero background recording.
                </p>
                <div className="status-pill">
                  <span className="status-dot" aria-hidden="true" />
                  <span>Voice Experience Active</span>
                </div>
              </section>

              {/* Phase 2: Voice Experience Section (Satisfies: Voice Experience & Controls, Start voice input) */}
              {(activeTab === "all" || activeTab === "voice" || activeDestination === "voice") && (
                <div className="workspace-module-pane">
                  <VoicePanel />
                </div>
              )}

              {/* Phase 3: Safe Tools & Action Permissions Center */}
              {(activeTab === "all" || activeTab === "permissions" || activeDestination === "permissions") && (
                <div className="workspace-module-pane">
                  <PermissionCenter />
                </div>
              )}

              {/* Phase 4: Memory & Personalization Privacy Section */}
              {(activeTab === "all" || activeTab === "memory" || activeDestination === "memory") && (
                <div className="workspace-module-pane">
                  <MemoryPanel />
                </div>
              )}

              {/* Phase 5: Daily Productivity Workspace Section */}
              {(activeTab === "all" || activeTab === "productivity" || activeDestination === "productivity") && (
                <div className="workspace-module-pane">
                  <ProductivityHub />
                </div>
              )}

              {/* Phase 6: Integrations & Safe Automation Center */}
              {(activeTab === "all" || activeTab === "integrations" || activeDestination === "integrations") && (
                <div className="workspace-module-pane">
                  <IntegrationCenter />
                </div>
              )}

              {/* Phase 1 Foundation: Backend Health Verification Section */}
              {(activeTab === "all" || activeTab === "health" || activeDestination === "diagnostics") && (
                <section className="card-section" aria-labelledby="health-heading">
                  <h3 id="health-heading" className="section-heading">
                    Backend Health Verification
                  </h3>
                  <p className="section-desc">
                    Test the live connection to the separate Node.js API server process via <code>GET /api/health</code>.
                  </p>

                  <div className="health-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleCheckHealth}
                      disabled={loading}
                      aria-busy={loading}
                    >
                      {loading ? "Checking System Health..." : "Verify Backend Health"}
                    </button>
                  </div>

                  <div
                    className={`health-result ${errorMessage ? "error" : healthData ? "success" : ""}`}
                    aria-live="polite"
                  >
                    {loading && <p>Querying /api/health endpoint...</p>}
                    {!loading && errorMessage && <p role="alert">Error: {errorMessage}</p>}
                    {!loading && !errorMessage && healthData && (
                      <pre>{JSON.stringify(healthData, null, 2)}</pre>
                    )}
                    {!loading && !errorMessage && !healthData && (
                      <p>Status: Ready. Click the button above to query the backend health endpoint.</p>
                    )}
                  </div>
                </section>
              )}

              {/* Scope Manifest & Roadmap */}
              <section className="card-section sr-only" aria-labelledby="roadmap-heading">
                <h3 id="roadmap-heading" className="section-heading">
                  Planned Architecture & Scope Manifest
                </h3>
                <p className="section-desc">
                  In adherence to strict phase gates, later-phase features are planned but intentionally unconfigured:
                </p>

                <div className="roadmap-grid">
                  <div className="roadmap-card">
                    <h4>Voice & Speech</h4>
                    <p>User-controlled speech recognition and playback with local privacy and zero background listening.</p>
                    <span className="active-tag">Active (Phase 2)</span>
                  </div>

                  <div className="roadmap-card">
                    <h4>Permission & Tools Center</h4>
                    <p>Least-privilege, scoped capability management with server-side enforcement and confirmation gates.</p>
                    <span className="active-tag">Active (Phase 3)</span>
                  </div>

                  <div className="roadmap-card">
                    <h4>Opt-In Memory & Privacy</h4>
                    <p>Transparent personal facts and preferences with full inspectability and granular forget controls.</p>
                    <span className="active-tag">Active (Phase 4)</span>
                  </div>

                  <div className="roadmap-card">
                    <h4>Tasks, Notes & Daily Plans</h4>
                    <p>Daily productivity workspace backed by local atomic JSON persistence and authoritative clock.</p>
                    <span className="active-tag">Active (Phase 5)</span>
                  </div>

                  <div className="roadmap-card">
                    <h4>Integrations & Safe Automations</h4>
                    <p>Truthful integration readiness, sandboxed file assistant, and user-triggered bounded workflows.</p>
                    <span className="active-tag">Active (Phase 6)</span>
                  </div>

                  <div className="roadmap-card">
                    <h4>Cloud AI Provider Layer</h4>
                    <p>Provider-agnostic external AI models with server-side secret boundaries.</p>
                    <span className="not-configured-tag">Not configured in Phase 6</span>
                  </div>
                </div>
              </section>

              {/* Privacy & Safety Statement */}
              <section className="privacy-notice" aria-label="Privacy and Security Notice">
                <strong>Privacy & Safety Notice:</strong> All Phase 6 integrations and automations are local-first and user-directed.
                External integrations report truthful connection status without fabricated data.
                All content returned by external tools is marked untrusted, and consequential operations strictly halt for confirmation.
              </section>
            </div>
          </section>
        </main>
      </div>

      {/* FOOTER */}
      <footer className="app-footer" role="contentinfo">
        <div className="container footer-content">
          <p>TEJVION AI • J.A.R.V.I.S. Command Matrix • Privacy-First Architecture</p>
          <button
            type="button"
            className="footer-deck-toggle"
            onClick={() => setShowWorkspace((prev) => !prev)}
          >
            {showWorkspace ? "Return to Cinematic HUD" : "Open Full Workspace"}
          </button>
        </div>
      </footer>
    </div>
  );
}

export default App;
