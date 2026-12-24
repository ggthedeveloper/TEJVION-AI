import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import crypto from "node:crypto";
import type { HealthResponse, ErrorResponse } from "@tejvion/shared";
import type { ServerConfig } from "./config.js";
import { toolsRouter } from "./routes/tools.js";
import { memoryRouter } from "./routes/memory.js";
import { productivityRouter } from "./routes/productivity.js";
import { integrationsRouter } from "./routes/integrations.js";
import { automationsRouter } from "./routes/automations.js";
import { aiRouter } from "./routes/ai.js";
import { macContextRouter } from "./routes/macContext.js";

/**
 * Dedicated error class for CORS rejections to distinguish policy rejections
 * from internal unexpected exceptions.
 */
export class CorsError extends Error {
  readonly isCors = true;
  constructor(message = "CORS origin not allowed") {
    super(message);
    this.name = "CorsError";
  }
}

// Typed request interface with correlation ID
export interface RequestWithId extends Request {
  id?: string;
}

/**
 * Creates and configures the Express application instance.
 */
export function createApp(
  config: ServerConfig,
  setupRoutes?: (app: Express) => void
): Express {
  const app = express();
  app.locals.tejvionConfig = config;
  app.locals.aiSecrets = {
    openaiApiKey: process.env.OPENAI_API_KEY?.trim() ?? "",
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
  };

  // Security Hardening: Disable Express fingerprinting
  app.disable("x-powered-by");

  // Attach correlation/request ID to every incoming request
  app.use((req: RequestWithId, res: Response, next: NextFunction) => {
    const incomingHeader = req.headers["x-request-id"];
    const requestId =
      typeof incomingHeader === "string" && incomingHeader.trim().length > 0
        ? incomingHeader.trim().slice(0, 64)
        : crypto.randomUUID();

    req.id = requestId;
    res.setHeader("X-Request-ID", requestId);
    next();
  });

  // Security headers & defense-in-depth boundaries
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox; base-uri 'none';");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    next();
  });

  // CORS configuration with deliberate rejection
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. mobile apps, curl, or same-origin)
        if (!origin) {
          callback(null, true);
          return;
        }

        const allowedOrigins = [
          config.clientOrigin,
          "http://localhost:5173",
          "http://127.0.0.1:5173",
          "http://localhost:4173",
          "http://127.0.0.1:4173",
          "http://localhost:3001",
          "http://127.0.0.1:3001",
        ];

        if (allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          // Intentionally reject disallowed origins with CorsError rather than generic 500
          callback(new CorsError("CORS origin not allowed"));
        }
      },
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      credentials: false,
    })
  );

  app.use(express.json({ limit: "64kb" }));

  // Minimal safe health check endpoint
  app.get("/api/health", (_req: Request, res: Response<HealthResponse>) => {
    res.status(200).json({
      status: "ok",
      timestamp: new Date().toISOString(),
      version: "0.1.0",
      service: "tejvion-core",
    });
  });

  // Mount Safe Tools & Action Permissions Router (Phase 3)
  app.use("/api/tools", toolsRouter);

  // Mount Opt-In Memory & Personalization Router (Phase 4)
  app.use("/api/memory", memoryRouter);

  // Mount Daily Productivity Workspace Router (Phase 5)
  app.use("/api/productivity", productivityRouter);

  // Mount Integrations & Connection Center Router (Phase 6)
  app.use("/api/integrations", integrationsRouter);

  // Mount Safe Automation Workflow Router (Phase 6)
  app.use("/api/automations", automationsRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/mac", macContextRouter);

  // Invoke optional custom route setup before 404 and error handlers
  if (setupRoutes) {
    setupRoutes(app);
  }

  // 404 handler for unmatched routes
  app.use((req: RequestWithId, res: Response<ErrorResponse>) => {
    res.status(404).json({
      error: "Not Found",
      code: "ROUTE_NOT_FOUND",
      requestId: req.id,
    });
  });

  // Global safe error handler - strictly masks internal details, secrets, and stack traces
  app.use((err: unknown, req: RequestWithId, res: Response<ErrorResponse>, _next: NextFunction) => {
    const requestId = req.id ?? "unknown";

    // 1. Handle intentional CORS denials
    if (err instanceof CorsError || (err instanceof Error && err.name === "CorsError")) {
      console.warn(`[Security] CORS origin rejected: requestId=${requestId}`);
      res.status(403).json({
        error: "Origin not allowed",
        code: "CORS_FORBIDDEN",
        requestId,
      });
      return;
    }

    // 2. Handle payload too large (413)
    const errObj = err as { type?: string; status?: number; statusCode?: number } | null;
    if (
      errObj?.status === 413 ||
      errObj?.statusCode === 413 ||
      errObj?.type === "entity.too.large"
    ) {
      res.status(413).json({
        error: "Payload Too Large: Request body exceeds size limit",
        code: "PAYLOAD_TOO_LARGE",
        requestId,
      });
      return;
    }

    // 3. Handle malformed JSON body (400)
    if (
      (err instanceof SyntaxError && "body" in err) ||
      errObj?.type === "entity.parse.failed" ||
      errObj?.status === 400
    ) {
      res.status(400).json({
        error: "Malformed JSON payload",
        code: "MALFORMED_JSON",
        requestId,
      });
      return;
    }

    // 4. Handle unexpected internal server errors
    // Security Rule: NEVER log raw err.message, err.stack, or request content as they may contain secrets or credentials.
    const errorType = err instanceof Error ? err.name : "UnknownError";

    console.error(
      `[ServerError] category=INTERNAL_SERVER_ERROR type=${errorType} requestId=${requestId}`
    );

    res.status(500).json({
      error: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
      requestId,
    });
  });

  return app;
}
