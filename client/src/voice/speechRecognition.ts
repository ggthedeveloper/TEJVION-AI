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

export interface SpeechRecognitionOptions {
  continuous?: boolean;
  silenceTimeoutMs?: number;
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
  private silenceTimer: ReturnType<typeof setTimeout> | null = null;
  private accumulatedFinalText = "";
  private currentInterimText = "";
  private hasDispatchedFinal = false;
  private activeCallbacks: SpeechRecognitionCallbacks | null = null;

  private clearSilenceTimer(): void {
    if (this.silenceTimer !== null) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  /**
   * Starts a speech recognition session with explicit user initiation.
   */
  public start(
    language: SpeechLanguage,
    callbacks: SpeechRecognitionCallbacks,
    options?: SpeechRecognitionOptions
  ): void {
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
    this.clearSilenceTimer();
    this.accumulatedFinalText = "";
    this.currentInterimText = "";
    this.hasDispatchedFinal = false;
    this.activeCallbacks = callbacks;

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
      const isContinuous = options?.continuous ?? false;
      const silenceTimeoutMs = options?.silenceTimeoutMs ?? 1400;

      recognition.continuous = isContinuous;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        callbacks.onStateChange("listening");
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        if (!isContinuous) {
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
            this.hasDispatchedFinal = true;
            callbacks.onFinalResult(finalTranscript);
            callbacks.onStateChange("ready");
          }
          return;
        }

        // Continuous conversational speech mode:
        // Accumulate full transcription across events and use silence detection
        this.clearSilenceTimer();

        let fullFinal = "";
        let currentInterim = "";

        for (let i = 0; i < event.results.length; ++i) {
          const result = event.results[i];
          const text = (result[0]?.transcript ?? "").trim();
          if (!text) continue;

          if (result.isFinal) {
            fullFinal += (fullFinal ? " " : "") + text;
          } else {
            currentInterim += (currentInterim ? " " : "") + text;
          }
        }

        this.accumulatedFinalText = fullFinal;
        this.currentInterimText = currentInterim;

        const liveDisplay = (fullFinal + (currentInterim ? " " + currentInterim : "")).trim();
        if (liveDisplay) {
          callbacks.onInterimResult(liveDisplay);

          // Reset silence timer: Wait for a natural conversational pause (silenceTimeoutMs)
          this.silenceTimer = setTimeout(() => {
            if (this.hasDispatchedFinal) return;
            const completeUtterance = (
              this.accumulatedFinalText +
              (this.currentInterimText ? " " + this.currentInterimText : "")
            ).trim();
            if (completeUtterance) {
              this.hasDispatchedFinal = true;
              callbacks.onFinalResult(completeUtterance);
              callbacks.onStateChange("ready");
              try {
                this.recognitionInstance?.stop();
              } catch {
                // ignore
              }
            }
          }, silenceTimeoutMs);
        }
      };

      let hasError = false;

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        this.clearSilenceTimer();
        if (this.isUserCanceling && (event.error === "aborted" || event.error === "canceled")) {
          // Graceful user cancellation, not a failure
          callbacks.onStateChange("idle");
          return;
        }

        if (event.error === "no-speech") {
          // If the user had already spoken text before silence, dispatch it
          const completeUtterance = (
            this.accumulatedFinalText +
            (this.currentInterimText ? " " + this.currentInterimText : "")
          ).trim();
          if (completeUtterance && !this.hasDispatchedFinal) {
            this.hasDispatchedFinal = true;
            callbacks.onFinalResult(completeUtterance);
            callbacks.onStateChange("ready");
            return;
          }
          callbacks.onStateChange("idle");
          return;
        }

        hasError = true;
        callbacks.onStateChange("error");
        const mappedMessage = this.mapErrorMessage(event.error);
        callbacks.onError(mappedMessage);
      };

      recognition.onend = () => {
        this.clearSilenceTimer();
        this.recognitionInstance = null;

        // If turn ended but uncommitted speech exists, commit it now
        if (!this.isUserCanceling && !hasError && !this.hasDispatchedFinal) {
          const completeUtterance = (
            this.accumulatedFinalText +
            (this.currentInterimText ? " " + this.currentInterimText : "")
          ).trim();
          if (completeUtterance) {
            this.hasDispatchedFinal = true;
            callbacks.onFinalResult(completeUtterance);
            callbacks.onStateChange("ready");
            return;
          }
        }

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
    this.clearSilenceTimer();
    if (!this.hasDispatchedFinal && this.activeCallbacks) {
      const completeUtterance = (
        this.accumulatedFinalText +
        (this.currentInterimText ? " " + this.currentInterimText : "")
      ).trim();
      if (completeUtterance) {
        this.hasDispatchedFinal = true;
        this.activeCallbacks.onFinalResult(completeUtterance);
        this.activeCallbacks.onStateChange("ready");
      }
    }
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
    this.clearSilenceTimer();
    this.hasDispatchedFinal = true;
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
