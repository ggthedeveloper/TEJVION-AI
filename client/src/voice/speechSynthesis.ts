import type { VoiceOption, VoiceProfileConfig, SpeechLanguage } from "./types.js";

export interface SpeechSynthesisCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (errorMessage: string) => void;
  onPause?: () => void;
  onResume?: () => void;
}

export interface SpeechPlaybackOptions {
  voiceURI?: string;
  rate?: number;
  pitch?: number;
  lang?: string;
}

export interface VoiceFallbackInfo {
  isFallback: boolean;
  status: "optimal" | "gender-fallback" | "language-fallback" | "no-voices";
  message: string;
}

const MALE_NAME_REGEX =
  /\b(daniel|george|oliver|guy|david|mark|james|thomas|rishi|hemant|male|alex|fred|bruce|ralph|tom|arthur|neil|vikram|aarav)\b/i;

const FEMALE_NAME_REGEX =
  /\b(samantha|victoria|karen|moira|fiona|tessa|zira|susan|veena|lekha|kalpana|female|siri|hazel|jenny|kate|alice|priya|ananya)\b/i;

/**
 * Checks whether the current browser supports SpeechSynthesis (TTS).
 */
export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Heuristically finds the best matching available system voice
 * for a requested MCU personality profile and target language.
 */
export function findBestVoiceForProfile(
  voices: VoiceOption[],
  profile: VoiceProfileConfig,
  lang: SpeechLanguage
): VoiceOption | undefined {
  if (voices.length === 0) return undefined;

  const targetLangLower = lang.toLowerCase();
  const isHindi = targetLangLower.startsWith("hi");
  const isIndianEnglish = targetLangLower === "en-in" || targetLangLower === "hinglish";

  // Score candidate voices
  const scored = voices.map((v) => {
    let score = 0;
    const voiceLang = v.lang.toLowerCase().replace("_", "-");
    const voiceName = v.name.toLowerCase();

    const isMale = MALE_NAME_REGEX.test(voiceName);
    const isFemale = FEMALE_NAME_REGEX.test(voiceName);
    const matchesGender = profile.genderPreference === "male" ? isMale : isFemale;
    const opposesGender = profile.genderPreference === "male" ? isFemale : isMale;

    if (isHindi) {
      if (voiceLang.startsWith("hi")) {
        score += 100;
        if (matchesGender) score += 50;
        else if (opposesGender) score -= 10;
      }
    } else if (isIndianEnglish) {
      if (voiceLang === "en-in" || voiceLang.startsWith("en-in")) {
        score += 100;
        if (matchesGender) score += 50;
        else if (opposesGender) score -= 10;
      } else if (voiceLang.startsWith("en")) {
        score += 50;
        if (matchesGender) score += 20;
      } else if (voiceLang.startsWith("hi")) {
        score += 30; // Hinglish best-effort fallback
      }
    } else {
      // en-US or standard English
      if (voiceLang === "en-us" || voiceLang.startsWith("en-us")) {
        score += 100;
        if (matchesGender) score += 50;
        else if (opposesGender) score -= 10;
      } else if (voiceLang.startsWith("en")) {
        score += 50;
        if (matchesGender) score += 20;
      }
    }

    if (v.default) score += 5;

    // Boost modern natural, neural, and enhanced human voices
    if (
      voiceName.includes("enhanced") ||
      voiceName.includes("premium") ||
      voiceName.includes("natural") ||
      voiceName.includes("neural") ||
      voiceName.includes("online")
    ) {
      score += 40;
    }

    // Penalize ancient low-quality robotic novelty voices
    if (
      /\b(fred|albert|ralph|bruce|bad news|bells|boing|cellos|deranged|good news|hysterical|jester|organ|trinoids|whisper|zarvox|junior|kathy|princess)\b/i.test(voiceName)
    ) {
      score -= 200;
    }

    return { voice: v, score };
  });

  scored.sort((a, b) => b.score - a.score);

  if (scored[0].score <= 0) {
    const defaultVoice = voices.find((v) => v.default);
    return defaultVoice || voices[0];
  }

  return scored[0].voice;
}

/**
 * Returns truthful, user-facing disclosure information regarding voice matching
 * and any fallback applied in the current browser/OS environment.
 */
