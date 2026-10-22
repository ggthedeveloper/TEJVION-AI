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
 * Strict regex for extended ISO 8601 timestamps:
 * Requires YYYY-MM-DDTHH:mm:ss, optional fractional seconds (.sss),
 * and required timezone designator (Z/z or [+-]HH:mm or [+-]HHmm or [+-]HH).
 */
const ISO_8601_TIMESTAMP_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(?:([Zz])|([+-])(\d{2})(?::?(\d{2}))?)$/;

function getDaysInCalendarMonth(year: number, month: number): number {
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  switch (month) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 2:
      return isLeap ? 29 : 28;
    default:
      return 0;
  }
}

/**
 * Validates an ISO 8601 timestamp string with strict format, calendar, time, and timezone checks.
 * Normalizes to canonical ISO 8601 UTC representation (e.g. 2026-10-20T14:30:00.000Z).
 */
export function validateTimestampString(timestamp: unknown): ValidationResult<string> {
  if (typeof timestamp !== "string") {
    return { allowed: false, reason: "Timestamp must be an ISO 8601 string." };
  }
  const trimmed = timestamp.trim();
  if (trimmed.length === 0 || trimmed.length > 50) {
    return { allowed: false, reason: "Invalid timestamp length." };
  }

  const match = ISO_8601_TIMESTAMP_REGEX.exec(trimmed);
  if (!match) {
    return {
      allowed: false,
      reason:
        "Timestamp must strictly match ISO 8601 format with timezone (e.g., YYYY-MM-DDTHH:mm:ssZ or YYYY-MM-DDTHH:mm:ss+HH:mm). Ambiguous dates and local timestamps are not permitted.",
    };
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = parseInt(match[6], 10);
  const fracStr = match[7];
  const isUtcZ = Boolean(match[8]);
  const offsetSign = match[9];
  const offsetHourStr = match[10];
  const offsetMinStr = match[11];

  // Calendar validation
  if (year < 1000 || year > 9999) {
    return { allowed: false, reason: "Invalid year: must be a 4-digit year." };
  }
  if (month < 1 || month > 12) {
    return { allowed: false, reason: "Invalid month in timestamp: must be between 01 and 12." };
  }

  const daysInMonth = getDaysInCalendarMonth(year, month);
  if (day < 1 || day > daysInMonth) {
    return {
      allowed: false,
      reason: `Invalid day ${day} for month ${month} in year ${year}: must be between 01 and ${daysInMonth}.`,
    };
  }

  // Time component validation
  if (hour < 0 || hour > 23) {
    return { allowed: false, reason: "Invalid hour in timestamp: must be between 00 and 23." };
  }
  if (minute < 0 || minute > 59) {
    return { allowed: false, reason: "Invalid minute in timestamp: must be between 00 and 59." };
  }
  if (second < 0 || second > 59) {
    return { allowed: false, reason: "Invalid second in timestamp: must be between 00 and 59." };
  }

  // Timezone offset validation
  let offsetMs = 0;
  if (!isUtcZ) {
    const offsetHour = parseInt(offsetHourStr, 10);
    const offsetMin = offsetMinStr !== undefined ? parseInt(offsetMinStr, 10) : 0;

    if (offsetHour < 0 || offsetHour > 23) {
      return { allowed: false, reason: "Invalid timezone offset hour: must be between 00 and 23." };
    }
    if (offsetMin < 0 || offsetMin > 59) {
      return { allowed: false, reason: "Invalid timezone offset minute: must be between 00 and 59." };
    }
    // Standard UTC offsets range between -12:00 and +14:00. Reject offsets outside this range.
    const totalOffsetMinutes = offsetHour * 60 + offsetMin;
    if (offsetSign === "+") {
      if (totalOffsetMinutes > 14 * 60) {
        return { allowed: false, reason: "Invalid timezone offset: exceeds maximum UTC offset (+14:00)." };
      }
    } else if (offsetSign === "-") {
      if (totalOffsetMinutes > 12 * 60) {
        return { allowed: false, reason: "Invalid timezone offset: exceeds minimum UTC offset (-12:00)." };
      }
    }

    offsetMs = totalOffsetMinutes * 60 * 1000 * (offsetSign === "-" ? -1 : 1);
  }

  const ms = fracStr ? Math.round(parseFloat(`0.${fracStr}`) * 1000) : 0;
  const utcEpochMs = Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMs;
  const dateObj = new Date(utcEpochMs);
  if (Number.isNaN(dateObj.getTime())) {
    return { allowed: false, reason: "Invalid timestamp: failed to evaluate to a valid calendar date." };
  }

  return { allowed: true, data: dateObj.toISOString() };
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
