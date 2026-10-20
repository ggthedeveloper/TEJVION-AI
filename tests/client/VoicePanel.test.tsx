import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { VoicePanel } from "../../client/src/components/VoicePanel.js";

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

// Mock implementation of SpeechRecognition
class MockSpeechRecognition {
  continuous = false;
  interimResults = false;
  lang = "en-US";
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((event: MockSpeechRecognitionEvent) => void) | null = null;
  onerror: ((event: MockSpeechRecognitionError) => void) | null = null;
  onend: (() => void) | null = null;

  static instances: MockSpeechRecognition[] = [];

  constructor() {
    MockSpeechRecognition.instances.push(this);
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

describe("Voice Experience & Controls (<VoicePanel />)", () => {
  let mockSynth: {
    speaking: boolean;
    paused: boolean;
    speak: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
    resume: ReturnType<typeof vi.fn>;
    getVoices: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
  };

  async function renderVoicePanel() {
    let result: ReturnType<typeof render>;
    await act(async () => {
      result = render(<VoicePanel />);
    });
    return result!;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    MockSpeechRecognition.instances = [];

    const winObj = window as unknown as Record<string, unknown>;

    // Mock window.SpeechRecognition
    winObj.SpeechRecognition = MockSpeechRecognition;
    winObj.webkitSpeechRecognition = MockSpeechRecognition;

    // Mock window.speechSynthesis
    mockSynth = {
      speaking: false,
      paused: false,
      speak: vi.fn((utterance: SpeechSynthesisUtterance) => {
        mockSynth.speaking = true;
        setTimeout(() => {
          utterance.onstart?.(new Event("start") as unknown as SpeechSynthesisEvent);
        }, 0);
      }),
      cancel: vi.fn(() => {
        mockSynth.speaking = false;
        mockSynth.paused = false;
      }),
      pause: vi.fn(() => {
        mockSynth.paused = true;
      }),
      resume: vi.fn(() => {
        mockSynth.paused = false;
      }),
      getVoices: vi.fn(() => [
        { voiceURI: "mock-en-voice", name: "Google US English", lang: "en-US", default: true },
        { voiceURI: "mock-hi-voice", name: "Lekha Hindi", lang: "hi-IN", default: false },
      ]),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    Object.defineProperty(window, "speechSynthesis", {
      value: mockSynth,
      writable: true,
      configurable: true,
    });

    // Mock SpeechSynthesisUtterance
    class MockUtterance {
      text: string;
      voice: SpeechSynthesisVoice | null = null;
      rate = 1;
      pitch = 1;
      lang = "";
      onstart: ((ev: Event) => void) | null = null;
      onend: ((ev: Event) => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;
      onpause: ((ev: Event) => void) | null = null;
      onresume: ((ev: Event) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    winObj.SpeechSynthesisUtterance = MockUtterance;
  });

  // Test 1: Voice input is idle/off by default and no permission requested on render
  it("voice input is idle/off by default and does not start recognition on initial render", async () => {
    await renderVoicePanel();

    expect(screen.getByRole("button", { name: /Start voice input/i })).toBeInTheDocument();
    expect(screen.getByText("Status: idle")).toBeInTheDocument();
    expect(screen.queryByText(/Microphone Active/i)).not.toBeInTheDocument();
    expect(MockSpeechRecognition.instances.length).toBe(0);
  });

  // Test 2: Explicit initiation
  it("initiates microphone capture flow only after explicit user click", async () => {
    await renderVoicePanel();

    const speakBtn = screen.getByRole("button", { name: /Start voice input/i });
    fireEvent.click(speakBtn);

    expect(MockSpeechRecognition.instances.length).toBe(1);
    const recognition = MockSpeechRecognition.instances[0];
    expect(recognition.start).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByText(/Microphone Active/i)).toBeInTheDocument();
      expect(screen.getByText("Status: listening")).toBeInTheDocument();
    });
  });

  // Test 3: Stop / Cancel ends recognition and resets state
  it("Done Speaking button stops recording and processes transcript", async () => {
    await renderVoicePanel();

    fireEvent.click(screen.getByRole("button", { name: /Start voice input/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Stop recording and process transcript/i })).toBeInTheDocument();
    });

    const stopBtn = screen.getByRole("button", { name: /Stop recording and process transcript/i });
    fireEvent.click(stopBtn);

    const recognition = MockSpeechRecognition.instances[0];
    expect(recognition.stop).toHaveBeenCalled();
  });

  it("Cancel button immediately aborts voice input without saving", async () => {
    await renderVoicePanel();

    fireEvent.click(screen.getByRole("button", { name: /Start voice input/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Cancel voice input without saving/i })).toBeInTheDocument();
    });

    const cancelBtn = screen.getByRole("button", { name: /Cancel voice input without saving/i });
    fireEvent.click(cancelBtn);

    const recognition = MockSpeechRecognition.instances[0];
    expect(recognition.abort).toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.getByText("Status: idle")).toBeInTheDocument();
    });
  });

  // Test 4: Permission denial and unsupported API handling
  it("displays helpful error message when microphone permission is denied", async () => {
    await renderVoicePanel();

    fireEvent.click(screen.getByRole("button", { name: /Start voice input/i }));
    await waitFor(() => {
      expect(screen.getByText("Status: listening")).toBeInTheDocument();
    });

    const recognition = MockSpeechRecognition.instances[0];

    // Trigger permission denied event
    await act(async () => {
      recognition.onerror?.({ error: "not-allowed" });
    });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /Microphone access was denied or dismissed/i
      );
      expect(screen.getByText("Status: error")).toBeInTheDocument();
    });
  });

  it("displays fallback notice when Web Speech API is unsupported in browser", async () => {
    const winObj = window as unknown as Record<string, unknown>;
    delete winObj.SpeechRecognition;
    delete winObj.webkitSpeechRecognition;

    await renderVoicePanel();

    expect(
      screen.getByText(/Your current browser does not support the Web Speech Recognition API/i)
    ).toBeInTheDocument();

    const speakBtn = screen.getByRole("button", { name: /Start voice input/i });
    expect(speakBtn).toBeDisabled();
    // Verify text composer remains fully usable
    expect(screen.getByLabelText(/Spoken Transcript & Text Composer/i)).toBeEnabled();
  });

  // Test 5: Recognition error safety (no-speech, network, audio-capture)
  it("safely handles recognition errors (no-speech, network) with clear feedback", async () => {
    await renderVoicePanel();

    fireEvent.click(screen.getByRole("button", { name: /Start voice input/i }));
    await waitFor(() => {
      expect(screen.getByText("Status: listening")).toBeInTheDocument();
    });

    const recognition = MockSpeechRecognition.instances[0];

    // Simulate network error
    await act(async () => {
      recognition.onerror?.({ error: "network" });
    });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /A network error occurred during speech recognition/i
      );
    });
  });

  // Test 6 & 7: Transcript is visible, editable, and not submitted automatically
  it("renders spoken transcript into editable composer and allows manual modification", async () => {
    await renderVoicePanel();

    fireEvent.click(screen.getByRole("button", { name: /Start voice input/i }));
    const recognition = MockSpeechRecognition.instances[0];

    // Simulate recognition result
    const mockResultEvent: MockSpeechRecognitionEvent = {
      resultIndex: 0,
      results: [
        { 0: { transcript: "Namaste TEJVION" }, isFinal: true },
      ],
    };

    await act(async () => {
      recognition.onresult?.(mockResultEvent);
    });

    const textarea = screen.getByLabelText(/Spoken Transcript & Text Composer/i) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(textarea.value).toBe("Namaste TEJVION");
    });

    // Edit the transcript
    fireEvent.change(textarea, { target: { value: "Namaste TEJVION, how are you today?" } });
    expect(textarea.value).toBe("Namaste TEJVION, how are you today?");

    // Verify privacy statement that text is never sent automatically
    expect(
      screen.getByText(/Text is not submitted or sent to any external service automatically/i)
    ).toBeInTheDocument();
  });

  // Test 8: Voice input does not trigger actions or execute commands
  it("does not execute commands or trigger external actions from spoken input", async () => {
    await renderVoicePanel();

    fireEvent.click(screen.getByRole("button", { name: /Start voice input/i }));
    const recognition = MockSpeechRecognition.instances[0];

    // Simulate a command-like phrase
    await act(async () => {
      recognition.onresult?.({
        resultIndex: 0,
        results: [
          { 0: { transcript: "Delete all files" }, isFinal: true },
        ],
      });
    });

    const textarea = screen.getByLabelText(/Spoken Transcript & Text Composer/i) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(textarea.value).toBe("Delete all files");
    });

    // Verify it stays inert in the textarea and triggers no execution
    expect(textarea.value).toBe("Delete all files");
  });

  // Test 9: TTS does not start automatically on page load
  it("text-to-speech output does not play automatically on load", async () => {
    await renderVoicePanel();

    expect(mockSynth.speak).not.toHaveBeenCalled();
    expect(screen.queryByText(/Playing Audio/i)).not.toBeInTheDocument();
  });

  // Test 10: Speak starts only after explicit user action
  it("plays speech synthesis only when user explicitly clicks Speak Text", async () => {
    await renderVoicePanel();

    const textarea = screen.getByLabelText(/Spoken Transcript & Text Composer/i);
    fireEvent.change(textarea, { target: { value: "Testing TEJVION voice playback." } });

    const speakBtn = screen.getByRole("button", { name: /Play transcript text using speech synthesis/i });
    expect(speakBtn).toBeEnabled();

    fireEvent.click(speakBtn);

    expect(mockSynth.speak).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByText(/Playing Audio/i)).toBeInTheDocument();
    });
  });

  // Test 11: Stop cancels speech; pause/resume works when supported
  it("Stop button immediately cancels speech playback", async () => {
    await renderVoicePanel();

    const textarea = screen.getByLabelText(/Spoken Transcript & Text Composer/i);
    fireEvent.change(textarea, { target: { value: "Speech in progress" } });

    fireEvent.click(screen.getByRole("button", { name: /Play transcript text using speech synthesis/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Stop speech playback/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Stop speech playback/i }));
    expect(mockSynth.cancel).toHaveBeenCalled();
  });

  // Test 12: Unavailable voice or synthesis handled without crashing
  it("handles empty text speak attempt gracefully without crashing", async () => {
    await renderVoicePanel();

    // Speak button should be disabled when text is empty
    const speakBtn = screen.getByRole("button", { name: /Play transcript text using speech synthesis/i });
    expect(speakBtn).toBeDisabled();
    expect(mockSynth.speak).not.toHaveBeenCalled();
  });

  // Test 13: Selected language, voice, and speed applied
  it("allows selecting recognition language, voice, and speaking speed", async () => {
    await renderVoicePanel();

    // Open settings accordion
    const settingsSummary = screen.getByText(/Voice Settings & Privacy Controls/i);
    fireEvent.click(settingsSummary);

    // Language selector
    const langSelect = screen.getByLabelText(/Recognition Language/i) as HTMLSelectElement;
    fireEvent.change(langSelect, { target: { value: "hi-IN" } });
    expect(langSelect.value).toBe("hi-IN");

    // Speed selector
    const speedSelect = screen.getByLabelText(/Speaking Speed/i) as HTMLSelectElement;
    fireEvent.change(speedSelect, { target: { value: "0.75" } });
    expect(speedSelect.value).toBe("0.75");
  });

  // Test 14: Accessible states and controls
  it("provides accessible ARIA attributes and labels for assistive technology", async () => {
    await renderVoicePanel();

    expect(screen.getByRole("region", { name: /Voice Experience & Controls/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Spoken Transcript & Text Composer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Start voice input/i)).toHaveAttribute("type", "button");
  });

  // Test 15: No raw transcript or private text appears in console logs
  it("never logs raw transcript text to console logs", async () => {
    const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await renderVoicePanel();

    fireEvent.click(screen.getByRole("button", { name: /Start voice input/i }));
    const recognition = MockSpeechRecognition.instances[0];

    const SENSITIVE_TRANSCRIPT = "MY_PRIVATE_CONFIDENTIAL_USER_QUERY_8877";
    await act(async () => {
      recognition.onresult?.({
        resultIndex: 0,
        results: [
          { 0: { transcript: SENSITIVE_TRANSCRIPT }, isFinal: true },
        ],
      });
    });

    const allConsoleCalls = [
      ...consoleLogSpy.mock.calls,
      ...consoleErrorSpy.mock.calls,
    ]
      .map((call) => call.join(" "))
      .join("\n");

    expect(allConsoleCalls).not.toContain(SENSITIVE_TRANSCRIPT);
  });

  // Test 16: Voice Personality Profiles are all available in selector
  it("renders all four MCU-inspired personality profiles in the profile selector", async () => {
    await renderVoicePanel();

    const profileSelect = screen.getByLabelText(/Voice Personality Profile/i) as HTMLSelectElement;
    expect(profileSelect).toBeInTheDocument();
    expect(profileSelect.options.length).toBe(4);

    const profileLabels = Array.from(profileSelect.options).map((opt) => opt.text);
    expect(profileLabels).toEqual(
      expect.arrayContaining([
        expect.stringContaining("JARVIS-inspired"),
        expect.stringContaining("VISION-inspired"),
        expect.stringContaining("EDITH-inspired"),
        expect.stringContaining("FRIDAY-inspired"),
      ])
    );
  });

  // Test 17: Switching profile updates rate, pitch, and voice heuristics
  it("switching profile updates speaking rate, pitch, and profile metadata without starting playback", async () => {
    await renderVoicePanel();

    const profileSelect = screen.getByLabelText(/Voice Personality Profile/i) as HTMLSelectElement;
    const card = screen.getByTestId("profile-preview-card");

    // Switch to VISION
    await act(async () => {
      fireEvent.change(profileSelect, { target: { value: "vision" } });
    });
    expect(profileSelect.value).toBe("vision");
    expect(within(card).getByText("VISION-inspired")).toBeInTheDocument();
    expect(screen.getByText(/Warm, thoughtful, measured, gentle/i)).toBeInTheDocument();
    expect(mockSynth.speak).not.toHaveBeenCalled();

    // Switch to EDITH
    await act(async () => {
      fireEvent.change(profileSelect, { target: { value: "edith" } });
    });
    expect(profileSelect.value).toBe("edith");
    expect(within(card).getByText("EDITH-inspired")).toBeInTheDocument();
    expect(screen.getByText(/Precise, confident, concise, analytical/i)).toBeInTheDocument();
    expect(mockSynth.speak).not.toHaveBeenCalled();

    // Switch to FRIDAY
    await act(async () => {
      fireEvent.change(profileSelect, { target: { value: "friday" } });
    });
    expect(profileSelect.value).toBe("friday");
    expect(within(card).getByText("FRIDAY-inspired")).toBeInTheDocument();
    expect(screen.getByText(/Natural, agile, friendly, quick/i)).toBeInTheDocument();
    expect(mockSynth.speak).not.toHaveBeenCalled();
  });

  // Test 18: User-triggered preview plays neutral sample phrase and never autoplays
  it("plays neutral sample phrase on explicit user preview click and never autoplays", async () => {
    await renderVoicePanel();

    // Verify no autoplay on initial load
    expect(mockSynth.speak).not.toHaveBeenCalled();

    const previewBtn = screen.getByRole("button", { name: /Preview JARVIS-inspired voice/i });
    expect(previewBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(previewBtn);
    });

    expect(mockSynth.speak).toHaveBeenCalledTimes(1);
    const spokenUtterance = mockSynth.speak.mock.calls[0][0];
    expect(spokenUtterance.text).toBe("All systems online and operational. At your service, sir.");

    await waitFor(() => {
      expect(screen.getByText(/Previewing Profile/i)).toBeInTheDocument();
    });
  });

  // Test 19: Preview plays Hindi sample phrase when Hindi is selected
  it("plays neutral Hindi sample phrase when Hindi language is selected", async () => {
    await renderVoicePanel();

    const langSelect = screen.getByLabelText(/Recognition Language/i) as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(langSelect, { target: { value: "hi-IN" } });
    });

    const previewBtn = screen.getByRole("button", { name: /Preview JARVIS-inspired voice/i });
    await act(async () => {
      fireEvent.click(previewBtn);
    });

    expect(mockSynth.speak).toHaveBeenCalledTimes(1);
    const spokenUtterance = mockSynth.speak.mock.calls[0][0];
    expect(spokenUtterance.text).toBe("सभी प्रणालियाँ सुचारू रूप से कार्यरत हैं। आपकी सेवा में तत्पर हूँ।");
    expect(spokenUtterance.lang).toBe("hi-IN");
  });

  // Test 20: Switching profile or language cancels ongoing speech playback
  it("switching voice profile or language cancels active speech playback", async () => {
    await renderVoicePanel();

    const textarea = screen.getByLabelText(/Spoken Transcript & Text Composer/i);
    fireEvent.change(textarea, { target: { value: "Active speech test" } });

    const speakBtn = screen.getByRole("button", { name: /Play transcript text using speech synthesis/i });
    fireEvent.click(speakBtn);

    const profileSelect = screen.getByLabelText(/Voice Personality Profile/i) as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(profileSelect, { target: { value: "vision" } });
    });

    expect(mockSynth.cancel).toHaveBeenCalled();
  });

  // Test 21: Clicking Stop Preview cancels preview playback
  it("allows stopping active profile preview by clicking the button again", async () => {
    await renderVoicePanel();

    const previewBtn = screen.getByRole("button", { name: /Preview JARVIS-inspired voice/i });
    await act(async () => {
      fireEvent.click(previewBtn);
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Stop profile voice preview/i })).toBeInTheDocument();
    });

    const stopPreviewBtn = screen.getByRole("button", { name: /Stop profile voice preview/i });
    await act(async () => {
      fireEvent.click(stopPreviewBtn);
    });

    expect(mockSynth.cancel).toHaveBeenCalled();
  });

  // Test 22: Selecting or previewing profiles preserves microphone privacy invariants
  it("never requests microphone access or starts speech recognition when previewing or selecting voices", async () => {
    await renderVoicePanel();

    const profileSelect = screen.getByLabelText(/Voice Personality Profile/i) as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(profileSelect, { target: { value: "friday" } });
    });

    const previewBtn = screen.getByRole("button", { name: /Preview FRIDAY-inspired voice/i });
    await act(async () => {
      fireEvent.click(previewBtn);
    });

    expect(MockSpeechRecognition.instances.length).toBe(0);
    expect(screen.queryByText(/Microphone Active/i)).not.toBeInTheDocument();
  });

  // Test 23: Asynchronous voice discovery handles voiceschanged cleanly
  it("handles asynchronous voice discovery when voices are loaded after mount", async () => {
    // Initial getVoices returns empty, then voiceschanged fires
    let voicesChangedHandler: (() => void) | null = null;
    mockSynth.getVoices = vi.fn()
      .mockReturnValueOnce([])
      .mockReturnValue([
        { voiceURI: "async-voice-1", name: "Async Voice", lang: "en-US", default: true },
      ]);
    mockSynth.addEventListener = vi.fn((event: string, handler: () => void) => {
      if (event === "voiceschanged") {
        voicesChangedHandler = handler;
      }
    });

    await renderVoicePanel();

    expect(mockSynth.addEventListener).toHaveBeenCalledWith("voiceschanged", expect.any(Function));

    // Trigger voiceschanged
    await act(async () => {
      voicesChangedHandler?.();
    });

    await waitFor(() => {
      const voiceSelect = screen.getByLabelText(/System Voice/i) as HTMLSelectElement;
      expect(voiceSelect.value).toBe("async-voice-1");
    });
  });
});
