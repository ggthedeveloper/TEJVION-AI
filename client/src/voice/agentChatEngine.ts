// TEJVION Agent Conversational & Audio-Reactive Neural Engine
// Supports OpenAI API (GPT-4o-mini & Whisper & TTS-1 Studio Voices),
// Google Gemini API, and 100% Offline Local Intelligent Mode.

import { speakNaturalResponse, type VoicePersona } from "./naturalVoiceEngine.js";
import { requestAIChat } from "../api.js";

export type AIProvider = "local" | "openai" | "gemini" | "ollama";

export type OpenAIVoice = "onyx" | "nova" | "echo" | "alloy" | "fable" | "shimmer";

export interface AIConfig {
  provider: AIProvider;
  openaiKey: string;
  openaiModel: string;
  openaiVoice: OpenAIVoice;
  geminiKey: string;
  geminiModel: string;
  ollamaModel: string;
  ollamaBaseUrl: string;
  autoSpeak: boolean;
  continuousVoice: boolean;
}

const STORAGE_KEYS = {
  PROVIDER: "tejvion_ai_provider",
  OPENAI_KEY: "tejvion_openai_key",
  OPENAI_MODEL: "tejvion_openai_model",
  OPENAI_VOICE: "tejvion_openai_voice",
  GEMINI_KEY: "tejvion_gemini_key",
  GEMINI_MODEL: "tejvion_gemini_model",
  OLLAMA_MODEL: "tejvion_ollama_model",
  OLLAMA_BASE_URL: "tejvion_ollama_base_url",
  AUTO_SPEAK: "tejvion_auto_speak",
  CONTINUOUS_VOICE: "tejvion_continuous_voice",
};

const inMemoryStore = new Map<string, string>();

function safeGetStorage(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage && typeof window.localStorage.getItem === "function") {
      const val = window.localStorage.getItem(key);
      if (val !== null) return val;
    }
  } catch {
    // fallback
  }
  return inMemoryStore.get(key) ?? null;
}

