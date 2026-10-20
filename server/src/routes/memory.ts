import { Router, type Response } from "express";
import type { RequestWithId } from "../app.js";
import { defaultMemoryStore } from "../memory/store.js";
import { sensitiveEndpointLimiter } from "../middleware/rateLimiter.js";
import type {
  CreateMemoryRequest,
  UpdateMemoryRequest,
  SetMemoryStatusRequest,
} from "@tejvion/shared";

export const memoryRouter = Router();

// Apply rate limiting to all memory and personalization routes
memoryRouter.use(sensitiveEndpointLimiter.middleware);

/**
 * GET /api/memory
 * Retrieves current memory status, configuration, and all stored items.
 */
memoryRouter.get("/", (_req: RequestWithId, res: Response) => {
  const enabled = defaultMemoryStore.isEnabled();
  const items = defaultMemoryStore.getAll();
  const config = defaultMemoryStore.getConfig();

  res.status(200).json({
    enabled,
    items,
    config,
  });
});

/**
 * POST /api/memory/status
 * Enables or disables the memory system.
 */
memoryRouter.post("/status", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { enabled } = (req.body ?? {}) as SetMemoryStatusRequest;

  if (typeof enabled !== "boolean") {
    res.status(400).json({
      error: "Invalid request: 'enabled' must be a boolean",
      code: "INVALID_STATUS_PAYLOAD",
      requestId,
    });
    return;
  }

  const setRes = defaultMemoryStore.setEnabled(enabled);
  if (!setRes.success) {
    res.status(500).json({
      error: "Internal Server Error: Failed to persist memory data.",
      code: "PERSISTENCE_ERROR",
      requestId,
    });
    return;
  }

  res.status(200).json({
    success: true,
    enabled: defaultMemoryStore.isEnabled(),
    requestId,
  });
});

/**
 * POST /api/memory
 * Adds a new verified memory item with explicit confirmation.
 */
memoryRouter.post("/", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { text, category } = (req.body ?? {}) as CreateMemoryRequest;

  if (typeof text !== "string") {
    res.status(400).json({
      error: "Missing or invalid 'text' field: must be a non-empty string",
      code: "INVALID_MEMORY_TEXT",
      requestId,
    });
    return;
  }

  const result = defaultMemoryStore.add(text, category);

  if (!result.success) {
    const statusCode =
      result.code === "PERSISTENCE_ERROR"
        ? 500
        : result.code === "MEMORY_DISABLED"
        ? 403
        : 400;
    res.status(statusCode).json({
      error:
        result.code === "PERSISTENCE_ERROR"
          ? "Internal Server Error: Failed to persist memory data."
          : result.error,
      code: result.code,
      requestId,
    });
    return;
  }

  res.status(201).json({
    success: true,
    item: result.item,
    requestId,
  });
});

/**
 * PUT /api/memory/:id
 * Updates an existing memory item.
 */
memoryRouter.put("/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { id } = req.params;
  const { text, category } = (req.body ?? {}) as UpdateMemoryRequest;

  if (typeof text !== "string") {
    res.status(400).json({
      error: "Missing or invalid 'text' field: must be a non-empty string",
      code: "INVALID_MEMORY_TEXT",
      requestId,
    });
    return;
  }

  const result = defaultMemoryStore.update(id, text, category);

  if (!result.success) {
    const statusCode =
      result.code === "PERSISTENCE_ERROR"
        ? 500
        : result.code === "ITEM_NOT_FOUND"
        ? 404
        : result.code === "MEMORY_DISABLED"
        ? 403
        : 400;

    res.status(statusCode).json({
      error:
        result.code === "PERSISTENCE_ERROR"
          ? "Internal Server Error: Failed to persist memory data."
          : result.error,
      code: result.code,
      requestId,
    });
    return;
  }

  res.status(200).json({
    success: true,
    item: result.item,
    requestId,
  });
});

/**
 * DELETE /api/memory/:id
 * Deletes an individual memory item.
 */
memoryRouter.delete("/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const { id } = req.params;

  const result = defaultMemoryStore.delete(id);

  if (!result.success) {
    res.status(500).json({
      error: "Internal Server Error: Failed to persist memory data.",
      code: "PERSISTENCE_ERROR",
      requestId,
    });
    return;
  }

  if (!result.deleted) {
    res.status(404).json({
      error: "Memory item not found",
      code: "ITEM_NOT_FOUND",
      requestId,
    });
    return;
  }

  res.status(200).json({
    success: true,
    id,
    requestId,
  });
});

/**
 * DELETE /api/memory
 * Clears all saved memories from storage.
 */
memoryRouter.delete("/", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const result = defaultMemoryStore.clear();

  if (!result.success) {
    res.status(500).json({
      error: "Internal Server Error: Failed to persist memory data.",
      code: "PERSISTENCE_ERROR",
      requestId,
    });
    return;
  }

  res.status(200).json({
    success: true,
    clearedCount: result.clearedCount,
    requestId,
  });
});

/**
 * GET /api/memory/personalization
 * Returns relevant personalization preferences if memory is enabled.
 */
memoryRouter.get("/personalization", (_req: RequestWithId, res: Response) => {
  const context = defaultMemoryStore.getPersonalizationContext();
  res.status(200).json(context);
});
