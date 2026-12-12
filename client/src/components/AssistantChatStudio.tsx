import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  streamAIChat,
  fetchAIStatus,
  fetchAvailableModels,
  type AIStatusResponse,
} from "../api.js";
import {
  generateLocalAgentResponse,
  getAIConfig,
  type AIConfig,
  type AIProvider,
} from "../voice/agentChatEngine.js";
import {
  SendIcon,
  MicIcon,
  StopCircleIcon,
  CopyIcon,
  CheckIcon,
  RefreshIcon,
  TrashIcon,
  VolumeIcon,
  BoltIcon,
  ChatIcon,
  PlusIcon,
  ArrowRightIcon,
  ShieldIcon,
} from "./Icons.js";
import { mcuAudio } from "../audio/mcuAudio.js";
import { SpeechRecognizer } from "../voice/speechRecognition.js";
import { speakNaturalResponse, stopNaturalSpeaking, type VoicePersona } from "../voice/naturalVoiceEngine.js";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: string;
  provider?: string;
  model?: string;
  status?: "complete" | "streaming" | "error";
  error?: string;
}

export interface ConversationSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

interface AssistantChatStudioProps {
  userTitle?: string;
  voicePersona?: VoicePersona;
  aiConfig?: AIConfig;
  onStateChange?: (state: "idle" | "listening" | "thinking" | "speaking" | "streaming" | "error") => void;
  onLogActivity?: (event: string, details?: string) => void;
}

const STORAGE_CHATS_KEY = "tejvion_assistant_conversations_v2";
const STORAGE_ACTIVE_CHAT_ID = "tejvion_active_conversation_id";
const DEFAULT_INITIAL_CHAT_ID = "conv-tactical-briefing";

function getStoredConversations(): ConversationSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_CHATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return [
    {
      id: DEFAULT_INITIAL_CHAT_ID,
      title: "Tactical Briefing",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    },
  ];
}

function saveConversationsToStorage(convs: ConversationSession[]): void {
  try {
    localStorage.setItem(STORAGE_CHATS_KEY, JSON.stringify(convs));
  } catch {
    // ignore
  }
}

/**
 * Safe markdown renderer for assistant responses.
 * Renders bold, italic, code blocks with copy, inline code, and bullet lists without unsafe HTML.
 */
function renderSafeMarkdown(text: string, onCopySnippet: (snippet: string) => void) {
  const parts = text.split(/(```[\s\S]*?```)/g);

  return parts.map((part, pIdx) => {
    if (part.startsWith("```") && part.endsWith("```")) {
      const firstLineEnd = part.indexOf("\n");
      const lang = firstLineEnd > 3 ? part.slice(3, firstLineEnd).trim() : "code";
      const code = firstLineEnd !== -1 ? part.slice(firstLineEnd + 1, -3) : part.slice(3, -3);

      return (
        <div key={pIdx} className="chat-code-block">
          <div className="code-block-header">
            <span className="code-lang-label">{lang || "CODE"}</span>
            <button
              type="button"
              className="copy-code-btn"
              onClick={() => onCopySnippet(code)}
              title="Copy snippet"
            >
              <CopyIcon size={12} />
              <span>Copy</span>
            </button>
          </div>
          <pre className="code-content">
            <code>{code}</code>
          </pre>
        </div>
      );
    }

    // Process paragraphs and line breaks
    const paragraphs = part.split(/\n\n+/);
    return (
      <React.Fragment key={pIdx}>
        {paragraphs.map((para, paraIdx) => {
          if (!para.trim()) return null;

          // Render bullet list lines
          const lines = para.split("\n");
          const isList = lines.every((line) => line.trim().startsWith("- ") || line.trim().startsWith("* "));

          if (isList) {
            return (
              <ul key={paraIdx} className="chat-markdown-list">
                {lines.map((li, liIdx) => (
                  <li key={liIdx}>{parseInlineMarkdown(li.trim().slice(2))}</li>
                ))}
              </ul>
            );
          }

          return (
            <p key={paraIdx} className="chat-markdown-p">
              {lines.map((line, lIdx) => (
                <React.Fragment key={lIdx}>
                  {parseInlineMarkdown(line)}
                  {lIdx < lines.length - 1 && <br />}
                </React.Fragment>
              ))}
            </p>
          );
        })}
      </React.Fragment>
    );
  });
}