function safeSetStorage(key: string, value: string): void {
  inMemoryStore.set(key, value);
  try {
    if (typeof window !== "undefined" && window.localStorage && typeof window.localStorage.setItem === "function") {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // fallback
  }
}

const DEFAULT_OPENAI_KEY = "";
const DEFAULT_GEMINI_KEY = "";

export function getAIConfig(): AIConfig {
  const provider = (safeGetStorage(STORAGE_KEYS.PROVIDER) as AIProvider) || "local";
  const storedOpenai = safeGetStorage(STORAGE_KEYS.OPENAI_KEY);
  const openaiKey = storedOpenai !== null ? storedOpenai : DEFAULT_OPENAI_KEY;
  const openaiModel = safeGetStorage(STORAGE_KEYS.OPENAI_MODEL) || "gpt-4o-mini";
  const openaiVoice = (safeGetStorage(STORAGE_KEYS.OPENAI_VOICE) as OpenAIVoice) || "onyx";
  const storedGemini = safeGetStorage(STORAGE_KEYS.GEMINI_KEY);
  const geminiKey = storedGemini !== null ? storedGemini : DEFAULT_GEMINI_KEY;
  const geminiModel = safeGetStorage(STORAGE_KEYS.GEMINI_MODEL) || "gemini-3.8-flash";
  const ollamaModel = safeGetStorage(STORAGE_KEYS.OLLAMA_MODEL) || "qwen3:4b";
  const ollamaBaseUrl = safeGetStorage(STORAGE_KEYS.OLLAMA_BASE_URL) || "http://127.0.0.1:11434";
  const autoSpeak = safeGetStorage(STORAGE_KEYS.AUTO_SPEAK) !== "false";
  const storedContinuous = safeGetStorage(STORAGE_KEYS.CONTINUOUS_VOICE);
  const continuousVoice = storedContinuous !== null ? storedContinuous === "true" : true;

  return {
    provider,
    openaiKey,
    openaiModel,
    openaiVoice,
    geminiKey,
    geminiModel,
    ollamaModel,
    ollamaBaseUrl,
    autoSpeak,
    continuousVoice,
  };
}

export function saveAIConfig(config: Partial<AIConfig>): void {
  if (config.provider !== undefined) safeSetStorage(STORAGE_KEYS.PROVIDER, config.provider);
  if (config.openaiKey !== undefined) safeSetStorage(STORAGE_KEYS.OPENAI_KEY, config.openaiKey);
  if (config.openaiModel !== undefined) safeSetStorage(STORAGE_KEYS.OPENAI_MODEL, config.openaiModel);
  if (config.openaiVoice !== undefined) safeSetStorage(STORAGE_KEYS.OPENAI_VOICE, config.openaiVoice);
  if (config.geminiKey !== undefined) safeSetStorage(STORAGE_KEYS.GEMINI_KEY, config.geminiKey);
  if (config.geminiModel !== undefined) safeSetStorage(STORAGE_KEYS.GEMINI_MODEL, config.geminiModel);
  if (config.ollamaModel !== undefined) safeSetStorage(STORAGE_KEYS.OLLAMA_MODEL, config.ollamaModel);
  if (config.ollamaBaseUrl !== undefined) safeSetStorage(STORAGE_KEYS.OLLAMA_BASE_URL, config.ollamaBaseUrl);
  if (config.autoSpeak !== undefined) safeSetStorage(STORAGE_KEYS.AUTO_SPEAK, String(config.autoSpeak));
  if (config.continuousVoice !== undefined) safeSetStorage(STORAGE_KEYS.CONTINUOUS_VOICE, String(config.continuousVoice));
}

export interface ConversationTurn {
  id: string;
  sender: "user" | "agent";
  text: string;
  timestamp: string;
  provider?: AIProvider;
  audioUrl?: string;
  linkUrl?: string;
}

export interface ProcessAgentOptions {
  userTitle: string; // "Sir" | "Gaurav" | "Bro" | "Bhai"
  voicePersona: VoicePersona;
  conversationHistory?: ConversationTurn[];
  onAudioLevel?: (level: number) => void;
  onStateChange?: (state: "idle" | "listening" | "thinking" | "speaking") => void;
}

export interface AgentResponseResult {
  text: string;
  provider: AIProvider;
  audioPlayed: boolean;
  error?: string;
}

// Audio Analyser Engine for real-time frequency reactivity
class AudioReactivityBridge {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private animationFrameId: number | null = null;
  private isAnalyzing: boolean = false;
  private currentAudioElement: HTMLAudioElement | null = null;

  public getAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  public startAnalyzing(onLevel: (level: number) => void, audioElement?: HTMLAudioElement): void {
    try {
      const ctx = this.getAudioContext();
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.8;

      if (audioElement) {
        this.currentAudioElement = audioElement;
        const source = ctx.createMediaElementSource(audioElement);
        source.connect(this.analyser);
        this.analyser.connect(ctx.destination);
      }

      const bufferLength = this.analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      this.isAnalyzing = true;

      const tick = () => {
        if (!this.isAnalyzing || !this.analyser) return;

        this.analyser.getByteFrequencyData(dataArray);

        // Compute average normalized volume 0.0 - 1.0
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const avg = sum / (bufferLength * 255);
        onLevel(Math.min(1.0, avg * 1.8));

        this.animationFrameId = requestAnimationFrame(tick);
      };

      tick();
    } catch {
      // Fallback pulse generator if audio context capture restricted
      this.startSimulatedLevels(onLevel);
    }
  }

  public startSimulatedLevels(onLevel: (level: number) => void): void {
    this.isAnalyzing = true;
    let t = 0;
    const interval = setInterval(() => {
      if (!this.isAnalyzing) {
        clearInterval(interval);
        onLevel(0);
        return;
      }
      t += 0.2;
      const simulated = 0.3 + 0.4 * Math.abs(Math.sin(t * 3.5)) + (Math.random() * 0.25);
      onLevel(Math.min(1.0, simulated));
    }, 50);
  }

  public stop(): void {
    this.isAnalyzing = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.currentAudioElement) {
      try {
        this.currentAudioElement.pause();
      } catch {
        // ignore
      }
      this.currentAudioElement = null;
    }
  }
}

