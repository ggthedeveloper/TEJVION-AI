// Natural Human Voice Engine for TEJVION / JARVIS
// Transforms flat robotic browser TTS into warm, natural, human delivery

export type VoicePersona = "jarvis" | "friday" | "edith" | "bhai";

const BANNED_ROBOTIC_VOICES = [
  "fred",
  "albert",
  "ralph",
  "bruce",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "deranged",
  "good news",
  "hysterical",
  "jester",
  "organ",
  "pipe organ",
  "trinoids",
  "whisper",
  "wobble",
  "zarvox",
  "junior",
  "kathy",
  "princess",
];

let cachedVoices: SpeechSynthesisVoice[] = [];

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  const loadVoices = () => {
    try {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length > 0) {
        cachedVoices = list;
      }
    } catch {
      // ignore
    }
  };

  loadVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
}

/**
 * Humanizes raw text before speech synthesis.
 * Strips code blocks, markdown punctuation, and converts technical abbreviations
 * into natural spoken English with human breathing pauses.
 */
export function humanizeSpokenText(raw: string): string {
  if (!raw) return "";
  let text = raw;

  // 1. Remove Markdown code blocks and technical snippets
  text = text.replace(/```[\s\S]*?```/g, "Code block omitted.");
  text = text.replace(/`([^`]+)`/g, "$1");

  // 2. Remove Markdown links, retaining link anchor text
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // 3. Remove Markdown headers, bold, italic, quotes, list bullets
  text = text.replace(/^#+\s+/gm, "");
  text = text.replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, "$1");
  text = text.replace(/^>\s+/gm, "");
  text = text.replace(/^[-*+]\s+/gm, "");

  // 4. Translate technical acronyms into natural conversational speech
  text = text.replace(/\bTEJVION\b/g, "Tejvion");
  text = text.replace(/\bAI\b/g, "A.I.");
  text = text.replace(/\bAPI\b/g, "A.P.I.");
  text = text.replace(/\bUI\b/g, "U.I.");
  text = text.replace(/\bHUD\b/gi, "hud");
  text = text.replace(/\bOS\b/g, "O.S.");
  text = text.replace(/\bmacOS\b/gi, "Mac OS");
  text = text.replace(/\bVS Code\b/gi, "V.S. Code");
  text = text.replace(/\bv(\d+)\.(\d+)\.(\d+)\b/gi, "version $1 point $2 point $3");

  // 5. Expand punctuation for human pauses and natural breathing rhythm
  text = text.replace(/[\u2014\u2013-]/g, ", ");
  text = text.replace(/\.{2,}/g, "... ");
  text = text.replace(/([.!?])\s*/g, "$1 ");
  text = text.replace(/,\s*/g, ", ");
  text = text.replace(/:\s*/g, ": ");

  return text.trim();
}

/**
 * Finds the highest quality, most natural, human-sounding voice in the user's OS/browser.
 */
export function getNaturalVoice(
  voices: SpeechSynthesisVoice[],
  persona: VoicePersona = "jarvis",
  userTitle?: string
): SpeechSynthesisVoice | null {
  const sourceVoices = voices && voices.length > 0 ? voices : cachedVoices;
  if (!sourceVoices || sourceVoices.length === 0) return null;

  // Filter out ancient low-quality robotic voices
  const candidates = sourceVoices.filter((v) => {
    const nameLower = v.name.toLowerCase();
    return !BANNED_ROBOTIC_VOICES.some((banned) => nameLower.includes(banned));
  });

  const voicePool = candidates.length > 0 ? candidates : sourceVoices;
  const effectivePersona: VoicePersona = userTitle === "Bhai" ? "bhai" : persona;

  const scored = voicePool.map((v) => {
    let score = 0;
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase().replace("_", "-");

    // Heavy boost for modern Siri, Neural, Premium, and Enhanced human studio voices
    if (name.includes("siri")) {
      score += 700;
    }
    if (name.includes("enhanced") || name.includes("premium")) {
      score += 650;
    }
    if (name.includes("natural") || name.includes("neural") || name.includes("online (natural)")) {
      score += 600;
    }

    // Penalize low-bitrate compact voices when high-definition versions exist
    if (name.includes("compact") || name.includes("legacy")) {
      score -= 500;
    }

    if (effectivePersona === "jarvis") {
      // British cultured Paul Bettany JARVIS tone
      if (name.includes("daniel")) score += 1200;
      else if (name.includes("google uk english male")) score += 1100;
      else if (name.includes("oliver")) score += 1000;
      else if (name.includes("george")) score += 900;
      else if (name.includes("guy")) score += 850;
      else if (name.includes("arthur") || name.includes("malcolm")) score += 800;
      else if (lang === "en-gb" || lang.startsWith("en-gb")) score += 700;
      else if (name.includes("google us english")) score += 550;
      else if (name.includes("nathan") || name.includes("evan")) score += 500;
      else if (name.includes("alex")) score += 200;
      else if (lang.startsWith("en")) score += 100;
    } else if (effectivePersona === "bhai") {
      // Indian English / Hindi warm persona
      if (name.includes("rishi")) score += 1200;
      else if (name.includes("google indian english") || name.includes("en-in")) score += 1100;
      else if (name.includes("google हिन्दी") || name.includes("hi-in")) score += 1050;
      else if (name.includes("veena") || name.includes("lekha")) score += 950;
      else if (name.includes("hemant") || name.includes("kalpana")) score += 900;
      else if (lang.startsWith("hi")) score += 850;
      else if (lang === "en-in" || lang.startsWith("en-in")) score += 750;
      else if (name.includes("daniel")) score += 400;
      else if (lang.startsWith("en")) score += 200;
    } else if (effectivePersona === "friday") {
      // Warm, natural female assistant
      if (name.includes("samantha")) score += 1200;
      else if (name.includes("ava")) score += 1150;
      else if (name.includes("serena")) score += 1100;
      else if (name.includes("google uk english female")) score += 1050;
      else if (name.includes("google us english")) score += 1000;
      else if (name.includes("victoria")) score += 900;
      else if (name.includes("karen")) score += 850;
      else if (lang.startsWith("en")) score += 200;
    } else if (effectivePersona === "edith") {
      // Crisp modern tactical assistant
      if (name.includes("zoe")) score += 1200;
      else if (name.includes("karen")) score += 1100;
      else if (name.includes("google us english")) score += 1050;
      else if (name.includes("moira") || name.includes("fiona")) score += 950;
      else if (name.includes("samantha")) score += 850;
      else if (lang.startsWith("en")) score += 200;
    }

    if (v.default) score += 25;

    return { voice: v, score };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored[0]?.voice || voicePool[0] || null;
}

export interface NaturalSpeechOptions {
  persona?: VoicePersona;
  userTitle?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err: unknown) => void;
}

/**
 * Speaks text using calibrated human cadence, prosody, and the best available natural voice.
 */
export function speakNaturalResponse(
  text: string,
  options: NaturalSpeechOptions = {}
): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  const humanized = humanizeSpokenText(text);
  if (!humanized) return;

  const utterance = new SpeechSynthesisUtterance(humanized);

  // Calibrated natural human acoustic settings:
  // Pitch 1.0 preserves the authentic human vocal timbre and formant balance
  // Rate 1.0 delivers natural conversational pacing without robotic flanging
  utterance.pitch = options.pitch ?? 1.0;
  utterance.rate = options.rate ?? 1.0;
  utterance.volume = options.volume ?? 1.0;

  const voices = synth.getVoices();
  const naturalVoice = getNaturalVoice(
    voices,
    options.persona ?? "jarvis",
    options.userTitle
  );

  if (naturalVoice) {
    utterance.voice = naturalVoice;
    utterance.lang = naturalVoice.lang;
  } else {
    utterance.lang = "en-US";
  }

  utterance.onstart = () => {
    options.onStart?.();
  };

  utterance.onend = () => {
    options.onEnd?.();
  };

  utterance.onerror = (e) => {
    options.onError?.(e);
  };

  synth.speak(utterance);
}

export function stopNaturalSpeaking(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
