import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getAIConfig,
  saveAIConfig,
  processAgentConversation,
} from "../../client/src/voice/agentChatEngine.js";

describe("Agent Chat Engine (<agentChatEngine />)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("safely retrieves and saves AI configuration without throwing", () => {
    const initial = getAIConfig();
    expect(initial).toBeDefined();
    expect(typeof initial.provider).toBe("string");
    expect(typeof initial.autoSpeak).toBe("boolean");

    saveAIConfig({ provider: "local", autoSpeak: true, openaiVoice: "onyx" });
    const updated = getAIConfig();
    expect(updated.provider).toBe("local");
    expect(updated.openaiVoice).toBe("onyx");
  });

  it("generates intelligent local response addressing user by honorific", async () => {
    const resultSir = await processAgentConversation("who are you", {
      userTitle: "Sir",
      voicePersona: "jarvis",
    });
    expect(resultSir.provider).toBe("local");
    expect(resultSir.text).toContain("Sir");
    expect(resultSir.text).toContain("TEJVION");

    const resultBhai = await processAgentConversation("who are you", {
      userTitle: "Bhai",
      voicePersona: "bhai",
    });
    expect(resultBhai.text).toContain("Bhai");
  });

  it("handles MCU lore questions in local mode", async () => {
    const resultStark = await processAgentConversation("Tell me about Tony Stark and Iron Man", {
      userTitle: "Sir",
      voicePersona: "jarvis",
    });
    expect(resultStark.text.toLowerCase()).toContain("stark");

    const resultUltron = await processAgentConversation("What do you think of Ultron?", {
      userTitle: "Sir",
      voicePersona: "jarvis",
    });
    expect(resultUltron.text.toLowerCase()).toContain("ultron");
  });

  it("handles system diagnostics query in local mode", async () => {
    const resultSir = await processAgentConversation("system status and arc reactor", {
      userTitle: "Sir",
      voicePersona: "jarvis",
    });
    expect(resultSir.text.toLowerCase()).toContain("operational");

    const resultGaurav = await processAgentConversation("system status", {
      userTitle: "Gaurav",
      voicePersona: "jarvis",
    });
    expect(resultGaurav.text.toLowerCase()).toContain("nominal");
  });

  it("gracefully falls back to local engine if OpenAI call fails", async () => {
    saveAIConfig({ provider: "openai", openaiKey: "invalid-key" });

    // Mock fetch to reject
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network connection failed"));

    const result = await processAgentConversation("Hello Tej", {
      userTitle: "Bro",
      voicePersona: "jarvis",
    });

    expect(result.provider).toBe("local");
    expect(result.text).toBeTruthy();
    expect(result.error).toBeTruthy();

    // Clean up
    saveAIConfig({ provider: "local", openaiKey: "" });
  });
});