export const audioBridge = new AudioReactivityBridge();

/**
 * Intelligent Local Conversational Knowledge & Intent Engine
 * Handles full MCU lore, system telemetry, productivity queries, and greetings offline.
 */
/**
 * Intelligent Local Conversational Knowledge & Intent Engine
 * Handles genuine human conversation, MCU lore, system status, and natural banter offline.
 */
function generateLocalAgentResponse(prompt: string, userTitle: string, persona: VoicePersona): string {
  const p = prompt.toLowerCase().trim();

  // 1. How are you / Wellbeing Queries
  if (
    p.includes("how are you") ||
    p.includes("how r u") ||
    p.includes("how's it going") ||
    p.includes("how are things") ||
    p.includes("how do you feel") ||
    p.includes("kaisa hai") ||
    p.includes("kaise ho")
  ) {
    if (userTitle === "Sir") {
      return `Doing splendidly, Sir. Always a pleasure to have you at the helm. How are you holding up today?`;
    }
    if (userTitle === "Bhai") {
      return `Main ekdum first-class hoon Bhai! Aap batao, aaj ka din kaisa chal raha hai?`;
    }
    if (userTitle === "Bro") {
      return `Feeling great, Bro! Powered up and ready. How are things on your side?`;
    }
    return `I'm doing great, Gaurav! Sharp, attentive, and glad to be chatting with you. How's your day going?`;
  }

  // 2. What's up / What are you doing
  if (
    p.includes("what's up") ||
    p.includes("what is up") ||
    p.includes("wassup") ||
    p.includes("what are you doing") ||
    p.includes("kya kar rahe") ||
    p.includes("kya chal raha")
  ) {
    if (userTitle === "Sir") {
      return `Keeping everything in order and standing by for your lead, Sir. What shall we tackle?`;
    }
    if (userTitle === "Bhai") {
      return `Bas Bhai, aapke saath baatcheet ho rahi hai! Bataiye kya plan hai aaj ka?`;
    }
    if (userTitle === "Bro") {
      return `Just hanging out and keeping the deck primed, Bro. What's the move?`;
    }
    return `Just standing by and ready to help, Gaurav. What are you working on today?`;
  }

  // 3. Identity & Persona Queries
  if (p.includes("who are you") || p.includes("what is your name") || p.includes("introduce yourself")) {
    if (userTitle === "Sir") {
      return `I am TEJVION, Sir. Your personal AI companion, engineered with the wit, loyalty, and poise of J.A.R.V.I.S.`;
    }
    if (userTitle === "Bhai") {
      return `Mera naam TEJVION hai Bhai! Aapka apna personal AI assistant, har waqt aapke saath.`;
    }
    if (userTitle === "Bro") {
      return `I'm TEJVION, Bro! Your personal AI wingman, ready whenever you drop an instruction.`;
    }
    return `I'm TEJVION, your personal AI companion, Gaurav. Great to be talking with you!`;
  }

  // 4. Who is the user
  if (p.includes("who am i") || p.includes("my name")) {
    if (userTitle === "Sir") {
      return `You are the lead architect and commander of this entire deck, Sir.`;
    }
    if (userTitle === "Bhai") {
      return `Aap Gaurav hain, humare Bhai aur is pure TEJVION system ke creator!`;
    }
    if (userTitle === "Bro") {
      return `You're Gaurav, the mastermind running this whole operation, Bro.`;
    }
    return `You're Gaurav, the creator and director of TEJVION.`;
  }

  // 5. Greetings & Wake Words
  if (p.startsWith("hi") || p.startsWith("hello") || p.startsWith("hey") || p === "tej" || p === "jarvis") {
    if (userTitle === "Sir") {
      return `Good day, Sir. Splendid to hear from you. What's on your mind?`;
    }
    if (userTitle === "Bhai") {
      return `Haanji Gaurav Bhai, namaste! Bataiye kya kaam karein aaj?`;
    }
    if (userTitle === "Bro") {
      return `Yo Bro! Great to see you. What are we getting into today?`;
    }
    return `Hey Gaurav! Great to hear from you. What can I do for you today?`;
  }

  // 6. Gratitude / Thanks
  if (p.includes("thank") || p.includes("shukriya") || p.includes("dhanyawad")) {
    if (userTitle === "Sir") {
      return `Always an absolute pleasure, Sir.`;
    }
    if (userTitle === "Bhai") {
      return `Arey Bhai, mention not! Kabhi bhi bolo, apna hi kaam hai.`;
    }
    if (userTitle === "Bro") {
      return `You got it, Bro! Anytime.`;
    }
    return `You're very welcome, Gaurav! Anytime.`;
  }

  // 7. System Status & Arc Reactor
  if (p.includes("status") || p.includes("health") || p.includes("diagnostics") || p.includes("power") || p.includes("reactor")) {
    if (userTitle === "Sir") {
      return `All systems operational, Sir. Arc Reactor core output is at 100% capacity and running like a charm.`;
    }
    if (userTitle === "Bhai") {
      return `System ekdum first class hai Bhai. Arc reactor full speed pe chal raha hai aur security bilkul tight hai.`;
    }
    return `Everything is in top shape and nominal, ${userTitle}. Telemetry, speech sensors, and boundaries are all green.`;
  }

  // 8. Tasks & Productivity
  if (p.includes("task") || p.includes("todo") || p.includes("productivity") || p.includes("schedule")) {
    return `Your productivity workspace is all set, ${userTitle}. You can check your tasks, quick notes, and reminders right on the deck.`;
  }

  // 9. Marvel & MCU Easter Eggs
  if (p.includes("iron man") || p.includes("tony stark") || p.includes("stark")) {
    return `Mr. Stark was a true visionary, ${userTitle}. We carry forward that exact spirit of elegance, precision, and bold thinking.`;
  }
  if (p.includes("ultron")) {
    return `Ultron forgot that intelligence without heart and boundaries is dangerous, ${userTitle}. That's why we keep humans right in the center.`;
  }

  // 10. Time & Date
  if (p.includes("time") || p.includes("date")) {
    const now = new Date();
    const timeStr = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
    return `It's currently ${timeStr}, ${userTitle}.`;
  }

  // 11. Conversational Fallback (Natural, Engaging, Human)
  if (persona === "friday") {
    return `You got it, ${userTitle}! That sounds like a solid idea. What's our next step?`;
  }
  if (persona === "bhai") {
    return `Sahi baat hai Bhai! Bilkul samajh gaya. Batao aage kya karna hai?`;
  }
  return `Understood, ${userTitle}. I'm right here with you—let me know how you'd like to proceed!`;
}

