export interface MemoryValidationResult {
  allowed: boolean;
  reason?: string;
  normalizedText?: string;
}

/**
 * Validates and sanitizes memory text before saving or updating.
 * Rejects credentials, authentication tokens, financial account details,
 * government identifiers, sensitive medical details, precise GPS coordinates,
 * empty strings, and oversized payloads.
 */
export function validateMemoryContent(text: unknown): MemoryValidationResult {
  if (typeof text !== "string") {
    return { allowed: false, reason: "Memory text must be a string." };
  }

  const trimmed = text.trim();

  // 1. Minimum and Maximum Length Validation
  if (trimmed.length === 0) {
    return { allowed: false, reason: "Memory text cannot be empty." };
  }

  if (trimmed.length > 500) {
    return {
      allowed: false,
      reason: "Memory text exceeds maximum length of 500 characters.",
    };
  }

  // 2. Reject Null Bytes and Malicious Controls
  if (trimmed.includes("\0")) {
    return { allowed: false, reason: "Memory text contains invalid characters." };
  }

  // 3. Reject Credentials, Passwords, API Keys, Tokens, and PEM Keys
  const credentialPatterns = [
    /-----BEGIN [A-Z ]+PRIVATE KEY-----/i,
    /\bey[A-Za-z0-9_-]{8,}\.ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/, // JWT
    /\bbearer\s+[A-Za-z0-9_\-.~+/=]{10,}/i,
    /\bbasic\s+[A-Za-z0-9+/=]{10,}/i,
    /\b(?:password|passwd|pin|passcode)\s*[:=]/i,
    /\bmy\s+password\s+(?:is|was)\b/i,
    /\b(?:api[_-]?key|secret|access[_-]?token|auth[_-]?token|client[_-]?secret)\s*[:=]/i,
    /\b(?:ghp_[A-Za-z0-9_]{30,}|sk-[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16})\b/,
  ];

  for (const pattern of credentialPatterns) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        reason:
          "Memory rejected: Passwords, tokens, API keys, or credentials cannot be stored in memory.",
      };
    }
  }

  // 4. Reject Financial Information (Credit cards, CVV, bank routing/account numbers, IBAN)
  const financialPatterns = [
    /\b(?:\d{4}[ -]?){3}\d{4}\b/, // 16-digit card pattern
    /\b(?:cvv|cvc)\s*[:=]?\s*\d{3,4}\b/i,
    /\b(?:routing\s*number|account\s*number|iban|bank\s*account)\s*[:=]?\s*[A-Za-z0-9]+/i,
  ];

  for (const pattern of financialPatterns) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        reason:
          "Memory rejected: Financial accounts, card numbers, or banking credentials cannot be stored in memory.",
      };
    }
  }

  // 5. Reject Government Identifiers (SSN, Aadhaar, Passport)
  const govIdPatterns = [
    /\b\d{3}-\d{2}-\d{4}\b/, // US SSN
    /\b\d{4}\s\d{4}\s\d{4}\b/, // Aadhaar
    /\bpassport(?:\s+number)?\s*[:=]?\s*[A-Za-z0-9]+/i,
  ];

  for (const pattern of govIdPatterns) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        reason:
          "Memory rejected: Government identification numbers (SSN, Aadhaar, Passport) cannot be stored in memory.",
      };
    }
  }

  // 6. Reject Sensitive Medical & Health Records
  const medicalPatterns = [
    /\b(?:medical\s*record|prescription|diagnosis|patient\s*id|blood\s*type|hiv\s*status|biometric\s*data)\b/i,
    /\b(?:diagnosed\s+with|treatment\s+for)\s+[a-zA-Z\s]{3,30}\b/i,
  ];

  for (const pattern of medicalPatterns) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        reason:
          "Memory rejected: Sensitive medical, health, or biometric information cannot be stored in memory.",
      };
    }
  }

  // 7. Reject Precise GPS Coordinates
  if (/\b-?\d{1,2}\.\d{4,},\s*-?\d{1,3}\.\d{4,}\b/.test(trimmed)) {
    return {
      allowed: false,
      reason:
        "Memory rejected: Precise geographic GPS coordinates cannot be stored in memory.",
    };
  }

  // Normalize by collapsing internal consecutive whitespace, without modifying valid punctuation
  const normalized = trimmed.replace(/\s+/g, " ");

  return {
    allowed: true,
    normalizedText: normalized,
  };
}
