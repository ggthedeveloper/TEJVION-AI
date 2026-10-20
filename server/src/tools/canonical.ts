import crypto from "node:crypto";

/**
 * Produces a deterministic canonical JSON string with sorted keys recursively.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalizeJson(item)).join(",") + "]";
  }

  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  const pairs = sortedKeys.map(
    (key) => JSON.stringify(key) + ":" + canonicalizeJson(obj[key])
  );

  return "{" + pairs.join(",") + "}";
}

/**
 * Computes a SHA-256 canonical hash binding a tool ID to its exact arguments.
 */
export function computeCanonicalActionHash(
  toolId: string,
  params: Record<string, unknown>
): string {
  const canonicalString = `${toolId}:${canonicalizeJson(params)}`;
  return crypto.createHash("sha256").update(canonicalString, "utf8").digest("hex");
}