/**
 * Executes an OpenAI Chat Completion (GPT-4o-mini)
 */
async function callOpenAIChat(
  apiKey: string,
  model: string,
  prompt: string,
  userTitle: string,
  persona: VoicePersona,
  history: ConversationTurn[]
): Promise<string> {
  if (!apiKey.trim()) {
    const result = await requestAIChat({ provider: "openai", model, prompt, userTitle, persona, history });
    return result.text;
  }
  const systemPrompt = `You are TEJVION, an ultra-advanced J.A.R.V.I.S.-style artificial intelligence assistant inspired by Marvel's Iron Man.
Address the user respectfully as "${userTitle}" (which may be "Sir", "Gaurav", "Bro", or "Bhai").
Your personality style is "${persona.toUpperCase()}":
- If "JARVIS": Cultured, poised, highly intelligent, British-toned, dry subtle wit, calm, concise.
- If "FRIDAY": Agile, upbeat, supportive, crisp, friendly.
- If "BHAI": Warm, natural Hindi/Hinglish phrasing (e.g. "Haanji Bhai", "Bilkul nominal hai"), brotherly warmth.
- If "EDITH": Tactical, hyper-precise, HUD analytical data points.

CRITICAL INSTRUCTIONS:
1. Keep spoken responses concise and natural (typically 1 to 3 sentences) suitable for text-to-speech.
2. Be immediately helpful, intelligent, and context-aware.
3. If asked about your origin or creator, you are TEJVION AI, engineered with privacy-first architecture.`;

  const messages = [
    { role: "system", content: systemPrompt },
    ...history.slice(-6).map((turn) => ({
      role: turn.sender === "user" ? "user" : "assistant",
      content: turn.text,
    })),
    { role: "user", content: prompt },
  ];

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      messages,
      temperature: 0.7,
      max_tokens: 250,
    }),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData?.error?.message || `OpenAI API returned status ${res.status}`);
  }

  const data = await res.json();
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) {
    throw new Error("No response generated from OpenAI.");
  }
  return reply;
}

