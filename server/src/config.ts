import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Load .env from project root if present
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "../../");
dotenv.config({ path: path.join(projectRoot, ".env") });

export class ConfigError extends Error {
  readonly isConfigError = true;
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/**
 * Checks whether the given host string represents a local loopback address.
 * TEJVION runs as a single-user prototype without network authentication,
 * so binding to non-loopback interfaces is strictly prohibited to prevent LAN exposure.
 */
export function isLoopbackHost(host: string): boolean {
  if (typeof host !== "string" || host.trim().length === 0) {
    return false;
  }
  const normalized = host.trim().toLowerCase();

  if (
    normalized === "127.0.0.1" ||
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "[::1]"
  ) {
    return true;
  }

  // IPv4 loopback range 127.0.0.0/8
  if (/^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(normalized)) {
    return true;
  }

  // IPv4-mapped IPv6 loopback addresses (e.g. ::ffff:127.0.0.1, [::ffff:127.0.0.1])
  const unbracketed =
    normalized.startsWith("[") && normalized.endsWith("]")
      ? normalized.slice(1, -1)
      : normalized;
  if (/^::ffff:127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(unbracketed)) {
    return true;
  }

  return false;
}

export interface ServerConfig {
  port: number;
  host: string;
  nodeEnv: "development" | "production" | "test";
  clientOrigin: string;
}

/**
 * Parses and validates server configuration.
 * Fails closed if host binding is configured to a non-loopback address.
 */
export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const rawPort = env.PORT ? parseInt(env.PORT, 10) : 3001;
  const port = Number.isSafeInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3001;

  const host = env.HOST && env.HOST.trim().length > 0 ? env.HOST.trim() : "127.0.0.1";

  if (!isLoopbackHost(host)) {
    throw new ConfigError(
      `Security violation: Non-loopback host '${host}' is prohibited. TEJVION operates as a single-user prototype without network authentication. Binding to non-loopback interfaces exposes privileged tool endpoints.`
    );
  }

  const rawEnv = (env.NODE_ENV ?? "development").toLowerCase();
  const nodeEnv: "development" | "production" | "test" =
    rawEnv === "production" || rawEnv === "test" ? rawEnv : "development";

  const clientOrigin = env.CLIENT_ORIGIN && env.CLIENT_ORIGIN.trim().length > 0
    ? env.CLIENT_ORIGIN.trim()
    : "http://127.0.0.1:5173";

  try {
    const parsedOrigin = new URL(clientOrigin);
    if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
      throw new Error("Protocol must be http: or https:");
    }
  } catch {
    throw new ConfigError(
      `Invalid CLIENT_ORIGIN '${clientOrigin}': must be a valid http or https URL.`
    );
  }

  return {
    port,
    host,
    nodeEnv,
    clientOrigin,
  };
}
