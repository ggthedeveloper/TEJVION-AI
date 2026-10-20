import { Router, type Response } from "express";
import type { RequestWithId } from "../app.js";
import { defaultProductivityStore } from "../productivity/store.js";
import { sensitiveEndpointLimiter } from "../middleware/rateLimiter.js";
import {
  validateId,
  validateDateString,
} from "../productivity/sanitizer.js";
import type {
  CreateTaskRequest,
  UpdateTaskRequest,
  CreateNoteRequest,
  UpdateNoteRequest,
  SavePlanRequest,
  CreateReminderRequest,
  UpdateReminderRequest,
  TaskStatus,
  TaskPriority,
} from "@tejvion/shared";

export const productivityRouter = Router();

// Apply sliding-window rate limiting to all productivity endpoints
productivityRouter.use(sensitiveEndpointLimiter.middleware);

/**
 * Standardized error responder for store mutations.
 * Maps PERSISTENCE_ERROR to safe HTTP 500 without leaking file paths or stack traces.
 */
function handleStoreError(
  result: { success: false; error: string; code: string },
  res: Response,
  requestId: string,
  notFoundCode?: string
): void {
  if (result.code === "PERSISTENCE_ERROR") {
    res.status(500).json({
      error: "Internal Server Error: Failed to persist productivity data.",
      code: "PERSISTENCE_ERROR",
      requestId,
    });
    return;
  }

  const statusCode =
    result.code === notFoundCode || result.code.endsWith("_NOT_FOUND")
      ? 404
      : result.code.endsWith("_CAPACITY_REACHED")
      ? 409
      : 400;

  res.status(statusCode).json({
    error: result.error,
    code: result.code,
    requestId,
  });
}

/**
 * GET /api/productivity
 * Returns overall productivity state: tasks, notes, plans, reminders, and configuration limits.
 */
productivityRouter.get("/", (_req: RequestWithId, res: Response) => {
  const state = defaultProductivityStore.getState();
  res.status(200).json(state);
});

// ==========================================
// TASKS ROUTES
// ==========================================

/**
 * GET /api/productivity/tasks
 */
productivityRouter.get("/tasks", (req: RequestWithId, res: Response) => {
  const status = req.query.status as TaskStatus | undefined;
  const priority = req.query.priority as TaskPriority | undefined;
  const search = req.query.search as string | undefined;

  const tasks = defaultProductivityStore.getAllTasks({ status, priority, search });
  res.status(200).json({ tasks });
});

/**
 * POST /api/productivity/tasks
 */
productivityRouter.post("/tasks", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const body = (req.body ?? {}) as CreateTaskRequest;

  const result = defaultProductivityStore.createTask(body);
  if (!result.success) {
    handleStoreError(result, res, requestId);
    return;
  }

  res.status(201).json({
    success: true,
    task: result.task,
    requestId,
  });
});

/**
 * GET /api/productivity/tasks/:id
 */
productivityRouter.get("/tasks/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid task ID format.",
      code: "INVALID_TASK_ID",
      requestId,
    });
    return;
  }

  const task = defaultProductivityStore.getTaskById(idValidation.data);
  if (!task) {
    res.status(404).json({
      error: "Task not found.",
      code: "TASK_NOT_FOUND",
      requestId,
    });
    return;
  }

  res.status(200).json({ task, requestId });
});

/**
 * PUT /api/productivity/tasks/:id
 */
productivityRouter.put("/tasks/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid task ID format.",
      code: "INVALID_TASK_ID",
      requestId,
    });
    return;
  }

  const body = (req.body ?? {}) as UpdateTaskRequest;
  const result = defaultProductivityStore.updateTask(idValidation.data, body);

  if (!result.success) {
    handleStoreError(result, res, requestId, "TASK_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    task: result.task,
    requestId,
  });
});

/**
 * DELETE /api/productivity/tasks/:id
 */
productivityRouter.delete("/tasks/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid task ID format.",
      code: "INVALID_TASK_ID",
      requestId,
    });
    return;
  }

  const result = defaultProductivityStore.deleteTask(idValidation.data);
  if (!result.success) {
    handleStoreError(result, res, requestId, "TASK_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    id: idValidation.data,
    requestId,
  });
});

