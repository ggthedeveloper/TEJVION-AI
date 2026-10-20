import {
  type RecognitionState,
  type SpeechLanguage,
  SUPPORTED_LANGUAGES,
} from "./types.js";

// Specific Web Speech Recognition interfaces for strict type-safety without `any`
interface SpeechRecognitionResultItem {
  readonly transcript: string;
  readonly confidence?: number;
}

interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent {
  readonly error: string;
  readonly message?: string;
}

interface ISpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => ISpeechRecognitionInstance;

interface IWindowSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export interface SpeechRecognitionCallbacks {
  onStateChange: (state: RecognitionState) => void;
  onInterimResult: (interimText: string) => void;
  onFinalResult: (finalText: string) => void;
  onError: (errorMessage: string) => void;
}

/**
 * Checks whether the current browser supports native Speech Recognition.
 */
export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as unknown as IWindowSpeech;
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

/**
 * Adapter managing the browser SpeechRecognition session.
 */
export class SpeechRecognizer {
  private recognitionInstance: ISpeechRecognitionInstance | null = null;
  private isUserCanceling = false;

  /**
   * Starts a speech recognition session with explicit user initiation.
   */
  public start(language: SpeechLanguage, callbacks: SpeechRecognitionCallbacks): void {
    if (!isSpeechRecognitionSupported()) {
      callbacks.onError(
        "Web Speech Recognition is not supported by your browser. You can type directly in the text composer below."
      );
      callbacks.onStateChange("error");
      return;
    }

    // Stop any existing session
    this.abort();
    this.isUserCanceling = false;

    const win = window as unknown as IWindowSpeech;
    const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      callbacks.onError("Speech recognition constructor unavailable.");
      callbacks.onStateChange("error");
      return;
    }

    try {
      callbacks.onStateChange("requesting_permission");
      const recognition = new SpeechRecognition();
      this.recognitionInstance = recognition;

      // Resolve BCP-47 language tag
      const langOption = SUPPORTED_LANGUAGES.find((l) => l.code === language);
      recognition.lang = langOption ? langOption.bcp47 : "en-US";
      recognition.continuous = false; // Single utterance turn for privacy and accuracy
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        callbacks.onStateChange("listening");
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let interimTranscript = "";
        let finalTranscript = "";

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? "";
          if (result.isFinal) {
            finalTranscript += text;
          } else {
            interimTranscript += text;
          }
        }

        if (interimTranscript) {
          callbacks.onInterimResult(interimTranscript);
        }

        if (finalTranscript) {
          callbacks.onFinalResult(finalTranscript);
          callbacks.onStateChange("ready");
        }
      };

      let hasError = false;

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (this.isUserCanceling && (event.error === "aborted" || event.error === "canceled")) {
          // Graceful user cancellation, not a failure
          callbacks.onStateChange("idle");
          return;
        }

        hasError = true;
        callbacks.onStateChange("error");
        const mappedMessage = this.mapErrorMessage(event.error);
        callbacks.onError(mappedMessage);
      };

      recognition.onend = () => {
        this.recognitionInstance = null;
        if (!this.isUserCanceling && !hasError) {
          callbacks.onStateChange("idle");
        }
      };

      recognition.start();
    } catch {
      callbacks.onStateChange("error");
      callbacks.onError(
        "Failed to initiate microphone capture. Please check browser permissions and try again."
      );
    }
  }

  /**
   * Finishes recognition and processes any spoken audio captured so far.
   */
  public stop(): void {
    if (this.recognitionInstance) {
      try {
        this.recognitionInstance.stop();
      } catch {
        // Ignored if already stopped
      }
    }
  }

  /**
   * Immediately aborts speech recognition and resets state without processing.
   */
  public abort(): void {
    this.isUserCanceling = true;
    if (this.recognitionInstance) {
      try {
        this.recognitionInstance.abort();
      } catch {
        // Ignored
      }
      this.recognitionInstance = null;
    }
  }

  private mapErrorMessage(errorCode: string): string {
    switch (errorCode) {
      case "not-allowed":
      case "service-not-allowed":
        return "Microphone access was denied or dismissed. Please allow microphone access in your browser settings to use voice input, or continue using text.";
      case "no-speech":
        return "No speech was detected. Please try speaking again closer to your microphone.";
      case "audio-capture":
        return "No microphone was found or audio capture is unavailable on this device.";
      case "network":
        return "A network error occurred during speech recognition. Please check your connection.";
      case "aborted":
        return "Speech recognition was canceled.";
      default:
        return "An unexpected error occurred during speech recognition. Text input remains available.";
    }
  }
}