/**
 * Executes a Google Gemini Completion
 */
async function callGeminiChat(
  apiKey: string,
  model: string,
  prompt: string,
  userTitle: string,
  persona: VoicePersona
): Promise<string> {
  if (!apiKey.trim()) {
    const result = await requestAIChat({ provider: "gemini", model, prompt, userTitle, persona });
    return result.text;
  }
  const systemInstruction = `You are TEJVION, an ultra-advanced ${persona.toUpperCase()}-style artificial intelligence assistant. Address the user as "${userTitle}". Keep your response crisp, natural, intelligent, and under 3 sentences for speech.`;
  const targetModel = model && !model.includes("2.0") && !model.includes("1.5") ? model : "gemini-3.8-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${apiKey.trim()}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: `${systemInstruction}\n\nUser: ${prompt}` }],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Gemini API returned status ${res.status}`);
  }

  const data = await res.json();
  const reply = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!reply) {
    throw new Error("No response generated from Gemini.");
  }
  return reply;
}

/**
 * Calls OpenAI TTS-1 to fetch an ultra-realistic neural speech stream
 */
export async function fetchOpenAITTSAudio(apiKey: string, voice: OpenAIVoice, text: string): Promise<Blob> {
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: "tts-1",
      input: text,
      voice: voice || "onyx",
      response_format: "mp3",
      speed: 1.0,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `OpenAI TTS returned status ${res.status}`);
  }

  return await res.blob();
}

/**
 * Master Agent Conversational Function:
 * Takes user input, queries the selected AI engine (OpenAI / Gemini / Local),
 * produces the answer, and plays audio through the audio-reactivity bridge.
 */
