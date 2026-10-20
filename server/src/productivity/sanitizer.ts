import type { TaskPriority, TaskStatus, ReminderStatus } from "@tejvion/shared";

export interface ValidationResult<T = unknown> {
  allowed: boolean;
  reason?: string;
  data?: T;
}

/**
 * Validates that an ID is a safe string without path traversal or control characters.
 */
export function validateId(id: unknown): ValidationResult<string> {
  if (typeof id !== "string") {
    return { allowed: false, reason: "ID must be a string." };
  }
  const trimmed = id.trim();
  if (trimmed.length === 0 || trimmed.length > 64) {
    return { allowed: false, reason: "Invalid ID length." };
  }
  if (trimmed.includes("\0") || trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..")) {
    return { allowed: false, reason: "Invalid characters in ID." };
  }
  return { allowed: true, data: trimmed };
}

/**
 * Validates a calendar date string in YYYY-MM-DD format with real calendar validity.
 */
export function validateDateString(date: unknown): ValidationResult<string> {
  if (typeof date !== "string") {
    return { allowed: false, reason: "Date must be a string in YYYY-MM-DD format." };
  }
  const trimmed = date.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { allowed: false, reason: "Date must match YYYY-MM-DD format." };
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);

  if (month < 1 || month > 12) {
    return { allowed: false, reason: "Invalid month in date." };
  }

  // Validate days in month (handling leap years)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) {
    return { allowed: false, reason: `Invalid day for month ${month}: must be between 1 and ${daysInMonth}.` };
  }

  return { allowed: true, data: trimmed };
}

/**
 * Validates an ISO 8601 timestamp string.
 */
export function validateTimestampString(timestamp: unknown): ValidationResult<string> {
  if (typeof timestamp !== "string") {
    return { allowed: false, reason: "Timestamp must be an ISO 8601 string." };
  }
  const trimmed = timestamp.trim();
  if (trimmed.length === 0 || trimmed.length > 50) {
    return { allowed: false, reason: "Invalid timestamp length." };
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return { allowed: false, reason: "Invalid timestamp format: must parse as valid ISO date." };
  }
  return { allowed: true, data: new Date(parsed).toISOString() };
}

/**
 * Validates and normalizes tags array.
 */
export function validateTags(tags: unknown): ValidationResult<string[]> {
  if (tags === undefined || tags === null) {
    return { allowed: true, data: [] };
  }
  if (!Array.isArray(tags)) {
    return { allowed: false, reason: "Tags must be an array of strings." };
  }
  if (tags.length > 10) {
    return { allowed: false, reason: "Maximum 10 tags allowed." };
  }

  const normalized: string[] = [];
  for (const tag of tags) {
    if (typeof tag !== "string") {
      return { allowed: false, reason: "All tags must be strings." };
    }
    const trimmed = tag.trim().toLowerCase();
    if (trimmed.length === 0) continue;
    if (trimmed.length > 50) {
      return { allowed: false, reason: "Each tag must be 50 characters or fewer." };
    }
    if (trimmed.includes("\0")) {
      return { allowed: false, reason: "Tags cannot contain null bytes." };
    }
    if (!normalized.includes(trimmed)) {
      normalized.push(trimmed);
    }
  }
  return { allowed: true, data: normalized };
}

/**
 * Sanitizes and validates task input fields.
 */
