/**
 * TEJVION Voice Types (Phase 2 Voice Experience & MCU Voice Profiles)
 */

export type RecognitionState =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "processing"
  | "ready"
  | "error";

export type SynthesisState = "idle" | "speaking" | "paused" | "unsupported";

export type SpeechLanguage = "en-US" | "en-IN" | "hi-IN" | "hinglish";

export interface RecognitionLanguageOption {
  code: SpeechLanguage;
  label: string;
  bcp47: string;
  isExperimental?: boolean;
}

export const SUPPORTED_LANGUAGES: RecognitionLanguageOption[] = [
  { code: "en-US", label: "English (US)", bcp47: "en-US" },
  { code: "en-IN", label: "English (India)", bcp47: "en-IN" },
  { code: "hi-IN", label: "हिन्दी / Hindi", bcp47: "hi-IN" },
  {
    code: "hinglish",
    label: "Hinglish (Best-effort experimental)",
    bcp47: "en-IN",
    isExperimental: true,
  },
];

export type VoiceProfileId = "jarvis" | "vision" | "edith" | "friday";

export type VoiceGenderPreference = "male" | "female";

export interface VoiceProfileConfig {
  id: VoiceProfileId;
  name: string;
  label: string;
  personaTagline: string;
  genderPreference: VoiceGenderPreference;
  defaultRate: number; // 0.5 to 2.0
  defaultPitch: number; // 0.5 to 1.5
  samplePhrases: {
    en: string;
    hi: string;
  };
}

export const VOICE_PROFILES: VoiceProfileConfig[] = [
  {
    id: "jarvis",
    name: "JARVIS",
    label: "JARVIS-inspired",
    personaTagline: "Distinguished, calm, polished, intelligent male-presenting delivery",
    genderPreference: "male",
    defaultRate: 0.95,
    defaultPitch: 0.95,
    samplePhrases: {
      en: "All systems online and operational. At your service, sir.",
      hi: "सभी प्रणालियाँ सुचारू रूप से कार्यरत हैं। आपकी सेवा में तत्पर हूँ।",
    },
  },
  {
    id: "vision",
    name: "VISION",
    label: "VISION-inspired",
    personaTagline: "Warm, thoughtful, measured, gentle male-presenting delivery",
    genderPreference: "male",
    defaultRate: 0.85,
    defaultPitch: 0.90,
    samplePhrases: {
      en: "A thing isn't beautiful because it lasts. I am listening thoughtfully.",
      hi: "कोई वस्तु केवल स्थायी होने से सुंदर नहीं बनती। मैं धैर्यपूर्वक सुन रहा हूँ।",
    },
  },
  {
    id: "edith",
    name: "EDITH",
    label: "EDITH-inspired",
    personaTagline: "Precise, confident, concise, analytical female-presenting delivery",
    genderPreference: "female",
    defaultRate: 1.05,
    defaultPitch: 1.05,
    samplePhrases: {
      en: "Diagnostic feed verified. Tactical and situational telemetry ready.",
      hi: "नैदानिक डेटा सत्यापित हुआ। रणनीतिक विश्लेषण तैयार है।",
    },
  },
  {
    id: "friday",
    name: "FRIDAY",
    label: "FRIDAY-inspired",
    personaTagline: "Natural, agile, friendly, quick, confident female-presenting delivery",
    genderPreference: "female",
    defaultRate: 1.10,
    defaultPitch: 1.00,
    samplePhrases: {
      en: "Good to go! Standing by and ready whenever you are.",
      hi: "सब ठीक है! मैं तैयार हूँ, जब भी आप निर्देश दें।",
    },
  },
];

export function getVoiceProfile(id: VoiceProfileId): VoiceProfileConfig {
  const profile = VOICE_PROFILES.find((p) => p.id === id);
  return profile ?? VOICE_PROFILES[0];
}

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  default: boolean;
}

export interface VoiceSettings {
  voiceInputEnabled: boolean;
  speechOutputEnabled: boolean;
  profile: VoiceProfileId;
  language: SpeechLanguage;
  voiceURI: string;
  rate: number; // 0.75 to 1.75
  pitch: number; // 0.8 to 1.2
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voiceInputEnabled: true,
  speechOutputEnabled: true,
  profile: "jarvis",
  language: "en-US",
  voiceURI: "",
  rate: 0.95,
  pitch: 0.95,
};

export interface SpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}
