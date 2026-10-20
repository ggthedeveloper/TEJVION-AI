import { Router, type Response } from "express";
import type { RequestWithId } from "../app.js";
import { defaultIntegrationManager } from "../integrations/manager.js";
import { defaultToolExecutor } from "../tools/executor.js";
import { sensitiveEndpointLimiter } from "../middleware/rateLimiter.js";

export const integrationsRouter = Router();

// Apply rate limiting to integration operations
integrationsRouter.use(sensitiveEndpointLimiter.middleware);

/**
 * GET /api/integrations
 * Returns truthful configuration status, scopes, and supported actions for all roadmap integrations.
 */
integrationsRouter.get("/", (_req: RequestWithId, res: Response) => {
  const integrations = defaultIntegrationManager.getIntegrations();
  res.status(200).json({ integrations });
});

/**
 * GET /api/integrations/:id
 * Returns details for a specific integration.
 */
integrationsRouter.get("/:id", (req: RequestWithId, res: Response) => {
  const integration = defaultIntegrationManager.getIntegrationById(req.params.id);
  if (!integration) {
    res.status(404).json({
      error: `Integration '${req.params.id}' not found.`,
      code: "INTEGRATION_NOT_FOUND",
      requestId: req.id,
    });
    return;
  }
  res.status(200).json({ integration });
});

/**
 * POST /api/integrations/:id/test
 * Queries an integration. Truthfully returns error/setup-required if credentials or local files are absent.
 */
integrationsRouter.post("/:id/test", async (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const integrationId = req.params.id;
  const integration = defaultIntegrationManager.getIntegrationById(integrationId);

  if (!integration) {
    res.status(404).json({
      error: `Integration '${integrationId}' not found.`,
      code: "INTEGRATION_NOT_FOUND",
      requestId,
    });
    return;
  }

  if (integration.status !== "connected_verified") {
    const statusCode = integration.status === "unavailable" ? 503 : 403;
    const errorCode = integration.status === "unavailable" ? "INTEGRATION_UNAVAILABLE" : "INTEGRATION_NOT_CONNECTED";
    res.status(statusCode).json({
      error: integration.statusMessage,
      code: errorCode,
      integrationId,
      setupInstructions: integration.setupInstructions,
      requestId,
    });
    return;
  }

  // Execute test query via safe ToolExecutor
  const params = req.body?.params ?? (integrationId === "file_assistant" ? { documentName: "welcome_guide.txt" } : {});

  const result = await defaultToolExecutor.execute(
    {
      toolId: integrationId,
      params,
    },
    requestId
  );

  if (result.status === "executed") {
    res.status(200).json({
      success: true,
      integrationId,
      data: result.result.data,
      isUntrustedData: result.result.isUntrustedData,
      requestId,
    });
  } else if (result.status === "confirmation_required") {
    res.status(200).json({
      success: false,
      status: "confirmation_required",
      integrationId,
      pendingAction: result.pendingAction,
      requestId,
    });
  } else {
    res.status(400).json({
      success: false,
      integrationId,
      error: result.error,
      code: result.code,
      requestId,
    });
  }
});

/**
 * POST /api/integrations/:id/disconnect
 * Safely disconnects/disables an integration locally.
 */
integrationsRouter.post("/:id/disconnect", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const integrationId = req.params.id;

  const existing = defaultIntegrationManager.getIntegrationById(integrationId);
  if (!existing) {
    res.status(404).json({
      error: `Integration '${integrationId}' not found.`,
      code: "INTEGRATION_NOT_FOUND",
      requestId,
    });
    return;
  }

  const result = defaultIntegrationManager.disconnectIntegration(integrationId, requestId);
  res.status(200).json({
    success: result.success,
    integrationId,
    status: result.status,
    requestId,
  });
});

/**
 * POST /api/integrations/:id/reconnect
 * Re-enables a locally disconnected integration.
 */
integrationsRouter.post("/:id/reconnect", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const integrationId = req.params.id;

  const existing = defaultIntegrationManager.getIntegrationById(integrationId);
  if (!existing) {
    res.status(404).json({
      error: `Integration '${integrationId}' not found.`,
      code: "INTEGRATION_NOT_FOUND",
      requestId,
    });
    return;
  }

  defaultIntegrationManager.reconnectIntegration(integrationId);
  const updated = defaultIntegrationManager.getIntegrationById(integrationId);

  res.status(200).json({
    success: true,
    integration: updated,
    requestId,
  });
});