export function validateTaskInput(input: {
  title?: unknown;
  description?: unknown;
  priority?: unknown;
  status?: unknown;
  dueDate?: unknown;
  tags?: unknown;
}): ValidationResult<{
  title: string;
  description?: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: string;
  tags: string[];
}> {
  // Title (required)
  if (typeof input.title !== "string") {
    return { allowed: false, reason: "Task title must be a non-empty string." };
  }
  const title = input.title.trim();
  if (title.length === 0) {
    return { allowed: false, reason: "Task title cannot be empty." };
  }
  if (title.length > 200) {
    return { allowed: false, reason: "Task title cannot exceed 200 characters." };
  }
  if (title.includes("\0")) {
    return { allowed: false, reason: "Task title cannot contain null bytes." };
  }

  // Description (optional)
  let description: string | undefined;
  if (input.description !== undefined && input.description !== null) {
    if (typeof input.description !== "string") {
      return { allowed: false, reason: "Task description must be a string." };
    }
    const descTrimmed = input.description.trim();
    if (descTrimmed.length > 1000) {
      return { allowed: false, reason: "Task description cannot exceed 1000 characters." };
    }
    if (descTrimmed.includes("\0")) {
      return { allowed: false, reason: "Task description cannot contain null bytes." };
    }
    description = descTrimmed.length > 0 ? descTrimmed : undefined;
  }

  // Priority (optional, defaults to "medium")
  let priority: TaskPriority = "medium";
  if (input.priority !== undefined && input.priority !== null) {
    if (input.priority === "low" || input.priority === "medium" || input.priority === "high") {
      priority = input.priority;
    } else {
      return { allowed: false, reason: "Invalid priority: must be 'low', 'medium', or 'high'." };
    }
  }

  // Status (optional, defaults to "open")
  let status: TaskStatus = "open";
  if (input.status !== undefined && input.status !== null) {
    if (input.status === "open" || input.status === "completed") {
      status = input.status;
    } else {
      return { allowed: false, reason: "Invalid status: must be 'open' or 'completed'." };
    }
  }

  // Due Date (optional)
  let dueDate: string | undefined;
  if (input.dueDate !== undefined && input.dueDate !== null && input.dueDate !== "") {
    if (typeof input.dueDate !== "string") {
      return { allowed: false, reason: "Due date must be a valid date string." };
    }
    const dueTrimmed = input.dueDate.trim();
    // Allow either YYYY-MM-DD or ISO timestamp
    const dateVal = validateDateString(dueTrimmed);
    if (dateVal.allowed && dateVal.data) {
      dueDate = dateVal.data;
    } else {
      const tsVal = validateTimestampString(dueTrimmed);
      if (tsVal.allowed && tsVal.data) {
        dueDate = tsVal.data;
      } else {
        return { allowed: false, reason: "Invalid due date format. Must be YYYY-MM-DD or ISO 8601 timestamp." };
      }
    }
  }

  // Tags
  const tagsResult = validateTags(input.tags);
  if (!tagsResult.allowed || !tagsResult.data) {
    return { allowed: false, reason: tagsResult.reason };
  }

  return {
    allowed: true,
    data: {
      title,
      description,
      priority,
      status,
      dueDate,
      tags: tagsResult.data,
    },
  };
}

/**
 * Sanitizes and validates note input fields.
 */
export function validateNoteInput(input: {
  title?: unknown;
  body?: unknown;
  tags?: unknown;
}): ValidationResult<{
  title: string;
  body: string;
  tags: string[];
}> {
  // Title (required)
  if (typeof input.title !== "string") {
    return { allowed: false, reason: "Note title must be a non-empty string." };
  }
  const title = input.title.trim();
  if (title.length === 0) {
    return { allowed: false, reason: "Note title cannot be empty." };
  }
  if (title.length > 200) {
    return { allowed: false, reason: "Note title cannot exceed 200 characters." };
  }
  if (title.includes("\0")) {
    return { allowed: false, reason: "Note title cannot contain null bytes." };
  }

  // Body (required)
  if (typeof input.body !== "string") {
    return { allowed: false, reason: "Note body must be a non-empty string." };
  }
  const body = input.body.trim();
  if (body.length === 0) {
    return { allowed: false, reason: "Note body cannot be empty." };
  }
  if (body.length > 5000) {
    return { allowed: false, reason: "Note body cannot exceed 5000 characters." };
  }
  if (body.includes("\0")) {
    return { allowed: false, reason: "Note body cannot contain null bytes." };
  }

  // Tags
  const tagsResult = validateTags(input.tags);
  if (!tagsResult.allowed || !tagsResult.data) {
    return { allowed: false, reason: tagsResult.reason };
  }

  return {
    allowed: true,
    data: {
      title,
      body,
      tags: tagsResult.data,
    },
  };
}

