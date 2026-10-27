/**
 * TEJVION Client Web URL Security & Anti-SSRF Validator
 * Strictly validates URLs before window.open to prevent XSS (javascript:/data:), SSRF, and LAN probing.
 */
export function validateAndSanitizeWebUrl(
  input: string
): { valid: boolean; url?: string; error?: string } {
  if (typeof input !== "string" || !input.trim()) {
    return { valid: false, error: "URL cannot be empty." };
  }
  let target = input.trim();
  if (target.length > 512) {
    return { valid: false, error: "URL exceeds maximum allowed length of 512 characters." };
  }

  // Check if a scheme is present
  const schemeMatch = target.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== "http" && scheme !== "https") {
      return {
        valid: false,
        error: `Protocol '${scheme}:' is forbidden. Only HTTP/HTTPS allowed.`,
      };
    }
  } else {
    // Prepend https:// if no protocol scheme provided
    target = `https://${target}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return { valid: false, error: "Invalid URL format." };
  }

  // Strict protocol allowlist: Only http and https
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      error: `Protocol '${parsed.protocol}' is forbidden. Only HTTP/HTTPS allowed.`,
    };
  }

  const host = parsed.hostname.toLowerCase();

  // Reject loopback, broadcast, link-local, and cloud metadata hosts
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host === "169.254.169.254" ||
    host.endsWith(".localhost") ||
    /^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(host)
  ) {
    return {
      valid: false,
      error: "Security restriction: Opening internal loopback or metadata destinations is prohibited.",
    };
  }

  // Reject private RFC 1918 LAN addresses (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
  if (
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
  ) {
    return {
      valid: false,
      error: "Security restriction: Opening private LAN network destinations is prohibited.",
    };
  }

  // Hostname must contain at least one dot
  if (!host.includes(".")) {
    return {
      valid: false,
      error: "Invalid web destination. Please provide a valid domain name.",
    };
  }

  return { valid: true, url: parsed.toString() };
}
