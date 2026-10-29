import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AssistantChatStudio } from "../../client/src/components/AssistantChatStudio.js";
import * as api from "../../client/src/api.js";

describe("Assistant Conversations & Multi-Turn Chat Studio (<AssistantChatStudio />)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof localStorage !== "undefined" && typeof localStorage.clear === "function") {
      localStorage.clear();
    }
    vi.spyOn(api, "fetchAIStatus").mockResolvedValue({
      provider: "ollama",
      status: "connected",
      reachable: true,
      baseUrl: "http://127.0.0.1:11434",
      activeModel: "qwen3:4b",
      availableModels: ["qwen3:4b", "llama3.2:3b"],
      version: "0.40.8",
      isConfigured: true,
      cloudProviders: { openai: false, gemini: false },
      setupInstructions: null,
    });
    vi.spyOn(api, "fetchAvailableModels").mockResolvedValue(["qwen3:4b", "llama3.2:3b"]);
  });

  it("renders the chat studio workspace and empty state prompt cards", async () => {
    render(<AssistantChatStudio userTitle="Gaurav" voicePersona="jarvis" />);

    await waitFor(() => {
      expect(screen.getByText("TRANSMISSIONS")).toBeInTheDocument();
      expect(screen.getAllByText("Tactical Briefing").length).toBeGreaterThan(0);
      expect(screen.getByText(/All Systems Nominal, Gaurav/i)).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: /Type message for TEJVION assistant/i })).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: /Select local AI model/i })).toBeInTheDocument();
    });
  });

  it("creates a new chat session when NEW CHAT button is clicked", async () => {
    render(<AssistantChatStudio userTitle="Sir" />);

    await waitFor(() => {
      expect(screen.getAllByText("Tactical Briefing").length).toBeGreaterThan(0);
    });

    const newChatBtn = screen.getByRole("button", { name: /New chat session/i });
    fireEvent.click(newChatBtn);

    await waitFor(() => {
      expect(screen.getAllByText("New Transmission").length).toBeGreaterThan(0);
    });
  });

  it("streams assistant response when user submits a prompt", async () => {
    vi.spyOn(api, "streamAIChat").mockImplementation(async (_input, callbacks) => {
      await Promise.resolve();
      callbacks.onStatus?.({ status: "thinking", message: "Analyzing query..." });
      callbacks.onChunk?.("Good evening, Sir.");
      callbacks.onChunk?.(" All telemetry is nominal.");
      callbacks.onDone?.({
        fullText: "Good evening, Sir. All telemetry is nominal.",
        provider: "ollama",
        model: "qwen3:4b",
      });
    });

    render(<AssistantChatStudio userTitle="Sir" />);

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: /Type message for TEJVION assistant/i })).toBeInTheDocument();
    });

    const input = screen.getByRole("textbox", { name: /Type message for TEJVION assistant/i });
    fireEvent.change(input, { target: { value: "Status report" } });

    const sendBtn = screen.getByRole("button", { name: /Send prompt/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getAllByText("Status report").length).toBeGreaterThan(0);
      expect(screen.getByText(/Good evening, Sir\. All telemetry is nominal\./i)).toBeInTheDocument();
      expect(screen.getByText("TEJVION AI")).toBeInTheDocument();
      expect(screen.getByText("QWEN3:4B")).toBeInTheDocument();
    });
  });

  it("copies assistant message content when COPY is clicked", async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText: writeTextSpy },
    });

    vi.spyOn(api, "streamAIChat").mockImplementation(async (_input, callbacks) => {
      await Promise.resolve();
      callbacks.onChunk?.("Tactical matrix secure.");
      callbacks.onDone?.({
        fullText: "Tactical matrix secure.",
        provider: "ollama",
        model: "qwen3:4b",
      });
    });

    render(<AssistantChatStudio userTitle="Gaurav" />);

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: /Type message for TEJVION assistant/i })).toBeInTheDocument();
    });

    const input = screen.getByRole("textbox", { name: /Type message for TEJVION assistant/i });
    fireEvent.change(input, { target: { value: "Security check" } });

    const sendBtn = screen.getByRole("button", { name: /Send prompt/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByText(/Tactical matrix secure\./i)).toBeInTheDocument();
    });

    const copyBtn = screen.getByRole("button", { name: /COPY/i });
    fireEvent.click(copyBtn);

    expect(writeTextSpy).toHaveBeenCalledWith("Tactical matrix secure.");
  });

  it("allows selecting a different model from the model dropdown", async () => {
    render(<AssistantChatStudio userTitle="Gaurav" />);

    await waitFor(() => {
      expect(screen.getByRole("combobox", { name: /Select local AI model/i })).toBeInTheDocument();
    });

    const select = screen.getByRole("combobox", { name: /Select local AI model/i });
    fireEvent.change(select, { target: { value: "llama3.2:3b" } });

    expect((select as HTMLSelectElement).value).toBe("llama3.2:3b");
  });
});