/**
 * Sanitizes and validates daily plan input.
 */
export function validatePlanInput(input: {
  date?: unknown;
  taskIds?: unknown;
  notes?: unknown;
}): ValidationResult<{
  date: string;
  taskIds: string[];
  notes?: string;
}> {
  const dateResult = validateDateString(input.date);
  if (!dateResult.allowed || !dateResult.data) {
    return { allowed: false, reason: dateResult.reason };
  }

  if (!Array.isArray(input.taskIds)) {
    return { allowed: false, reason: "taskIds must be an array of task ID strings." };
  }

  const validTaskIds: string[] = [];
  for (const tid of input.taskIds) {
    const idRes = validateId(tid);
    if (!idRes.allowed || !idRes.data) {
      return { allowed: false, reason: `Invalid task ID in plan: ${idRes.reason}` };
    }
    if (!validTaskIds.includes(idRes.data)) {
      validTaskIds.push(idRes.data);
    }
  }

  let notes: string | undefined;
  if (input.notes !== undefined && input.notes !== null) {
    if (typeof input.notes !== "string") {
      return { allowed: false, reason: "Plan notes must be a string." };
    }
    const trimmed = input.notes.trim();
    if (trimmed.length > 500) {
      return { allowed: false, reason: "Plan notes cannot exceed 500 characters." };
    }
    if (trimmed.includes("\0")) {
      return { allowed: false, reason: "Plan notes cannot contain null bytes." };
    }
    notes = trimmed.length > 0 ? trimmed : undefined;
  }

  return {
    allowed: true,
    data: {
      date: dateResult.data,
      taskIds: validTaskIds,
      notes,
    },
  };
}

/**
 * Sanitizes and validates reminder input fields.
 */
export function validateReminderInput(input: {
  title?: unknown;
  dueAt?: unknown;
  status?: unknown;
  snoozeMinutes?: unknown;
}): ValidationResult<{
  title: string;
  dueAt: string;
  status?: ReminderStatus;
  snoozeMinutes?: number;
}> {
  if (typeof input.title !== "string") {
    return { allowed: false, reason: "Reminder title must be a non-empty string." };
  }
  const title = input.title.trim();
  if (title.length === 0) {
    return { allowed: false, reason: "Reminder title cannot be empty." };
  }
  if (title.length > 200) {
    return { allowed: false, reason: "Reminder title cannot exceed 200 characters." };
  }
  if (title.includes("\0")) {
    return { allowed: false, reason: "Reminder title cannot contain null bytes." };
  }

  const dueRes = validateTimestampString(input.dueAt);
  if (!dueRes.allowed || !dueRes.data) {
    return { allowed: false, reason: dueRes.reason };
  }

  let status: ReminderStatus | undefined;
  if (input.status !== undefined && input.status !== null) {
    if (
      input.status === "pending" ||
      input.status === "triggered" ||
      input.status === "dismissed" ||
      input.status === "snoozed"
    ) {
      status = input.status;
    } else {
      return { allowed: false, reason: "Invalid reminder status." };
    }
  }

  let snoozeMinutes: number | undefined;
  if (input.snoozeMinutes !== undefined && input.snoozeMinutes !== null) {
    if (typeof input.snoozeMinutes !== "number" || !Number.isInteger(input.snoozeMinutes) || input.snoozeMinutes <= 0 || input.snoozeMinutes > 1440) {
      return { allowed: false, reason: "snoozeMinutes must be an integer between 1 and 1440 (24 hours)." };
    }
    snoozeMinutes = input.snoozeMinutes;
  }

  return {
    allowed: true,
    data: {
      title,
      dueAt: dueRes.data,
      status,
      snoozeMinutes,
    },
  };
}
