import { describe, it, expect } from "vitest";
import { parseWakeWord } from "../../client/src/utils/wakeWord.js";

describe("Wake Word Engine (parseWakeWord)", () => {
  it("detects standalone 'Hey TEJ' and wake triggers without trailing commands", () => {
    expect(parseWakeWord("Hey TEJ")).toEqual({
      hasWake: true,
      wakeWordMatched: "Hey TEJ",
      command: "",
    });

    expect(parseWakeWord("hey tej!")).toEqual({
      hasWake: true,
      wakeWordMatched: "hey tej",
      command: "",
    });

    expect(parseWakeWord("Tej")).toEqual({
      hasWake: true,
      wakeWordMatched: "Tej",
      command: "",
    });

    expect(parseWakeWord("Hey Jarvis")).toEqual({
      hasWake: true,
      wakeWordMatched: "Hey Jarvis",
      command: "",
    });

    expect(parseWakeWord("Jarvis")).toEqual({
      hasWake: true,
      wakeWordMatched: "Jarvis",
      command: "",
    });
  });

  it("extracts trailing instruction when user speaks wake word followed by a command", () => {
    const result1 = parseWakeWord("Hey TEJ, open Chrome");
    expect(result1.hasWake).toBe(true);
    expect(result1.command).toBe("open Chrome");

    const result2 = parseWakeWord("Hey TEJ open my downloads folder");
    expect(result2.hasWake).toBe(true);
    expect(result2.command).toBe("open my downloads folder");

    const result3 = parseWakeWord("Hey Jarvis, what is the weather today?");
    expect(result3.hasWake).toBe(true);
    expect(result3.command).toBe("what is the weather today?");

    const result4 = parseWakeWord("Tej: launch Visual Studio Code");
    expect(result4.hasWake).toBe(true);
    expect(result4.command).toBe("launch Visual Studio Code");
  });

  it("supports colloquial / bilingual Hindi-English wake phrases", () => {
    const r1 = parseWakeWord("Sun Tej, YouTube open karo");
    expect(r1.hasWake).toBe(true);
    expect(r1.command).toBe("YouTube open karo");

    const r2 = parseWakeWord("Bhai Tej, system status check karo");
    expect(r2.hasWake).toBe(true);
    expect(r2.command).toBe("system status check karo");
  });

  it("returns hasWake: false when utterance does not contain wake trigger", () => {
    const r1 = parseWakeWord("What is quantum computing?");
    expect(r1.hasWake).toBe(false);
    expect(r1.command).toBe("What is quantum computing?");

    const r2 = parseWakeWord("open Chrome and go to youtube");
    expect(r2.hasWake).toBe(false);
    expect(r2.command).toBe("open Chrome and go to youtube");
  });

  it("handles empty or whitespace strings gracefully", () => {
    expect(parseWakeWord("")).toEqual({ hasWake: false, command: "" });
    expect(parseWakeWord("   ")).toEqual({ hasWake: false, command: "" });
  });
});