// ==========================================
// NOTES ROUTES
// ==========================================

/**
 * GET /api/productivity/notes
 */
productivityRouter.get("/notes", (req: RequestWithId, res: Response) => {
  const search = req.query.search as string | undefined;
  const notes = defaultProductivityStore.getAllNotes(search);
  res.status(200).json({ notes });
});

/**
 * POST /api/productivity/notes
 */
productivityRouter.post("/notes", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const body = (req.body ?? {}) as CreateNoteRequest;

  const result = defaultProductivityStore.createNote(body);
  if (!result.success) {
    handleStoreError(result, res, requestId);
    return;
  }

  res.status(201).json({
    success: true,
    note: result.note,
    requestId,
  });
});

/**
 * GET /api/productivity/notes/:id
 */
productivityRouter.get("/notes/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid note ID format.",
      code: "INVALID_NOTE_ID",
      requestId,
    });
    return;
  }

  const note = defaultProductivityStore.getNoteById(idValidation.data);
  if (!note) {
    res.status(404).json({
      error: "Note not found.",
      code: "NOTE_NOT_FOUND",
      requestId,
    });
    return;
  }

  res.status(200).json({ note, requestId });
});

/**
 * PUT /api/productivity/notes/:id
 */
productivityRouter.put("/notes/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid note ID format.",
      code: "INVALID_NOTE_ID",
      requestId,
    });
    return;
  }

  const body = (req.body ?? {}) as UpdateNoteRequest;
  const result = defaultProductivityStore.updateNote(idValidation.data, body);

  if (!result.success) {
    handleStoreError(result, res, requestId, "NOTE_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    note: result.note,
    requestId,
  });
});

/**
 * DELETE /api/productivity/notes/:id
 */
productivityRouter.delete("/notes/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid note ID format.",
      code: "INVALID_NOTE_ID",
      requestId,
    });
    return;
  }

  const result = defaultProductivityStore.deleteNote(idValidation.data);
  if (!result.success) {
    handleStoreError(result, res, requestId, "NOTE_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    id: idValidation.data,
    requestId,
  });
});

// ==========================================
// DAILY PLANNING ROUTES
// ==========================================

/**
 * GET /api/productivity/plans
 */
productivityRouter.get("/plans", (_req: RequestWithId, res: Response) => {
  const plans = defaultProductivityStore.getAllPlans();
  res.status(200).json({ plans });
});

/**
 * GET /api/productivity/plans/:date
 */
productivityRouter.get("/plans/:date", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const dateValidation = validateDateString(req.params.date);

  if (!dateValidation.allowed || !dateValidation.data) {
    res.status(400).json({
      error: "Invalid date format. Expected YYYY-MM-DD.",
      code: "INVALID_DATE_FORMAT",
      requestId,
    });
    return;
  }

  const plan = defaultProductivityStore.getPlanForDate(dateValidation.data);
  if (!plan) {
    res.status(404).json({
      error: "No plan found for specified date.",
      code: "PLAN_NOT_FOUND",
      requestId,
    });
    return;
  }

  res.status(200).json({ plan, requestId });
});

/**
 * POST /api/productivity/plans
 */
productivityRouter.post("/plans", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const body = (req.body ?? {}) as SavePlanRequest;

  const result = defaultProductivityStore.savePlan(body);
  if (!result.success) {
    handleStoreError(result, res, requestId);
    return;
  }

  res.status(200).json({
    success: true,
    plan: result.plan,
    requestId,
  });
});

/**
 * DELETE /api/productivity/plans/:date
 */
productivityRouter.delete("/plans/:date", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const dateValidation = validateDateString(req.params.date);

  if (!dateValidation.allowed || !dateValidation.data) {
    res.status(400).json({
      error: "Invalid date format. Expected YYYY-MM-DD.",
      code: "INVALID_DATE_FORMAT",
      requestId,
    });
    return;
  }

  const result = defaultProductivityStore.deletePlan(dateValidation.data);
  if (!result.success) {
    handleStoreError(result, res, requestId, "PLAN_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    date: dateValidation.data,
    requestId,
  });
});