function parseInlineMarkdown(text: string): React.ReactNode {
  // Parse inline `code`, **bold**, *italic*
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);

  return tokens.map((token, tIdx) => {
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code key={tIdx} className="chat-inline-code">
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return <strong key={tIdx}>{token.slice(2, -2)}</strong>;
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return <em key={tIdx}>{token.slice(1, -1)}</em>;
    }
    return token;
  });
}

export function AssistantChatStudio({
  userTitle = "Gaurav",
  voicePersona = "jarvis",
  aiConfig,
  onStateChange,
  onLogActivity,
}: AssistantChatStudioProps) {
  const [conversations, setConversations] = useState<ConversationSession[]>(getStoredConversations);
  const [activeChatId, setActiveChatId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ACTIVE_CHAT_ID);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return getStoredConversations()[0]?.id || DEFAULT_INITIAL_CHAT_ID;
  });

  const [inputPrompt, setInputPrompt] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [operationalStatus, setOperationalStatus] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeSpeechId, setActiveSpeechId] = useState<string | null>(null);
  const [isListeningMic, setIsListeningMic] = useState<boolean>(false);
  const [isAutoScrollLocked, setIsAutoScrollLocked] = useState<boolean>(true);

  // Model & Provider State
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("qwen3:4b");

  // Editing Title
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitleText, setEditingTitleText] = useState<string>("");

  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const micRecognizerRef = useRef<SpeechRecognizer | null>(null);

  const configuredAI = aiConfig ?? getAIConfig();
  const selectedProvider: AIProvider = configuredAI.provider;

  // Load backend AI status and models on mount
  const checkStatus = useCallback(async () => {
    try {
      const status = await fetchAIStatus();
      setAiStatus(status);
      if (status.activeModel) setSelectedModel(status.activeModel);
      if (status.availableModels && status.availableModels.length > 0) {
        setAvailableModels(status.availableModels);
      } else {
        const models = await fetchAvailableModels();
        setAvailableModels(models);
      }
    } catch {
      setAiStatus(null);
    }
  }, []);

  useEffect(() => {
    checkStatus();
    micRecognizerRef.current = new SpeechRecognizer();
    return () => {
      abortControllerRef.current?.abort();
      micRecognizerRef.current?.abort();
      stopNaturalSpeaking();
    };
  }, [checkStatus]);

  // Persist conversations
  useEffect(() => {
    saveConversationsToStorage(conversations);
  }, [conversations]);

  // Persist active ID
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_CHAT_ID, activeChatId);
    } catch {
      // ignore
    }
  }, [activeChatId]);

  const activeConversation =
    conversations.find((c) => c.id === activeChatId) ||
    conversations[0] || {
      id: activeChatId,
      title: "New Conversation",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };

  // Auto-scroll handler
  useEffect(() => {
    if (isAutoScrollLocked && chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [activeConversation.messages, operationalStatus, isAutoScrollLocked]);

  const handleScroll = () => {
    if (!chatContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatContainerRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 60;
    setIsAutoScrollLocked(isAtBottom);
  };

  const handleScrollToBottom = () => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
      setIsAutoScrollLocked(true);
    }
  };

  // Copy text helper
  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    mcuAudio.playHudChirp(2400);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Speech playback
  const handleToggleSpeak = (msgId: string, text: string) => {
    if (activeSpeechId === msgId) {
      stopNaturalSpeaking();
      setActiveSpeechId(null);
      onStateChange?.("idle");
      return;
    }

    setActiveSpeechId(msgId);
    onStateChange?.("speaking");
    speakNaturalResponse(text, {
      persona: voicePersona,
      userTitle,
      rate: 1.0,
      pitch: 1.0,
      onEnd: () => {
        setActiveSpeechId(null);
        onStateChange?.("idle");
      },
    });
  };

  // Create new conversation
  const handleCreateNewChat = () => {
    mcuAudio.playHudChirp(1900);
    const newId = `conv-${Date.now()}`;
    const newSession: ConversationSession = {
      id: newId,
      title: "New Transmission",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    setConversations((prev) => [newSession, ...prev]);
    setActiveChatId(newId);
    onLogActivity?.("Conversation created", "Started fresh session");
    setTimeout(() => textareaRef.current?.focus(), 100);
  };

  // Delete conversation
  const handleDeleteChat = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    mcuAudio.playHudChirp(1200);
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      if (filtered.length === 0) {
        const freshId = `conv-${Date.now()}`;
        return [
          {
            id: freshId,
            title: "Tactical Briefing",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            messages: [],
          },
        ];
      }
      return filtered;
    });

    if (activeChatId === id) {
      const remaining = conversations.filter((c) => c.id !== id);
      if (remaining[0]) setActiveChatId(remaining[0].id);
    }
  };

  // Rename conversation
  const handleStartRename = (e: React.MouseEvent, id: string, currentTitle: string) => {
    e.stopPropagation();
    setEditingChatId(id);
    setEditingTitleText(currentTitle);
  };

  const handleSaveRename = (id: string) => {
    if (editingTitleText.trim()) {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: editingTitleText.trim() } : c))
      );
    }
    setEditingChatId(null);
  };

  // Clear current conversation
  const handleClearCurrentMessages = () => {
    mcuAudio.playHudChirp(1400);
    setConversations((prev) =>
      prev.map((c) => (c.id === activeChatId ? { ...c, messages: [] } : c))
    );
    onLogActivity?.("Conversation cleared", activeConversation.title);
  };

  // Microphone speech-to-text
  const handleToggleMic = () => {
    if (isListeningMic) {
      micRecognizerRef.current?.stop();
      setIsListeningMic(false);
      onStateChange?.("idle");
      return;
    }

    mcuAudio.playHudChirp(2000);
    setIsListeningMic(true);
    onStateChange?.("listening");

    micRecognizerRef.current?.start("en-US", {
      onStateChange: (st) => {
        if (st === "error") {
          setIsListeningMic(false);
          onStateChange?.("idle");
        }
      },
      onInterimResult: (interim) => {
        if (interim) setInputPrompt(interim);
      },
      onFinalResult: (finalText) => {
        setIsListeningMic(false);
        onStateChange?.("idle");
        if (finalText.trim()) {
          setInputPrompt(finalText.trim());
          textareaRef.current?.focus();
        }
      },
      onError: () => {
        setIsListeningMic(false);
        onStateChange?.("idle");
      },
    });
  };

  // Stop Generation
  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsGenerating(false);
    setOperationalStatus(null);
    onStateChange?.("idle");
    mcuAudio.playHudChirp(1300);
    onLogActivity?.("Response generation cancelled by user");
  };

  // Send message
  const handleSendMessage = async (promptToSend?: string) => {
    const rawText = (promptToSend !== undefined ? promptToSend : inputPrompt).trim();
    if (!rawText || isGenerating) return;

    setInputPrompt("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    const timeStr = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const userMsgId = `msg-user-${Date.now()}`;
    const assistantMsgId = `msg-ast-${Date.now()}`;

    const userMessage: ChatMessage = {
      id: userMsgId,
      role: "user",
      content: rawText,
      timestamp: timeStr,
    };

    const initialAssistantMessage: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: timeStr,
      provider: selectedProvider,
      model: selectedProvider === "openai"
        ? configuredAI.openaiModel
        : selectedProvider === "gemini"
        ? configuredAI.geminiModel
        : selectedProvider === "local"
        ? "offline-heuristic"
        : selectedModel,
      status: "streaming",
    };

    // Auto title if first message
    const isFirstMessage = activeConversation.messages.length === 0;
    const computedTitle = isFirstMessage
      ? rawText.slice(0, 32).trim() + (rawText.length > 32 ? "..." : "")
      : activeConversation.title;

    const targetChatId =
      conversations.find((c) => c.id === activeChatId)?.id ||
      conversations[0]?.id ||
      DEFAULT_INITIAL_CHAT_ID;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === targetChatId
          ? {
              ...c,
              title: computedTitle,
              updatedAt: new Date().toISOString(),
              messages: [...c.messages, userMessage, initialAssistantMessage],
            }
          : c
      )
    );

    setIsGenerating(true);
    setOperationalStatus("Connecting to neural engine...");
    onStateChange?.("thinking");
    onLogActivity?.("Prompt dispatched", rawText.slice(0, 48));

    // Abort controller for cancellation
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Build context history
    const historyPayload = activeConversation.messages.slice(-8).map((m) => ({
      sender: m.role === "user" ? ("user" as const) : ("agent" as const),
      text: m.content,
    }));

    let accumulatedContent = "";

    if (selectedProvider === "local") {
      const localText = generateLocalAgentResponse(rawText, userTitle, voicePersona);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetChatId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: localText, status: "complete", provider: "local", model: "offline-heuristic" }
                    : m
                ),
              }
            : c
        )
      );
      setIsGenerating(false);
      setOperationalStatus(null);
      onStateChange?.("idle");
      onLogActivity?.("Response completed", `${localText.length} chars delivered via offline heuristic mode`);
      return;
    }

    await streamAIChat(
      {
        provider: selectedProvider,
        model: selectedProvider === "openai" ? configuredAI.openaiModel : selectedProvider === "gemini" ? configuredAI.geminiModel : selectedModel,
        apiKey: selectedProvider === "openai" ? configuredAI.openaiKey : selectedProvider === "gemini" ? configuredAI.geminiKey : undefined,
        prompt: rawText,
        userTitle,
        persona: voicePersona,
        history: historyPayload,
      },
      {
        onStatus: (st) => {
          setOperationalStatus(st.message);
          if (st.status === "thinking") {
            onStateChange?.("thinking");
          } else if (st.status === "streaming") {
            onStateChange?.("streaming");
          }
        },
        onChunk: (chunk) => {
          accumulatedContent += chunk;
          setConversations((prev) =>
            prev.map((c) =>
              c.id === targetChatId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, content: accumulatedContent } : m
                    ),
                  }
                : c
            )
          );
        },
        onDone: (res) => {
          setIsGenerating(false);
          setOperationalStatus(null);
          onStateChange?.("idle");
          abortControllerRef.current = null;
          mcuAudio.playHudChirp(2200);

          setConversations((prev) =>
            prev.map((c) =>
              c.id === targetChatId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            content: accumulatedContent || res.fullText,
                            status: "complete",
                            provider: res.provider,
                            model: res.model || selectedModel,
                          }
                        : m
                    ),
                  }
                : c
            )
          );
          onLogActivity?.("Response completed", `${accumulatedContent.length} chars delivered`);
        },
        onError: (err) => {
          setIsGenerating(false);
          setOperationalStatus(null);
          onStateChange?.("error");
          abortControllerRef.current = null;

          const errorNote = err.message || "Failed to generate AI response.";
          setConversations((prev) =>
            prev.map((c) =>
              c.id === targetChatId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            content:
                              accumulatedContent ||
                              `I encountered an operational interruption: ${errorNote}\n\nPlease verify the selected ${selectedProvider.toUpperCase()} provider is configured and reachable.`,
                            status: "error",
                            error: errorNote,
                          }
                        : m
                    ),
                  }
                : c
            )
          );
          onLogActivity?.("Response failed", errorNote);
          setTimeout(() => onStateChange?.("idle"), 2500);
        },
      },
      controller.signal
    );
  };

  // Keyboard shortcuts in textarea
  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Auto-resize textarea
  const handleTextareaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputPrompt(e.target.value);
    const target = e.target;
    target.style.height = "auto";
    target.style.height = `${Math.min(target.scrollHeight, 180)}px`;
  };

  // Quick prompt suggestions
  const quickPrompts = [
    { title: "Quantum Telemetry", prompt: "Explain how quantum entanglement coordinates instantaneous communication." },
    { title: "Daily Task Plan", prompt: "Review my schedule and summarize high-priority goals for today." },
    { title: "System Security", prompt: "Perform a security diagnostic of local sandbox boundaries and permissions." },
    { title: "Mac Workflow", prompt: "Suggest three shortcuts for maximizing developer productivity on macOS." },
  ];

  return (
    <div className="assistant-chat-studio" aria-label="TEJVION AI Conversations Studio">
      {/* 1. LEFT CONVERSATION DRAWER / SIDEBAR */}
      <aside className="chat-sessions-sidebar" aria-label="Conversation History">
        <div className="sidebar-header">
          <div className="header-title-pill">
            <ChatIcon size={14} />
            <span>TRANSMISSIONS</span>
          </div>
          <button
            type="button"
            className="new-chat-btn"
            onClick={handleCreateNewChat}
            title="Start New Conversation"
            aria-label="New chat session"
          >
            <PlusIcon size={14} />
            <span>NEW CHAT</span>
          </button>
        </div>

        {/* Sessions List */}
        <div className="sessions-scroll-list" role="list">
          {conversations.map((conv) => {
            const isActive = conv.id === activeChatId;
            const isEditing = editingChatId === conv.id;

            return (
              <div
                key={conv.id}
                role="listitem"
                className={`session-list-item ${isActive ? "active" : ""}`}
                onClick={() => {
                  if (!isEditing) {
                    setActiveChatId(conv.id);
                    mcuAudio.playHudChirp(1900);
                  }
                }}
              >
                <div className="item-icon-col">
                  <span className={`session-dot ${isActive ? "active-dot" : ""}`} />
                </div>

                <div className="item-content-col">
                  {isEditing ? (
                    <input
                      type="text"
                      className="session-edit-input"
                      value={editingTitleText}
                      onChange={(e) => setEditingTitleText(e.target.value)}
                      onBlur={() => handleSaveRename(conv.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveRename(conv.id);
                        if (e.key === "Escape") setEditingChatId(null);
                      }}
                      autoFocus
                    />
                  ) : (
                    <>
                      <span className="session-title-text" title={conv.title}>
                        {conv.title}
                      </span>
                      <span className="session-time-text">
                        {conv.messages.length} messages •{" "}
                        {new Date(conv.updatedAt).toLocaleTimeString("en-US", {
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                    </>
                  )}
                </div>

                <div className="item-actions-col">
                  {!isEditing && (
                    <>
                      <button
                        type="button"
                        className="session-action-btn"
                        onClick={(e) => handleStartRename(e, conv.id, conv.title)}
                        title="Rename conversation"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="session-action-btn delete-btn"
                        onClick={(e) => handleDeleteChat(e, conv.id)}
                        title="Delete conversation"
                      >
                        <TrashIcon size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Local Provider Setup Status Widget in Sidebar */}
        <div className="sidebar-provider-widget">
          <div className="widget-row">
            <span className={`status-indicator-dot ${aiStatus?.reachable ? "online" : "offline"}`} />
            <span className="widget-label">
              {aiStatus?.reachable ? "OLLAMA ENGINE ONLINE" : "OLLAMA STANDBY / OFFLINE"}
            </span>
          </div>
          <div className="widget-sub">
            <span>Model: <strong>{selectedModel}</strong></span>
            <button type="button" className="refresh-status-btn" onClick={checkStatus} title="Refresh connection">
              <RefreshIcon size={11} />
            </button>
          </div>
        </div>
      </aside>

      {/* 2. MAIN CONVERSATION WORKSPACE */}
      <section className="chat-main-viewport" aria-label="Conversation Thread">
        {/* TOP CONVERSATION BAR */}
        <div className="chat-thread-header">
          <div className="header-left-group">
            <h2 className="current-thread-title">{activeConversation.title}</h2>
            <span className="thread-badge">
              <BoltIcon size={12} />
              <span>{userTitle.toUpperCase()} MATRIX</span>
            </span>
          </div>

          <div className="header-right-group">
            {/* Active Provider & Model */}
            <div className="model-selector-wrap" title="Active AI provider and model">
              <span className="selector-label">ENGINE:</span>
              <span className="active-provider-pill">{selectedProvider.toUpperCase()}</span>
              {selectedProvider === "ollama" ? (
                <select
                  className="model-select-dropdown"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  aria-label="Select local AI model"
                >
                  {availableModels.length > 0 ? (
                    availableModels.map((m) => <option key={m} value={m}>{m}</option>)
                  ) : (
                    <>
                      <option value="qwen3:4b">qwen3:4b (Local)</option>
                      <option value="llama3.2:3b">llama3.2:3b (Local)</option>
                      <option value="mistral:7b">mistral:7b (Local)</option>
                    </>
                  )}
                </select>
              ) : (
                <span className="active-model-label">
                  {selectedProvider === "openai" ? configuredAI.openaiModel : selectedProvider === "gemini" ? configuredAI.geminiModel : "offline-heuristic"}
                </span>
              )}
            </div>

            {/* Clear messages */}
            {activeConversation.messages.length > 0 && (
              <button
                type="button"
                className="clear-messages-btn"
                onClick={handleClearCurrentMessages}
                title="Clear current conversation messages"
              >
                <TrashIcon size={13} />
                <span>CLEAR</span>
              </button>
            )}
          </div>
        </div>

        {/* MESSAGE HISTORY SCROLL REGION */}
        <div
          ref={chatContainerRef}
          className="chat-messages-container"
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
        >
          {activeConversation.messages.length === 0 ? (
            <div className="chat-empty-state">
              <div className="empty-state-shield">
                <ShieldIcon size={32} />
              </div>
              <h3 className="empty-title">All Systems Nominal, {userTitle}.</h3>
              <p className="empty-desc">
                TEJVION neural conversational engine is calibrated and standby. Send a command,
                explore technical queries, or execute tasks.
              </p>

              {/* Quick Prompt Cards */}
              <div className="empty-suggestions-grid">
                {quickPrompts.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="quick-prompt-card"
                    onClick={() => handleSendMessage(item.prompt)}
                  >
                    <span className="prompt-card-title">{item.title}</span>
                    <span className="prompt-card-snippet">{item.prompt}</span>
                    <span className="prompt-card-arrow">
                      <ArrowRightIcon size={12} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages-stream-list">
              {activeConversation.messages.map((msg) => {
                const isUser = msg.role === "user";
                const isStreaming = msg.status === "streaming";
                const isError = msg.status === "error";

                return (
                  <div
                    key={msg.id}
                    className={`chat-message-row role-${msg.role} ${isStreaming ? "is-streaming" : ""} ${
                      isError ? "is-error" : ""
                    }`}
                  >
                    <div className="message-avatar-wrap">
                      <div className={`avatar-pill ${isUser ? "user-avatar" : "agent-avatar"}`}>
                        {isUser ? userTitle.slice(0, 1).toUpperCase() : "T"}
                      </div>
                    </div>

                    <div className="message-bubble-body">
                      {/* Message Meta Header */}
                      <div className="message-meta-header">
                        <span className="meta-author-name">
                          {isUser ? userTitle.toUpperCase() : "TEJVION AI"}
                        </span>
                        <span className="meta-time-stamp">{msg.timestamp}</span>
                        {!isUser && msg.model && (
                          <span className="meta-model-pill">{msg.model.toUpperCase()}</span>
                        )}
                        {!isUser && msg.provider && (
                          <span className="meta-provider-pill">{msg.provider.toUpperCase()}</span>
                        )}
                      </div>

                      {/* Message Text Content with Safe Markdown */}
                      <div className="message-text-render">
                        {renderSafeMarkdown(msg.content, (codeSnippet) =>
                          handleCopyText(`code-${Date.now()}`, codeSnippet)
                        )}
                        {isStreaming && <span className="streaming-cursor" aria-hidden="true">▊</span>}
                      </div>

                      {/* Message Interactive Action Toolbar */}
                      {!isUser && (
                        <div className="message-action-toolbar">
                          <button
                            type="button"
                            className="msg-tool-btn"
                            onClick={() => handleCopyText(msg.id, msg.content)}
                            title="Copy response to clipboard"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <CheckIcon size={12} />
                                <span>COPIED</span>
                              </>
                            ) : (
                              <>
                                <CopyIcon size={12} />
                                <span>COPY</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            className={`msg-tool-btn ${activeSpeechId === msg.id ? "active-speech" : ""}`}
                            onClick={() => handleToggleSpeak(msg.id, msg.content)}
                            title={activeSpeechId === msg.id ? "Stop voice delivery" : "Read response aloud"}
                          >
                            <VolumeIcon size={12} />
                            <span>{activeSpeechId === msg.id ? "MUTE" : "SPEAK"}</span>
                          </button>

                          {isError && (
                            <button
                              type="button"
                              className="msg-tool-btn retry-btn"
                              onClick={() => {
                                const lastUserMsg = activeConversation.messages
                                  .filter((m) => m.role === "user")
                                  .pop();
                                if (lastUserMsg) handleSendMessage(lastUserMsg.content);
                              }}
                              title="Retry prompt"
                            >
                              <RefreshIcon size={12} />
                              <span>RETRY</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Live Operational Status Banner during stream/thinking */}
              {operationalStatus && (
                <div className="operational-status-banner animate-fade-in" aria-live="polite">
                  <div className="status-progress-orbit" aria-hidden="true" />
                  <span className="status-text">{operationalStatus}</span>
                  {isGenerating && (
                    <button
                      type="button"
                      className="status-abort-btn"
                      onClick={handleStopGeneration}
                      title="Halt response generation"
                    >
                      <StopCircleIcon size={14} />
                      <span>ABORT</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scroll to bottom floater */}
        {!isAutoScrollLocked && (
          <button
            type="button"
            className="scroll-bottom-pill animate-fade-in"
            onClick={handleScrollToBottom}
            title="Scroll to latest transmission"
          >
            <span>↓ Jump to latest</span>
          </button>
        )}

        {/* COMPOSER BAR */}
        <div className="chat-composer-shelf">
          <form
            className="composer-form-box"
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
          >
            {/* Microphone Voice Button */}
            <button
              type="button"
              className={`composer-mic-btn ${isListeningMic ? "listening-pulse" : ""}`}
              onClick={handleToggleMic}
              title={isListeningMic ? "Stop recording voice" : "Transcribe voice command"}
              aria-label="Dictate voice prompt"
            >
              <MicIcon size={16} />
            </button>

            {/* Multiline Textarea Composer */}
            <textarea
              ref={textareaRef}
              rows={1}
              className="composer-textarea"
              placeholder={`Transmit instruction to TEJVION (${selectedModel})... (Enter to send, Shift+Enter for newline)`}
              value={inputPrompt}
              onChange={handleTextareaInput}
              onKeyDown={handleTextareaKeyDown}
              disabled={isGenerating}
              aria-label="Type message for TEJVION assistant"
            />

            {/* Action Button: Send or Stop */}
            {isGenerating ? (
              <button
                type="button"
                className="composer-send-btn stop-btn"
                onClick={handleStopGeneration}
                title="Stop response generation"
                aria-label="Stop generation"
              >
                <StopCircleIcon size={16} />
              </button>
            ) : (
              <button
                type="submit"
                className="composer-send-btn"
                disabled={!inputPrompt.trim()}
                title="Send instruction (Enter)"
                aria-label="Send prompt"
              >
                <SendIcon size={15} />
              </button>
            )}
          </form>

          {/* Composer Metadata Footer */}
          <div className="composer-metadata-row">
            <span className="meta-tip">
              Shift + Enter for new lines • Press Enter to transmit
            </span>
            <span className="meta-char-count">
              {inputPrompt.length} chars
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default AssistantChatStudio;
