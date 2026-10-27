// Wake Word Engine for TEJVION / JARVIS
// Supports "Hey TEJ", "TEJ", "Hey Jarvis", "Jarvis" with command extraction.

export interface WakeWordResult {
  hasWake: boolean;
  wakeWordMatched?: string;
  command: string;
}

/**
 * Detects if a transcript contains a wake word trigger ("Hey TEJ", "TEJ", "Hey Jarvis", etc.)
 * and cleanly extracts any following instruction or command.
 */
export function parseWakeWord(transcript: string): WakeWordResult {
  const clean = transcript.trim();
  if (!clean) {
    return { hasWake: false, command: "" };
  }

  const lower = clean.toLowerCase();

  // Pattern matrix matching standard, colloquial, and Hindi-English wake phrases
  const patterns: { regex: RegExp; name: string }[] = [
    { regex: /^(?:hey|hello|hi|ok|okay|sun|oye|bhai)\s+tejvion[\s,.:!?-]*/i, name: "Hey Tejvion" },
    { regex: /^(?:hey|hello|hi|ok|okay|sun|oye|bhai)\s+tej[\s,.:!?-]*/i, name: "Hey Tej" },
    { regex: /^(?:hey|hello|hi|ok|okay)\s+jarvis[\s,.:!?-]*/i, name: "Hey Jarvis" },
    { regex: /^tejvion[\s,.:!?-]+/i, name: "Tejvion" },
    { regex: /^tej[\s,.:!?-]+/i, name: "Tej" },
    { regex: /^jarvis[\s,.:!?-]+/i, name: "Jarvis" },
  ];

  for (const p of patterns) {
    const match = clean.match(p.regex);
    if (match) {
      const matchedText = match[0].replace(/[\s,.:!?-]+$/, "");
      const remaining = clean.slice(match[0].length).trim();
      return {
        hasWake: true,
        wakeWordMatched: matchedText,
        command: remaining,
      };
    }
  }

  // Exact standalone wake words
  const exactWakes = [
    "tej",
    "tejvion",
    "jarvis",
    "hey tej",
    "hey tejvion",
    "hey jarvis",
    "ok tej",
    "hello tej",
    "sun tej",
    "oye tej",
  ];

  // Remove trailing punctuation like "hey tej!" or "tej?"
  const stripped = lower.replace(/[!?,.:;]+$/, "").trim();
  if (exactWakes.includes(stripped)) {
    return {
      hasWake: true,
      wakeWordMatched: clean,
      command: "",
    };
  }

  return {
    hasWake: false,
    command: clean,
  };
}