export function getVoiceFallbackInfo(
  selectedVoice: VoiceOption | undefined,
  profile: VoiceProfileConfig,
  lang: SpeechLanguage
): VoiceFallbackInfo {
  if (!selectedVoice) {
    return {
      isFallback: true,
      status: "no-voices",
      message: "No speech voices detected in this browser or OS environment.",
    };
  }

  const voiceLang = selectedVoice.lang.toLowerCase().replace("_", "-");
  const voiceName = selectedVoice.name.toLowerCase();
  const isMale = MALE_NAME_REGEX.test(voiceName);
  const isFemale = FEMALE_NAME_REGEX.test(voiceName);
  const matchesGender = profile.genderPreference === "male" ? isMale : isFemale;

  const targetLangLower = lang.toLowerCase();

  if (targetLangLower.startsWith("hi")) {
    if (!voiceLang.startsWith("hi")) {
      return {
        isFallback: true,
        status: "language-fallback",
        message: `No Hindi system voice available. Using fallback voice ${selectedVoice.name} (${selectedVoice.lang}).`,
      };
    }
  } else if (targetLangLower === "en-in" && !voiceLang.startsWith("en-in")) {
    return {
      isFallback: true,
      status: "language-fallback",
      message: `No Indian English (en-IN) system voice available. Using ${selectedVoice.name} (${selectedVoice.lang}).`,
    };
  } else if (targetLangLower === "hinglish") {
    return {
      isFallback: false,
      status: "optimal",
      message: `Hinglish mode (experimental): Using ${selectedVoice.name} (${selectedVoice.lang}). Code-switching quality depends on local TTS engine.`,
    };
  }

  if (!matchesGender) {
    return {
      isFallback: true,
      status: "gender-fallback",
      message: `Matched ${selectedVoice.name} (${selectedVoice.lang}). Gender preference (${profile.genderPreference}) is best-effort depending on OS voice inventory.`,
    };
  }

  return {
    isFallback: false,
    status: "optimal",
    message: `Using ${selectedVoice.name} (${selectedVoice.lang}) for ${profile.label}.`,
  };
}

/**
 * Adapter managing text-to-speech synthesis via the Web Speech API.
 */
export class SpeechSynthesizer {
  /**
   * Retrieves available voices from the browser, waiting for voiceschanged if needed.
   */
  public async getAvailableVoices(): Promise<VoiceOption[]> {
    if (!isSpeechSynthesisSupported()) {
      return [];
    }

    const synth = window.speechSynthesis;

    return new Promise((resolve) => {
      let voices = synth.getVoices();
      if (voices.length > 0) {
        resolve(this.mapVoices(voices));
        return;
      }

      // Some browsers load voices asynchronously
      const handleVoicesChanged = () => {
        voices = synth.getVoices();
        synth.removeEventListener("voiceschanged", handleVoicesChanged);
        resolve(this.mapVoices(voices));
      };

      synth.addEventListener("voiceschanged", handleVoicesChanged);

      // Fallback timeout in case voiceschanged never fires (e.g. headless/test environments)
      setTimeout(() => {
        synth.removeEventListener("voiceschanged", handleVoicesChanged);
        resolve(this.mapVoices(synth.getVoices()));
      }, 500);
    });
  }

  /**
   * Speaks the provided text using explicit user playback.
   */
  public speak(
    text: string,
    options: SpeechPlaybackOptions,
    callbacks: SpeechSynthesisCallbacks
  ): void {
    if (!isSpeechSynthesisSupported()) {
      callbacks.onError?.(
        "Text-to-speech is not supported by your browser."
      );
      return;
    }

    const trimmedText = text.trim();
    if (!trimmedText) {
      callbacks.onError?.("No text provided to speak.");
      return;
    }

    const synth = window.speechSynthesis;

    // Cancel any ongoing speech before starting a new one
    synth.cancel();

    try {
      const utterance = new SpeechSynthesisUtterance(trimmedText);

      // Apply rate (bounded safely between 0.5 and 2.0)
      if (typeof options.rate === "number") {
        utterance.rate = Math.max(0.5, Math.min(options.rate, 2.0));
      }

      // Apply pitch (bounded safely between 0.5 and 1.5)
      if (typeof options.pitch === "number") {
        utterance.pitch = Math.max(0.5, Math.min(options.pitch, 1.5));
      }

      // Match voice if requested
      if (options.voiceURI) {
        const voices = synth.getVoices();
        const selectedVoice = voices.find((v) => v.voiceURI === options.voiceURI);
        if (selectedVoice) {
          utterance.voice = selectedVoice;
        }
      }

      if (options.lang) {
        utterance.lang = options.lang;
      }

      utterance.onstart = () => {
        callbacks.onStart?.();
      };

      utterance.onend = () => {
        callbacks.onEnd?.();
      };

      utterance.onpause = () => {
        callbacks.onPause?.();
      };

      utterance.onresume = () => {
        callbacks.onResume?.();
      };

      utterance.onerror = (event) => {
        if (event.error === "canceled" || event.error === "interrupted") {
          // Graceful user cancellation
          callbacks.onEnd?.();
          return;
        }
        callbacks.onError?.(
          "An error occurred during speech playback. Please try again."
        );
      };

      synth.speak(utterance);
    } catch {
      callbacks.onError?.("Failed to start speech synthesis.");
    }
  }

  /**
   * Pauses active speech playback.
   */
  public pause(): void {
    if (isSpeechSynthesisSupported() && window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
    }
  }

  /**
   * Resumes paused speech playback.
   */
  public resume(): void {
    if (isSpeechSynthesisSupported() && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  }

  /**
   * Immediately stops any speech playback.
   */
  public stop(): void {
    if (isSpeechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  public isSpeaking(): boolean {
    return isSpeechSynthesisSupported() && window.speechSynthesis.speaking;
  }

  public isPaused(): boolean {
    return isSpeechSynthesisSupported() && window.speechSynthesis.paused;
  }

  private mapVoices(voices: SpeechSynthesisVoice[]): VoiceOption[] {
    return voices.map((v) => ({
      voiceURI: v.voiceURI,
      name: v.name,
      lang: v.lang,
      default: v.default,
    }));
  }
}