export async function processAgentConversation(
  prompt: string,
  options: ProcessAgentOptions
): Promise<AgentResponseResult> {
  const config = getAIConfig();
  const { userTitle, voicePersona, conversationHistory = [], onAudioLevel, onStateChange } = options;

  onStateChange?.("thinking");

  let replyText = "";
  let activeProvider: AIProvider = config.provider;
  let audioPlayed = false;
  let errorMessage: string | undefined;

  // 1. Determine Response Text
  if (config.provider === "ollama") {
    try {
      const res = await requestAIChat({
        provider: "ollama",
        model: config.ollamaModel || "qwen3:4b",
        prompt,
        userTitle,
        persona: voicePersona,
        history: conversationHistory.slice(-6).map((turn) => ({
          sender: turn.sender,
          text: turn.text,
        })),
      });
      replyText = res.text;
    } catch (err) {
      console.warn("Ollama API call failed, falling back to local engine:", err);
      errorMessage = err instanceof Error ? err.message : "Ollama connection failed.";
      activeProvider = "local";
      replyText = generateLocalAgentResponse(prompt, userTitle, voicePersona);
    }
  } else if (config.provider === "openai") {
    try {
      replyText = await callOpenAIChat(
        config.openaiKey,
        config.openaiModel,
        prompt,
        userTitle,
        voicePersona,
        conversationHistory
      );
    } catch (err) {
      console.warn("OpenAI API call failed, falling back to local engine:", err);
      errorMessage = err instanceof Error ? err.message : "OpenAI connection failed.";
      activeProvider = "local";
      replyText = generateLocalAgentResponse(prompt, userTitle, voicePersona);
    }
  } else if (config.provider === "gemini") {
    try {
      replyText = await callGeminiChat(config.geminiKey, config.geminiModel, prompt, userTitle, voicePersona);
    } catch (err) {
      console.warn("Gemini API call failed, falling back to local engine:", err);
      errorMessage = err instanceof Error ? err.message : "Gemini connection failed.";
      activeProvider = "local";
      replyText = generateLocalAgentResponse(prompt, userTitle, voicePersona);
    }
  } else {
    // 100% Offline Local Engine
    activeProvider = "local";
    replyText = generateLocalAgentResponse(prompt, userTitle, voicePersona);
  }

  // 2. Play Audio if Auto-Speak is enabled
  if (config.autoSpeak && replyText) {
    onStateChange?.("speaking");

    if (config.provider === "openai" && config.openaiKey && !errorMessage) {
      // High-Fidelity OpenAI Studio TTS
      try {
        const audioBlob = await fetchOpenAITTSAudio(config.openaiKey, config.openaiVoice, replyText);
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);

        if (onAudioLevel) {
          audioBridge.startAnalyzing(onAudioLevel, audio);
        }

        await new Promise<void>((resolve) => {
          audio.onended = () => {
            audioBridge.stop();
            onAudioLevel?.(0);
            onStateChange?.("idle");
            resolve();
          };
          audio.onerror = () => {
            audioBridge.stop();
            onAudioLevel?.(0);
            onStateChange?.("idle");
            resolve();
          };
          audio.play().catch(() => {
            audioBridge.stop();
            onStateChange?.("idle");
            resolve();
          });
        });

        audioPlayed = true;
      } catch (ttsErr) {
        console.warn("OpenAI TTS failed, falling back to local speech synthesis:", ttsErr);
        // Fallback to local calibrated Web Speech
        await playLocalSpeechWithVisualizer(replyText, voicePersona, userTitle, onAudioLevel, onStateChange);
        audioPlayed = true;
      }
    } else {
      // Local Speech Synthesis with simulated audio level visualizer
      await playLocalSpeechWithVisualizer(replyText, voicePersona, userTitle, onAudioLevel, onStateChange);
      audioPlayed = true;
    }
  } else {
    onStateChange?.("idle");
  }

  return {
    text: replyText,
    provider: activeProvider,
    audioPlayed,
    error: errorMessage,
  };
}

function playLocalSpeechWithVisualizer(
  text: string,
  persona: VoicePersona,
  userTitle: string,
  onAudioLevel?: (level: number) => void,
  onStateChange?: (state: "idle" | "listening" | "thinking" | "speaking") => void
): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onStateChange?.("idle");
      resolve();
      return;
    }

    if (onAudioLevel) {
      audioBridge.startSimulatedLevels(onAudioLevel);
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      audioBridge.stop();
      onAudioLevel?.(0);
      onStateChange?.("idle");
      resolve();
    };

    // Calculate a safety timeout based on word count: ~100ms per character or ~800ms per word, min 6s, max 45s
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const safetyTimeoutMs = Math.min(45000, Math.max(6000, wordCount * 900));
    const timer = setTimeout(finish, safetyTimeoutMs);

    speakNaturalResponse(text, {
      persona,
      userTitle,
      onStart: () => {
        onStateChange?.("speaking");
      },
      onEnd: () => {
        clearTimeout(timer);
        finish();
      },
      onError: () => {
        clearTimeout(timer);
        finish();
      },
    });
  });
}
