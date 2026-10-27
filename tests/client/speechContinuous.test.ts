import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SpeechRecognizer } from "../../client/src/voice/speechRecognition.js";

interface MockRecognitionResult {
  0: { transcript: string };
  isFinal?: boolean;
}

interface MockSpeechRecognitionEvent {
  resultIndex: number;
  results: MockRecognitionResult[];
}

interface MockSpeechRecognitionError {
  error: string;
}

class MockSpeechRecognitionContinuous {
  continuous = false;
  interimResults = false;
  lang = "en-US";
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((event: MockSpeechRecognitionEvent) => void) | null = null;
  onerror: ((event: MockSpeechRecognitionError) => void) | null = null;
  onend: (() => void) | null = null;

  static instances: MockSpeechRecognitionContinuous[] = [];

  constructor() {
    MockSpeechRecognitionContinuous.instances.push(this);
  }

  start = vi.fn(() => {
    setTimeout(() => {
      this.onstart?.();
    }, 0);
  });

  stop = vi.fn(() => {
    setTimeout(() => {
      this.onend?.();
    }, 0);
  });

  abort = vi.fn(() => {
    setTimeout(() => {
      this.onerror?.({ error: "aborted" });
      this.onend?.();
    }, 0);
  });
}

describe("Speech Recognizer Continuous Conversational Engine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockSpeechRecognitionContinuous.instances = [];
    const winObj = window as unknown as Record<string, unknown>;
    winObj.SpeechRecognition = MockSpeechRecognitionContinuous;
    winObj.webkitSpeechRecognition = MockSpeechRecognitionContinuous;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("configures continuous listening mode when continuous option is enabled", () => {
    const recognizer = new SpeechRecognizer();
    const callbacks = {
      onStateChange: vi.fn(),
      onInterimResult: vi.fn(),
      onFinalResult: vi.fn(),
      onError: vi.fn(),
    };

    recognizer.start("en-US", callbacks, { continuous: true, silenceTimeoutMs: 1400 });
    expect(MockSpeechRecognitionContinuous.instances.length).toBe(1);
    const instance = MockSpeechRecognitionContinuous.instances[0];
    expect(instance.continuous).toBe(true);
    expect(instance.interimResults).toBe(true);
  });

  it("does not prematurely cut off user when pauses occur; waits for silence debounce before finalizing", () => {
    const recognizer = new SpeechRecognizer();
    const callbacks = {
      onStateChange: vi.fn(),
      onInterimResult: vi.fn(),
      onFinalResult: vi.fn(),
      onError: vi.fn(),
    };

    recognizer.start("en-US", callbacks, { continuous: true, silenceTimeoutMs: 1400 });
    const instance = MockSpeechRecognitionContinuous.instances[0];

    // First chunk spoken
    instance.onresult?.({
      resultIndex: 0,
      results: [{ 0: { transcript: "Hey Tejvion" }, isFinal: true }],
    });

    // Interim result emitted, but final result NOT yet dispatched because user might be pausing
    expect(callbacks.onInterimResult).toHaveBeenCalledWith("Hey Tejvion");
    expect(callbacks.onFinalResult).not.toHaveBeenCalled();

    // User pauses for 600ms (natural breath/pause)
    vi.advanceTimersByTime(600);
    expect(callbacks.onFinalResult).not.toHaveBeenCalled();

    // User speaks next clause before silence timeout finishes
    instance.onresult?.({
      resultIndex: 0,
      results: [
        { 0: { transcript: "Hey Tejvion" }, isFinal: true },
        { 0: { transcript: "open my downloads folder" }, isFinal: true },
      ],
    });

    expect(callbacks.onInterimResult).toHaveBeenCalledWith("Hey Tejvion open my downloads folder");
    expect(callbacks.onFinalResult).not.toHaveBeenCalled();

    // User finishes speaking: 1400ms silence elapses
    vi.advanceTimersByTime(1400);

    // Now complete utterance is finalized!
    expect(callbacks.onFinalResult).toHaveBeenCalledTimes(1);
    expect(callbacks.onFinalResult).toHaveBeenCalledWith("Hey Tejvion open my downloads folder");
  });

  it("commits accumulated speech immediately if stop() is called manually", () => {
    const recognizer = new SpeechRecognizer();
    const callbacks = {
      onStateChange: vi.fn(),
      onInterimResult: vi.fn(),
      onFinalResult: vi.fn(),
      onError: vi.fn(),
    };

    recognizer.start("en-US", callbacks, { continuous: true, silenceTimeoutMs: 1400 });
    const instance = MockSpeechRecognitionContinuous.instances[0];

    instance.onresult?.({
      resultIndex: 0,
      results: [{ 0: { transcript: "Open Visual Studio Code" }, isFinal: true }],
    });

    // User clicks stop button before timer elapses
    recognizer.stop();

    expect(callbacks.onFinalResult).toHaveBeenCalledWith("Open Visual Studio Code");
  });

  it("handles transient no-speech gracefully without throwing noisy error toasts", () => {
    const recognizer = new SpeechRecognizer();
    const callbacks = {
      onStateChange: vi.fn(),
      onInterimResult: vi.fn(),
      onFinalResult: vi.fn(),
      onError: vi.fn(),
    };

    recognizer.start("en-US", callbacks, { continuous: true, silenceTimeoutMs: 1400 });
    const instance = MockSpeechRecognitionContinuous.instances[0];

    instance.onerror?.({ error: "no-speech" });

    // Should transition cleanly to idle without calling onError
    expect(callbacks.onError).not.toHaveBeenCalled();
    expect(callbacks.onStateChange).toHaveBeenCalledWith("idle");
  });
});
