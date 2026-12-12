import { describe, it, expect } from "vitest";
import {
  findBestVoiceForProfile,
  getVoiceFallbackInfo,
} from "../../client/src/voice/speechSynthesis.js";
import { splitSpeechIntoChunks } from "../../client/src/voice/naturalVoiceEngine.js";
import {
  VOICE_PROFILES,
  getVoiceProfile,
  type VoiceOption,
} from "../../client/src/voice/types.js";

describe("Voice Profile Heuristics & Matching Matrix", () => {
  const mockVoices: VoiceOption[] = [
    { voiceURI: "daniel-en-uk", name: "Daniel (British English)", lang: "en-GB", default: false },
    { voiceURI: "alex-en-us", name: "Alex", lang: "en-US", default: true },
    { voiceURI: "samantha-en-us", name: "Samantha", lang: "en-US", default: false },
    { voiceURI: "rishi-en-in", name: "Rishi", lang: "en-IN", default: false },
    { voiceURI: "veena-en-in", name: "Veena", lang: "en-IN", default: false },
    { voiceURI: "lekha-hi-in", name: "Lekha", lang: "hi-IN", default: false },
    { voiceURI: "hemant-hi-in", name: "Hemant", lang: "hi-IN", default: false },
  ];

  it("matches male-presenting voices for JARVIS-inspired profile", () => {
    const jarvis = getVoiceProfile("jarvis");

    // US English
    const enUsVoice = findBestVoiceForProfile(mockVoices, jarvis, "en-US");
    expect(enUsVoice?.name).toBe("Alex");

    // Indian English
    const enInVoice = findBestVoiceForProfile(mockVoices, jarvis, "en-IN");
    expect(enInVoice?.name).toBe("Rishi");

    // Hindi
    const hiVoice = findBestVoiceForProfile(mockVoices, jarvis, "hi-IN");
    expect(hiVoice?.name).toBe("Hemant");
  });

  it("matches male-presenting voices for VISION-inspired profile", () => {
    const vision = getVoiceProfile("vision");

    // US English
    const enUsVoice = findBestVoiceForProfile(mockVoices, vision, "en-US");
    expect(enUsVoice?.name).toBe("Alex");

    // Indian English
    const enInVoice = findBestVoiceForProfile(mockVoices, vision, "en-IN");
    expect(enInVoice?.name).toBe("Rishi");

    // Hindi
    const hiVoice = findBestVoiceForProfile(mockVoices, vision, "hi-IN");
    expect(hiVoice?.name).toBe("Hemant");
  });

  it("matches female-presenting voices for EDITH-inspired profile", () => {
    const edith = getVoiceProfile("edith");

    // US English
    const enUsVoice = findBestVoiceForProfile(mockVoices, edith, "en-US");
    expect(enUsVoice?.name).toBe("Samantha");

    // Indian English
    const enInVoice = findBestVoiceForProfile(mockVoices, edith, "en-IN");
    expect(enInVoice?.name).toBe("Veena");

    // Hindi
    const hiVoice = findBestVoiceForProfile(mockVoices, edith, "hi-IN");
    expect(hiVoice?.name).toBe("Lekha");
  });

  it("matches female-presenting voices for FRIDAY-inspired profile", () => {
    const friday = getVoiceProfile("friday");

    // US English
    const enUsVoice = findBestVoiceForProfile(mockVoices, friday, "en-US");
    expect(enUsVoice?.name).toBe("Samantha");

    // Indian English
    const enInVoice = findBestVoiceForProfile(mockVoices, friday, "en-IN");
    expect(enInVoice?.name).toBe("Veena");

    // Hindi
    const hiVoice = findBestVoiceForProfile(mockVoices, friday, "hi-IN");
    expect(hiVoice?.name).toBe("Lekha");
  });

  it("gracefully falls back when no voices match gender", () => {
    const maleOnlyVoices: VoiceOption[] = [
      { voiceURI: "daniel", name: "Daniel", lang: "en-US", default: true },
    ];
    const edith = getVoiceProfile("edith"); // female preference

    const matched = findBestVoiceForProfile(maleOnlyVoices, edith, "en-US");
    expect(matched?.name).toBe("Daniel");

    const disclosure = getVoiceFallbackInfo(matched, edith, "en-US");
    expect(disclosure.isFallback).toBe(true);
    expect(disclosure.status).toBe("gender-fallback");
    expect(disclosure.message).toContain("Gender preference (female) is best-effort");
  });

  it("gracefully falls back when no voices match target language", () => {
    const englishOnlyVoices: VoiceOption[] = [
      { voiceURI: "alex", name: "Alex", lang: "en-US", default: true },
    ];
    const jarvis = getVoiceProfile("jarvis");

    const matched = findBestVoiceForProfile(englishOnlyVoices, jarvis, "hi-IN");
    expect(matched?.name).toBe("Alex");

    const disclosure = getVoiceFallbackInfo(matched, jarvis, "hi-IN");
    expect(disclosure.isFallback).toBe(true);
    expect(disclosure.status).toBe("language-fallback");
    expect(disclosure.message).toContain("No Hindi system voice available");
  });

  it("truthfully handles completely empty voice inventories", () => {
    const jarvis = getVoiceProfile("jarvis");
    const matched = findBestVoiceForProfile([], jarvis, "en-US");
    expect(matched).toBeUndefined();

    const disclosure = getVoiceFallbackInfo(undefined, jarvis, "en-US");
    expect(disclosure.isFallback).toBe(true);
    expect(disclosure.status).toBe("no-voices");
    expect(disclosure.message).toContain("No speech voices detected");
  });

  it("validates all 4 profiles have distinct configurations and sample phrases in en and hi", () => {
    expect(VOICE_PROFILES.length).toBe(4);

    const ids = VOICE_PROFILES.map((p) => p.id);
    expect(new Set(ids).size).toBe(4);

    for (const profile of VOICE_PROFILES) {
      expect(profile.samplePhrases.en).toBeTruthy();
      expect(profile.samplePhrases.hi).toBeTruthy();
      expect(profile.defaultRate).toBeGreaterThan(0.5);
      expect(profile.defaultPitch).toBeGreaterThan(0.5);
      expect(profile.label).toContain("-inspired");
    }
  });

  it("breaks long assistant replies at natural sentence boundaries for smoother TTS", () => {
    const chunks = splitSpeechIntoChunks(
      "The local core is ready. I can help with your tasks, notes, and daily plan. " +
        "When an action changes something, I will ask for your approval first.",
      40
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 40)).toBe(true);
    expect(chunks[0]).toBe("The local core is ready.");
    expect(chunks.at(-1)).toContain("approval first.");
  });
});
