// Natural Human Voice Engine for TEJVION / JARVIS
// Transforms flat robotic browser TTS into warm, natural, human delivery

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

export type VoicePersona = "jarvis" | "friday" | "edith" | "bhai";

/**
 * Finds the highest quality, most natural, human-sounding voice in the user's OS/browser.
 */
export function getNaturalVoice(
  voices: SpeechSynthesisVoice[],
  persona: VoicePersona = "jarvis",
  userTitle?: string
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  // Filter out ancient low-quality robotic voices
  const candidates = voices.filter((v) => {
    const nameLower = v.name.toLowerCase();
    return !BANNED_ROBOTIC_VOICES.some((banned) => nameLower.includes(banned));
  });

  const voicePool = candidates.length > 0 ? candidates : voices;

  const effectivePersona: VoicePersona =
    userTitle === "Bhai" ? "bhai" : persona;

  const scored = voicePool.map((v) => {
    let score = 0;
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase().replace("_", "-");

    // Enhanced / Natural / Neural boost
    if (
      name.includes("enhanced") ||
      name.includes("premium") ||
      name.includes("natural") ||
      name.includes("neural") ||
      name.includes("online")
    ) {
      score += 400;
    }

    if (effectivePersona === "jarvis") {
      // British cultured Paul Bettany JARVIS tone
      if (name.includes("daniel")) score += 1000;
      else if (name.includes("google uk english male")) score += 950;
      else if (name.includes("oliver")) score += 900;
      else if (name.includes("george")) score += 800;
      else if (name.includes("guy")) score += 750;
      else if (lang === "en-gb" || lang.startsWith("en-gb")) score += 600;
      else if (name.includes("google us english")) score += 500;
      else if (name.includes("alex")) score += 200; // macOS Alex as standard fallback
      else if (lang.startsWith("en")) score += 100;
    } else if (effectivePersona === "bhai") {
      // Indian English / Hindi warm persona
      if (name.includes("rishi")) score += 1000;
      else if (name.includes("google indian english") || name.includes("en-in")) score += 900;
      else if (name.includes("veena") || name.includes("lekha")) score += 850;
      else if (lang.startsWith("hi")) score += 800;
      else if (lang === "en-in" || lang.startsWith("en-in")) score += 700;
      else if (name.includes("daniel")) score += 400;
      else if (lang.startsWith("en")) score += 200;
    } else if (effectivePersona === "friday") {
      // Warm, natural female assistant
      if (name.includes("samantha")) score += 1000;
      else if (name.includes("google us english") || name.includes("google uk english female")) score += 950;
      else if (name.includes("serena")) score += 900;
      else if (name.includes("victoria")) score += 850;
      else if (name.includes("karen")) score += 800;
      else if (lang.startsWith("en")) score += 200;
    } else if (effectivePersona === "edith") {
      // Crisp modern tactical assistant
      if (name.includes("karen")) score += 1000;
      else if (name.includes("google us english")) score += 900;
      else if (name.includes("moira") || name.includes("fiona")) score += 800;
      else if (name.includes("samantha")) score += 750;
      else if (lang.startsWith("en")) score += 200;
    }

    // Prefer default voices if scores match
    if (v.default) score += 25;

    return { voice: v, score };
  });

  scored.sort((a, b) => b.score - a.score);

  return scored[0]?.voice || voicePool[0];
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

  // Natural prosody text polishing: Add slight pauses at punctuation
  const polishedText = text
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s*\.\s*/g, ". ")
    .replace(/\s*\?\s*/g, "? ")
    .replace(/\s*!\s*/g, "! ")
    .trim();

  if (!polishedText) return;

  const utterance = new SpeechSynthesisUtterance(polishedText);

  // Calibrated natural human acoustic settings
  // Slightly relaxed rate (0.94) and warm resonance (0.93) avoid robotic tinny speed
  utterance.rate = options.rate ?? 0.94;
  utterance.pitch = options.pitch ?? 0.93;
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