// ==========================================
// REMINDERS ROUTES
// ==========================================

/**
 * GET /api/productivity/reminders
 */
productivityRouter.get("/reminders", (_req: RequestWithId, res: Response) => {
  const reminders = defaultProductivityStore.getAllReminders();
  res.status(200).json({ reminders });
});

/**
 * POST /api/productivity/reminders
 */
productivityRouter.post("/reminders", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const body = (req.body ?? {}) as CreateReminderRequest;

  const result = defaultProductivityStore.createReminder(body);
  if (!result.success) {
    handleStoreError(result, res, requestId);
    return;
  }

  res.status(201).json({
    success: true,
    reminder: result.reminder,
    requestId,
  });
});

/**
 * GET /api/productivity/reminders/:id
 */
productivityRouter.get("/reminders/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid reminder ID format.",
      code: "INVALID_REMINDER_ID",
      requestId,
    });
    return;
  }

  const reminder = defaultProductivityStore.getReminderById(idValidation.data);
  if (!reminder) {
    res.status(404).json({
      error: "Reminder not found.",
      code: "REMINDER_NOT_FOUND",
      requestId,
    });
    return;
  }

  res.status(200).json({ reminder, requestId });
});

/**
 * PUT /api/productivity/reminders/:id
 */
productivityRouter.put("/reminders/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid reminder ID format.",
      code: "INVALID_REMINDER_ID",
      requestId,
    });
    return;
  }

  const body = (req.body ?? {}) as UpdateReminderRequest;
  const result = defaultProductivityStore.updateReminder(idValidation.data, body);

  if (!result.success) {
    handleStoreError(result, res, requestId, "REMINDER_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    reminder: result.reminder,
    requestId,
  });
});

/**
 * DELETE /api/productivity/reminders/:id
 */
productivityRouter.delete("/reminders/:id", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid reminder ID format.",
      code: "INVALID_REMINDER_ID",
      requestId,
    });
    return;
  }

  const result = defaultProductivityStore.deleteReminder(idValidation.data);
  if (!result.success) {
    handleStoreError(result, res, requestId, "REMINDER_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    id: idValidation.data,
    requestId,
  });
});

/**
 * POST /api/productivity/reminders/:id/dismiss
 */
productivityRouter.post("/reminders/:id/dismiss", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid reminder ID format.",
      code: "INVALID_REMINDER_ID",
      requestId,
    });
    return;
  }

  const result = defaultProductivityStore.dismissReminder(idValidation.data);
  if (!result.success) {
    handleStoreError(result, res, requestId, "REMINDER_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    reminder: result.reminder,
    requestId,
  });
});

/**
 * POST /api/productivity/reminders/:id/snooze
 */
productivityRouter.post("/reminders/:id/snooze", (req: RequestWithId, res: Response) => {
  const requestId = req.id ?? "unknown";
  const idValidation = validateId(req.params.id);

  if (!idValidation.allowed || !idValidation.data) {
    res.status(400).json({
      error: "Invalid reminder ID format.",
      code: "INVALID_REMINDER_ID",
      requestId,
    });
    return;
  }

  const minutes = typeof req.body?.minutes === "number" ? req.body.minutes : 15;
  const result = defaultProductivityStore.snoozeReminder(idValidation.data, minutes);

  if (!result.success) {
    handleStoreError(result, res, requestId, "REMINDER_NOT_FOUND");
    return;
  }

  res.status(200).json({
    success: true,
    reminder: result.reminder,
    requestId,
  });
});

/**
 * POST /api/productivity/reminders/check
 * Checks for due reminders in the active session and marks them 'triggered'.
 * Enforces trusted server clock authority; client-supplied timestamps are never evaluated.
 */
productivityRouter.post("/reminders/check", (_req: RequestWithId, res: Response) => {
  const requestId = _req.id ?? "unknown";

  const result = defaultProductivityStore.checkDueReminders();
  if (!result.success) {
    handleStoreError(result, res, requestId);
    return;
  }

  res.status(200).json({
    triggered: result.triggered,
    count: result.triggered.length,
    requestId,
  });
});
