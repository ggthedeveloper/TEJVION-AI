import { Router, type Response } from "express";
import type { RequestWithId } from "../app.js";
import { defaultToolRegistry } from "../tools/registry.js";
import { defaultPermissionManager } from "../tools/permissions.js";
import { defaultPendingActionManager } from "../tools/actions.js";
import { defaultActionHistoryManager } from "../tools/history.js";
import { defaultToolExecutor } from "../tools/executor.js";
import type { PermissionLevel } from "@tejvion/shared";
import { sensitiveEndpointLimiter } from "../middleware/rateLimiter.js";

export const toolsRouter = Router();

// Apply lightweight in-memory rate limiting to tool actions & permission routes
toolsRouter.use(sensitiveEndpointLimiter.middleware);

/**
 * GET /api/tools
 * Returns all registered tools, their operational status, and current permission levels.
 */
toolsRouter.get("/", (_req: RequestWithId, res: Response) => {
  const definitions = defaultToolRegistry.getAllDefinitions();
  const toolsWithPermissions = definitions.map((def) => ({
    ...def,
    currentPermission: defaultPermissionManager.getPermission(
      def.id,
      def.defaultPermission
    ),
  }));

  res.status(200).json({ tools: toolsWithPermissions });
});

/**
 * POST /api/tools/execute
 * Initiates execution of a registered tool or creates a pending action if confirmation is required.
 */
toolsRouter.post("/execute", async (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { toolId, params, permissionGrant } = req.body ?? {};

  if (!toolId || typeof toolId !== "string") {
    res.status(400).json({
      error: "Missing required parameter 'toolId'",
      code: "MISSING_TOOL_ID",
      requestId,
    });
    return;
  }

  const result = await defaultToolExecutor.execute(
    {
      toolId,
      params: params ?? {},
      permissionGrant,
    },
    requestId
  );

  if (result.status === "executed" || result.status === "confirmation_required") {
    res.status(200).json(result);
  } else {
    const statusCode =
      result.code === "PERMISSION_DENIED" ||
      result.code === "PROVIDER_NOT_CONNECTED" ||
      result.code === "SETUP_REQUIRED"
        ? 403
        : 400;

    res.status(statusCode).json(result);
  }
});

/**
 * GET /api/tools/actions/pending
 * Returns all active pending actions requiring user confirmation.
 */
toolsRouter.get("/actions/pending", (_req: RequestWithId, res: Response) => {
  const pending = defaultPendingActionManager.listPendingActions();
  res.status(200).json({ pendingActions: pending });
});

/**
 * POST /api/tools/actions/:id/confirm
 * Confirms a pending action using its canonical hash.
 */
toolsRouter.post("/actions/:id/confirm", async (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { canonicalHash } = req.body ?? {};

  if (!canonicalHash || typeof canonicalHash !== "string") {
    res.status(400).json({
      error: "Missing required confirmation 'canonicalHash'",
      code: "MISSING_CANONICAL_HASH",
      requestId,
    });
    return;
  }

  const result = await defaultToolExecutor.confirmAndExecute(
    req.params.id,
    canonicalHash,
    requestId
  );

  if (result.status === "executed") {
    res.status(200).json(result);
  } else {
    res.status(400).json(result);
  }
});

/**
 * POST /api/tools/actions/:id/cancel
 * Cancels a pending action.
 */
toolsRouter.post("/actions/:id/cancel", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { reason } = req.body ?? {};

  const result = defaultToolExecutor.cancelPendingAction(
    req.params.id,
    reason,
    requestId
  );

  if (result.success) {
    res.status(200).json({ success: true, actionId: req.params.id });
  } else {
    res.status(400).json(result);
  }
});

/**
 * GET /api/tools/history
 * Returns recent action audit history without exposing sensitive details.
 */
toolsRouter.get("/history", (_req: RequestWithId, res: Response) => {
  const history = defaultActionHistoryManager.getHistory();
  res.status(200).json({ history });
});

/**
 * POST /api/tools/permissions/:toolId
 * Sets or revokes permission for a specific tool.
 */
toolsRouter.post("/permissions/:toolId", (req: RequestWithId, res: Response) => {
  const { level } = req.body ?? {};
  const validLevels: PermissionLevel[] = [
    "no_access",
    "one_time",
    "session",
    "always_confirm",
  ];

  if (!validLevels.includes(level)) {
    res.status(400).json({
      error: `Invalid permission level. Allowed: ${validLevels.join(", ")}`,
      code: "INVALID_PERMISSION_LEVEL",
    });
    return;
  }

  defaultPermissionManager.setPermission(req.params.toolId, level);
  res.status(200).json({
    success: true,
    toolId: req.params.toolId,
    level,
  });
});
