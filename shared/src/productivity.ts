/**
 * TEJVION Daily Productivity Types (Phase 5 Architecture)
 * Tasks, Notes, Daily Planning, and User-Controlled Reminders
 */

export type TaskStatus = "open" | "completed";
export type TaskPriority = "low" | "medium" | "high";

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate?: string; // "YYYY-MM-DD" or ISO string
  tags: string[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface CreateTaskRequest {
  title: string;
  description?: string;
  priority?: TaskPriority;
  dueDate?: string;
  tags?: string[];
}

export interface UpdateTaskRequest {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  tags?: string[];
}

export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteRequest {
  title: string;
  body: string;
  tags?: string[];
}

export interface UpdateNoteRequest {
  title?: string;
  body?: string;
  tags?: string[];
}

export interface PlanEntry {
  id: string;
  date: string; // "YYYY-MM-DD"
  taskIds: string[]; // Ordered list of task IDs for this date
  notes?: string;
  updatedAt: string;
}

export interface SavePlanRequest {
  date: string; // "YYYY-MM-DD"
  taskIds: string[];
  notes?: string;
}

export type ReminderStatus = "pending" | "triggered" | "dismissed" | "snoozed";

export interface Reminder {
  id: string;
  title: string;
  dueAt: string; // ISO 8601 timestamp
  status: ReminderStatus;
  snoozedUntil?: string; // ISO 8601 timestamp
  createdAt: string;
  updatedAt: string;
}

export interface CreateReminderRequest {
  title: string;
  dueAt: string;
}

export interface UpdateReminderRequest {
  title?: string;
  dueAt?: string;
  status?: ReminderStatus;
  snoozeMinutes?: number;
}

export interface ProductivityConfig {
  maxTasks: number;
  maxNotes: number;
  maxReminders: number;
  storageType: "local_file";
  storageLocation: string;
}

export interface ProductivityStateResponse {
  tasks: Task[];
  notes: Note[];
  plans: PlanEntry[];
  reminders: Reminder[];
  config: ProductivityConfig;
}
