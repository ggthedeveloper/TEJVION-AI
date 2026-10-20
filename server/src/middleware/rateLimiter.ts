import type { Response, NextFunction } from "express";
import type { RequestWithId } from "../app.js";

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  maxTrackedKeys?: number;
  clock?: () => number;
  keyGenerator?: (req: RequestWithId) => string;
}

export interface RateLimiterInstance {
  middleware: (req: RequestWithId, res: Response, next: NextFunction) => void;
  reset: () => void;
  cleanup: () => void;
  getHitCount: (key: string) => number;
  getTrackedKeyCount: () => number;
}

/**
 * Lightweight, zero-dependency in-memory rate limiter with sliding window,
 * bounded memory growth protection, and automatic stale entry pruning.
 *
 * Security Guarantees:
 * 1. Uses raw socket remoteAddress by default to avoid trusting spoofable X-Forwarded-For headers.
 * 2. Enforces a strict maxTrackedKeys ceiling to prevent memory exhaustion / DoS.
 * 3. Prunes expired timestamps automatically on request and provides an explicit cleanup method.
 * 4. Deterministic testing via clock injection.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiterInstance {
  const {
    windowMs,
    maxRequests,
    message = "Too many requests: rate limit exceeded",
    maxTrackedKeys = 5000,
    clock = () => Date.now(),
    keyGenerator = (req: RequestWithId) =>
      req.socket?.remoteAddress ? String(req.socket.remoteAddress) : "127.0.0.1",
  } = options;

  const hits = new Map<string, number[]>();

  const pruneStaleEntries = (currentTime: number): void => {
    const windowStart = currentTime - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const active = timestamps.filter((t) => t > windowStart);
      if (active.length === 0) {
        hits.delete(key);
      } else if (active.length !== timestamps.length) {
        hits.set(key, active);
      }
    }
  };

  const middleware = (req: RequestWithId, res: Response, next: NextFunction): void => {
    const key = keyGenerator(req);
    const now = clock();
    const windowStart = now - windowMs;

    // Bounded memory protection: prune when capacity is reached
    if (hits.size >= maxTrackedKeys) {
      pruneStaleEntries(now);
      // If still exceeding capacity after pruning, evict oldest entry
      if (hits.size >= maxTrackedKeys) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) {
          hits.delete(oldestKey);
        }
      }
    }

    const timestamps = hits.get(key) ?? [];
    const recent = timestamps.filter((t) => t > windowStart);

    if (recent.length >= maxRequests) {
      const requestId = req.id ?? "unknown";
      res.setHeader("Retry-After", Math.ceil(windowMs / 1000).toString());
      res.status(429).json({
        error: message,
        code: "RATE_LIMIT_EXCEEDED",
        requestId,
      });
      return;
    }

    recent.push(now);
    hits.set(key, recent);
    next();
  };

  const reset = (): void => {
    hits.clear();
  };

  const cleanup = (): void => {
    pruneStaleEntries(clock());
  };

  const getHitCount = (key: string): number => {
    const now = clock();
    const windowStart = now - windowMs;
    const timestamps = hits.get(key) ?? [];
    return timestamps.filter((t) => t > windowStart).length;
  };

  const getTrackedKeyCount = (): number => {
    return hits.size;
  };

  return { middleware, reset, cleanup, getHitCount, getTrackedKeyCount };
}

// Default limiter: 120 requests per minute per IP for sensitive endpoints
export const sensitiveEndpointLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 120,
  message: "Rate limit exceeded for tool actions. Please slow down.",
});
