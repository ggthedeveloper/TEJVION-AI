import { Router, type Response } from "express";
import type { RequestWithId } from "../app.js";
import { defaultAutomationEngine } from "../integrations/automations.js";
import { sensitiveEndpointLimiter } from "../middleware/rateLimiter.js";

export const automationsRouter = Router();

// Apply rate limiting to automation execution and preview routes
automationsRouter.use(sensitiveEndpointLimiter.middleware);

/**
 * GET /api/automations
 * Returns all predefined, bounded automation templates.
 */
automationsRouter.get("/", (_req: RequestWithId, res: Response) => {
  const templates = defaultAutomationEngine.getTemplates();
  res.status(200).json({ templates });
});

/**
 * GET /api/automations/:templateId
 * Returns a specific automation template definition.
 */
automationsRouter.get("/:templateId", (req: RequestWithId, res: Response) => {
  const template = defaultAutomationEngine.getTemplateById(req.params.templateId);
  if (!template) {
    res.status(404).json({
      error: `Automation template '${req.params.templateId}' not found.`,
      code: "AUTOMATION_NOT_FOUND",
      requestId: req.id,
    });
    return;
  }
  res.status(200).json({ template });
});

/**
 * POST /api/automations/preview
 * Generates an inspectable, non-destructive dry-run preview of an automation workflow.
 */
automationsRouter.post("/preview", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { templateId } = req.body ?? {};

  if (!templateId || typeof templateId !== "string") {
    res.status(400).json({
      error: "Missing required parameter 'templateId'",
      code: "MISSING_TEMPLATE_ID",
      requestId,
    });
    return;
  }

  try {
    const preview = defaultAutomationEngine.previewTemplate(templateId);
    res.status(200).json(preview);
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Preview generation failed";
    res.status(404).json({
      error: errorMsg,
      code: "PREVIEW_FAILED",
      requestId,
    });
  }
});

/**
 * POST /api/automations/execute
 * Triggers execution of an automation workflow.
 * Respects tool permissions, halts honestly at unconfigured integrations, and pauses for confirmation.
 */
automationsRouter.post("/execute", async (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { templateId, executionId } = req.body ?? {};

  if (!templateId || typeof templateId !== "string") {
    res.status(400).json({
      error: "Missing required parameter 'templateId'",
      code: "MISSING_TEMPLATE_ID",
      requestId,
    });
    return;
  }

  if (executionId !== undefined && executionId !== null) {
    if (
      typeof executionId !== "string" ||
      executionId.trim().length === 0 ||
      executionId.length > 128 ||
      executionId.includes("\0") ||
      /[\r\n\t]/.test(executionId)
    ) {
      res.status(400).json({
        error: "Invalid parameter 'executionId': must be a string up to 128 characters without control characters",
        code: "INVALID_EXECUTION_ID",
        requestId,
      });
      return;
    }
  }

  try {
    const result = await defaultAutomationEngine.executeWorkflow(
      templateId,
      executionId ? executionId.trim() : undefined,
      requestId
    );
    res.status(200).json(result);
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Automation execution failed";
    const isNotFound = errorMsg.startsWith("AUTOMATION_NOT_FOUND");
    const isDuplicate = errorMsg.startsWith("DUPLICATE_EXECUTION");
    const statusCode = isNotFound ? 404 : isDuplicate ? 409 : 400;
    const code = isNotFound
      ? "AUTOMATION_NOT_FOUND"
      : isDuplicate
      ? "DUPLICATE_EXECUTION"
      : "EXECUTION_FAILED";

    res.status(statusCode).json({
      error: errorMsg,
      code,
      requestId,
    });
  }
});

/**
 * POST /api/automations/cancel
 * Cancels an in-flight or confirmation-paused automation execution.
 */
automationsRouter.post("/cancel", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { executionId, reason } = req.body ?? {};

  if (!executionId || typeof executionId !== "string") {
    res.status(400).json({
      error: "Missing required parameter 'executionId'",
      code: "MISSING_EXECUTION_ID",
      requestId,
    });
    return;
  }

  const trimmedId = executionId.trim();
  if (
    trimmedId.length === 0 ||
    trimmedId.length > 128 ||
    trimmedId.includes("\0") ||
    /[\r\n\t]/.test(trimmedId)
  ) {
    res.status(400).json({
      error: "Invalid parameter 'executionId': must be a string up to 128 characters without control characters",
      code: "INVALID_EXECUTION_ID",
      requestId,
    });
    return;
  }

  const result = defaultAutomationEngine.cancelExecution(trimmedId, reason);
  if (result.success) {
    res.status(200).json({
      success: true,
      executionId: result.executionId,
      requestId,
    });
  } else {
    res.status(404).json({
      error: `Execution '${trimmedId}' not found.`,
      code: "EXECUTION_NOT_FOUND",
      requestId,
    });
  }
});
