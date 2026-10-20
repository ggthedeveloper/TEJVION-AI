import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import type {
  Task,
  CreateTaskRequest,
  UpdateTaskRequest,
  Note,
  CreateNoteRequest,
  UpdateNoteRequest,
  PlanEntry,
  SavePlanRequest,
  Reminder,
  CreateReminderRequest,
  UpdateReminderRequest,
  ProductivityConfig,
  ProductivityStateResponse,
  TaskStatus,
  TaskPriority,
} from "@tejvion/shared";
import {
  validateTaskInput,
  validateNoteInput,
  validatePlanInput,
  validateReminderInput,
} from "./sanitizer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultStorageDir = path.resolve(__dirname, "../../data");
const defaultStoragePath = path.join(defaultStorageDir, "productivity.json");

export interface ProductivityStoreOptions {
  storagePath?: string;
  inMemoryOnly?: boolean;
  maxTasks?: number;
  maxNotes?: number;
  maxReminders?: number;
  clock?: () => number;
}

export class ProductivityStore {
  private tasks: Task[] = [];
  private notes: Note[] = [];
  private plans: PlanEntry[] = [];
  private reminders: Reminder[] = [];

  private storagePath: string;
  private inMemoryOnly: boolean;
  private maxTasks: number;
  private maxNotes: number;
  private maxReminders: number;
  private clock: () => number;

  constructor(options: ProductivityStoreOptions = {}) {
    this.inMemoryOnly = options.inMemoryOnly ?? false;
    this.storagePath = options.storagePath ?? defaultStoragePath;
    this.maxTasks = options.maxTasks ?? 200;
    this.maxNotes = options.maxNotes ?? 100;
    this.maxReminders = options.maxReminders ?? 50;
    this.clock = options.clock ?? (() => Date.now());

    if (!this.inMemoryOnly) {
      this.loadFromDisk();
    }
  }

  // ==========================================
  // CLOCK INJECTION (Deterministic Testing & Server Authority)
  // ==========================================

  public setClock(clockFn: () => number): void {
    this.clock = clockFn;
  }

  public resetClock(): void {
    this.clock = () => Date.now();
  }

  public getNow(): number {
    return this.clock();
  }

  // ==========================================
  // CONFIG & STATE
  // ==========================================

  public getConfig(): ProductivityConfig {
    return {
      maxTasks: this.maxTasks,
      maxNotes: this.maxNotes,
      maxReminders: this.maxReminders,
      storageType: "local_file",
      storageLocation: "server/data/productivity.json",
    };
  }

  public getState(): ProductivityStateResponse {
    return {
      tasks: this.getAllTasks(),
      notes: this.getAllNotes(),
      plans: this.getAllPlans(),
      reminders: this.getAllReminders(),
      config: this.getConfig(),
    };
  }

  // ==========================================
  // TASKS CRUD
  // ==========================================

  public getAllTasks(filter?: {
    status?: TaskStatus;
    priority?: TaskPriority;
    search?: string;
  }): Task[] {
    let result = [...this.tasks];

    if (filter?.status) {
      result = result.filter((t) => t.status === filter.status);
    }
    if (filter?.priority) {
      result = result.filter((t) => t.priority === filter.priority);
    }
    if (filter?.search) {
      const q = filter.search.toLowerCase();
      result = result.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description && t.description.toLowerCase().includes(q)) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    }

    return result;
  }

  public getTaskById(id: string): Task | undefined {
    return this.tasks.find((t) => t.id === id);
  }

  public createTask(
    req: CreateTaskRequest
  ): { success: true; task: Task } | { success: false; error: string; code: string } {
    if (this.tasks.length >= this.maxTasks) {
      return {
        success: false,
        error: `Task capacity reached (maximum ${this.maxTasks} tasks).`,
        code: "TASK_CAPACITY_REACHED",
      };
    }

    const validation = validateTaskInput(req);
    if (!validation.allowed || !validation.data) {
      return {
        success: false,
        error: validation.reason ?? "Invalid task data.",
        code: "INVALID_TASK_DATA",
      };
    }

    const now = new Date(this.clock()).toISOString();
    const task: Task = {
      id: crypto.randomUUID(),
      title: validation.data.title,
      description: validation.data.description,
      status: validation.data.status,
      priority: validation.data.priority,
      dueDate: validation.data.dueDate,
      tags: validation.data.tags,
      createdAt: now,
      updatedAt: now,
    };

    const nextTasks = [task, ...this.tasks];
    const persistResult = this.persistState({
      tasks: nextTasks,
      notes: this.notes,
      plans: this.plans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, task };
  }

  public updateTask(
    id: string,
    req: UpdateTaskRequest
  ): { success: true; task: Task } | { success: false; error: string; code: string } {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) {
      return {
        success: false,
        error: "Task not found.",
        code: "TASK_NOT_FOUND",
      };
    }

    const validation = validateTaskInput({
      title: req.title ?? task.title,
      description: req.description !== undefined ? req.description : task.description,
      priority: req.priority ?? task.priority,
      status: req.status ?? task.status,
      dueDate: req.dueDate !== undefined ? req.dueDate : task.dueDate,
      tags: req.tags ?? task.tags,
    });

    if (!validation.allowed || !validation.data) {
      return {
        success: false,
        error: validation.reason ?? "Invalid task data.",
        code: "INVALID_TASK_DATA",
      };
    }

    const now = new Date(this.clock()).toISOString();
    const updatedTask: Task = {
      ...task,
      title: validation.data.title,
      description: validation.data.description,
      priority: validation.data.priority,
      status: validation.data.status,
      dueDate: validation.data.dueDate,
      tags: validation.data.tags,
      updatedAt: now,
      completedAt:
        validation.data.status === "completed"
          ? (task.completedAt ?? now)
          : undefined,
    };

    const nextTasks = this.tasks.map((t) => (t.id === id ? updatedTask : t));
    const persistResult = this.persistState({
      tasks: nextTasks,
      notes: this.notes,
      plans: this.plans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, task: updatedTask };
  }

  public deleteTask(
    id: string
  ): { success: true } | { success: false; error: string; code: string } {
    const exists = this.tasks.some((t) => t.id === id);
    if (!exists) {
      return {
        success: false,
        error: "Task not found.",
        code: "TASK_NOT_FOUND",
      };
    }

    const nextTasks = this.tasks.filter((t) => t.id !== id);
    const persistResult = this.persistState({
      tasks: nextTasks,
      notes: this.notes,
      plans: this.plans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true };
  }

  // ==========================================
  // NOTES CRUD
  // ==========================================

  public getAllNotes(search?: string): Note[] {
    let result = [...this.notes];

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    }

    return result;
  }

  public getNoteById(id: string): Note | undefined {
    return this.notes.find((n) => n.id === id);
  }

  public createNote(
    req: CreateNoteRequest
  ): { success: true; note: Note } | { success: false; error: string; code: string } {
    if (this.notes.length >= this.maxNotes) {
      return {
        success: false,
        error: `Note capacity reached (maximum ${this.maxNotes} notes).`,
        code: "NOTE_CAPACITY_REACHED",
      };
    }

    const validation = validateNoteInput(req);
    if (!validation.allowed || !validation.data) {
      return {
        success: false,
        error: validation.reason ?? "Invalid note data.",
        code: "INVALID_NOTE_DATA",
      };
    }

    const now = new Date(this.clock()).toISOString();
    const note: Note = {
      id: crypto.randomUUID(),
      title: validation.data.title,
      body: validation.data.body,
      tags: validation.data.tags,
      createdAt: now,
      updatedAt: now,
    };

    const nextNotes = [note, ...this.notes];
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: nextNotes,
      plans: this.plans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, note };
  }

  public updateNote(
    id: string,
    req: UpdateNoteRequest
  ): { success: true; note: Note } | { success: false; error: string; code: string } {
    const note = this.notes.find((n) => n.id === id);
    if (!note) {
      return {
        success: false,
        error: "Note not found.",
        code: "NOTE_NOT_FOUND",
      };
    }

    const validation = validateNoteInput({
      title: req.title ?? note.title,
      body: req.body ?? note.body,
      tags: req.tags ?? note.tags,
    });

    if (!validation.allowed || !validation.data) {
      return {
        success: false,
        error: validation.reason ?? "Invalid note data.",
        code: "INVALID_NOTE_DATA",
      };
    }

    const now = new Date(this.clock()).toISOString();
    const updatedNote: Note = {
      ...note,
      title: validation.data.title,
      body: validation.data.body,
      tags: validation.data.tags,
      updatedAt: now,
    };

    const nextNotes = this.notes.map((n) => (n.id === id ? updatedNote : n));
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: nextNotes,
      plans: this.plans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, note: updatedNote };
  }

  public deleteNote(
    id: string
  ): { success: true } | { success: false; error: string; code: string } {
    const exists = this.notes.some((n) => n.id === id);
    if (!exists) {
      return {
        success: false,
        error: "Note not found.",
        code: "NOTE_NOT_FOUND",
      };
    }

    const nextNotes = this.notes.filter((n) => n.id !== id);
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: nextNotes,
      plans: this.plans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true };
  }

  // ==========================================
  // DAILY PLANNING
  // ==========================================

  public getAllPlans(): PlanEntry[] {
    return [...this.plans].sort((a, b) => a.date.localeCompare(b.date));
  }

  public getPlanForDate(date: string): PlanEntry | undefined {
    return this.plans.find((p) => p.date === date);
  }

  public savePlan(
    req: SavePlanRequest
  ): { success: true; plan: PlanEntry } | { success: false; error: string; code: string } {
    const validation = validatePlanInput(req);
    if (!validation.allowed || !validation.data) {
      return {
        success: false,
        error: validation.reason ?? "Invalid plan data.",
        code: "INVALID_PLAN_DATA",
      };
    }

    const now = new Date(this.clock()).toISOString();
    const existing = this.plans.find((p) => p.date === validation.data!.date);
    const plan: PlanEntry = existing
      ? {
          ...existing,
          taskIds: validation.data.taskIds,
          notes: validation.data.notes,
          updatedAt: now,
        }
      : {
          id: crypto.randomUUID(),
          date: validation.data.date,
          taskIds: validation.data.taskIds,
          notes: validation.data.notes,
          updatedAt: now,
        };

    const nextPlans = existing
      ? this.plans.map((p) => (p.date === plan.date ? plan : p))
      : [...this.plans, plan];

    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: this.notes,
      plans: nextPlans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, plan };
  }

  public deletePlan(
    date: string
  ): { success: true } | { success: false; error: string; code: string } {
    const exists = this.plans.some((p) => p.date === date);
    if (!exists) {
      return {
        success: false,
        error: "Plan not found.",
        code: "PLAN_NOT_FOUND",
      };
    }

    const nextPlans = this.plans.filter((p) => p.date !== date);
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: this.notes,
      plans: nextPlans,
      reminders: this.reminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true };
  }

  // ==========================================
  // REMINDERS
  // ==========================================

  public getAllReminders(): Reminder[] {
    return [...this.reminders].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  public getReminderById(id: string): Reminder | undefined {
    return this.reminders.find((r) => r.id === id);
  }

  public createReminder(
    req: CreateReminderRequest
  ): { success: true; reminder: Reminder } | { success: false; error: string; code: string } {
    if (this.reminders.length >= this.maxReminders) {
      return {
        success: false,
        error: `Reminder capacity reached (maximum ${this.maxReminders} reminders).`,
        code: "REMINDER_CAPACITY_REACHED",
      };
    }

    const validation = validateReminderInput(req);
    if (!validation.allowed || !validation.data) {
      return {
        success: false,
        error: validation.reason ?? "Invalid reminder data.",
        code: "INVALID_REMINDER_DATA",
      };
    }

    const now = new Date(this.clock()).toISOString();
    const reminder: Reminder = {
      id: crypto.randomUUID(),
      title: validation.data.title,
      dueAt: validation.data.dueAt,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };

    const nextReminders = [...this.reminders, reminder];
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: this.notes,
      plans: this.plans,
      reminders: nextReminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, reminder };
  }

  public updateReminder(
    id: string,
    req: UpdateReminderRequest
  ): { success: true; reminder: Reminder } | { success: false; error: string; code: string } {
    const reminder = this.reminders.find((r) => r.id === id);
    if (!reminder) {
      return {
        success: false,
        error: "Reminder not found.",
        code: "REMINDER_NOT_FOUND",
      };
    }

    const validation = validateReminderInput({
      title: req.title ?? reminder.title,
      dueAt: req.dueAt ?? reminder.dueAt,
      status: req.status ?? reminder.status,
      snoozeMinutes: req.snoozeMinutes,
    });

    if (!validation.allowed || !validation.data) {
      return {
        success: false,
        error: validation.reason ?? "Invalid reminder data.",
        code: "INVALID_REMINDER_DATA",
      };
    }

    const now = new Date(this.clock()).toISOString();
    const updatedReminder: Reminder = {
      ...reminder,
      title: validation.data.title,
      updatedAt: now,
    };

    // Rescheduling detection: if dueAt is provided and different from current dueAt
    if (req.dueAt !== undefined && validation.data.dueAt !== reminder.dueAt) {
      const scheduledMs = new Date(validation.data.dueAt).getTime();
      // Server-side authority: enforce future schedule policy
      if (scheduledMs <= this.clock()) {
        return {
          success: false,
          error: "Rescheduled reminder time must be in the future.",
          code: "PAST_REMINDER_TIME",
        };
      }
      updatedReminder.dueAt = validation.data.dueAt;
      // Rescheduling resets trigger state to pending and clears any existing snooze
      updatedReminder.status = "pending";
      updatedReminder.snoozedUntil = undefined;
    } else {
      updatedReminder.dueAt = validation.data.dueAt;
      if (validation.data.status) {
        updatedReminder.status = validation.data.status;
      }
      if (validation.data.snoozeMinutes) {
        const snoozedMs = this.clock() + validation.data.snoozeMinutes * 60 * 1000;
        updatedReminder.snoozedUntil = new Date(snoozedMs).toISOString();
        updatedReminder.status = "snoozed";
      }
    }

    const nextReminders = this.reminders.map((r) => (r.id === id ? updatedReminder : r));
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: this.notes,
      plans: this.plans,
      reminders: nextReminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, reminder: updatedReminder };
  }

  public dismissReminder(
    id: string
  ): { success: true; reminder: Reminder } | { success: false; error: string; code: string } {
    const reminder = this.reminders.find((r) => r.id === id);
    if (!reminder) {
      return {
        success: false,
        error: "Reminder not found.",
        code: "REMINDER_NOT_FOUND",
      };
    }

    const updatedReminder: Reminder = {
      ...reminder,
      status: "dismissed",
      snoozedUntil: undefined,
      updatedAt: new Date(this.clock()).toISOString(),
    };

    const nextReminders = this.reminders.map((r) => (r.id === id ? updatedReminder : r));
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: this.notes,
      plans: this.plans,
      reminders: nextReminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, reminder: updatedReminder };
  }

  public snoozeReminder(
    id: string,
    minutes: number
  ): { success: true; reminder: Reminder } | { success: false; error: string; code: string } {
    const reminder = this.reminders.find((r) => r.id === id);
    if (!reminder) {
      return {
        success: false,
        error: "Reminder not found.",
        code: "REMINDER_NOT_FOUND",
      };
    }

    if (!Number.isInteger(minutes) || minutes <= 0 || minutes > 1440) {
      return {
        success: false,
        error: "Snooze duration must be an integer between 1 and 1440 minutes.",
        code: "INVALID_SNOOZE_DURATION",
      };
    }

    const snoozedMs = this.clock() + minutes * 60 * 1000;
    const updatedReminder: Reminder = {
      ...reminder,
      status: "snoozed",
      snoozedUntil: new Date(snoozedMs).toISOString(),
      updatedAt: new Date(this.clock()).toISOString(),
    };

    const nextReminders = this.reminders.map((r) => (r.id === id ? updatedReminder : r));
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: this.notes,
      plans: this.plans,
      reminders: nextReminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, reminder: updatedReminder };
  }

  public deleteReminder(
    id: string
  ): { success: true } | { success: false; error: string; code: string } {
    const exists = this.reminders.some((r) => r.id === id);
    if (!exists) {
      return {
        success: false,
        error: "Reminder not found.",
        code: "REMINDER_NOT_FOUND",
      };
    }

    const nextReminders = this.reminders.filter((r) => r.id !== id);
    const persistResult = this.persistState({
      tasks: this.tasks,
      notes: this.notes,
      plans: this.plans,
      reminders: nextReminders,
    });

    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true };
  }

  /**
   * Checks for due reminders in the active session and marks them 'triggered'.
   * Uses authoritative server clock (injectable for deterministic unit testing).
   * Handles duplicate prevention: once marked 'triggered', it won't trigger again unless snoozed/rescheduled.
   *
   * If persistence fails, does not publish candidate triggered state to memory and returns
   * a structured PERSISTENCE_ERROR failure so the caller/route never reports unpersisted triggers as successful.
   */
  public checkDueReminders():
    | { success: true; triggered: Reminder[] }
    | { success: false; error: string; code: string } {
    const now = this.clock();
    const triggered: Reminder[] = [];
    const nextReminders: Reminder[] = [];

    for (const reminder of this.reminders) {
      if (reminder.status === "pending") {
        const dueTime = new Date(reminder.dueAt).getTime();
        if (dueTime <= now) {
          const updated: Reminder = {
            ...reminder,
            status: "triggered",
            updatedAt: new Date(now).toISOString(),
          };
          triggered.push(updated);
          nextReminders.push(updated);
        } else {
          nextReminders.push(reminder);
        }
      } else if (reminder.status === "snoozed" && reminder.snoozedUntil) {
        const snoozeTime = new Date(reminder.snoozedUntil).getTime();
        if (snoozeTime <= now) {
          const updated: Reminder = {
            ...reminder,
            status: "triggered",
            snoozedUntil: undefined,
            updatedAt: new Date(now).toISOString(),
          };
          triggered.push(updated);
          nextReminders.push(updated);
        } else {
          nextReminders.push(reminder);
        }
      } else {
        nextReminders.push(reminder);
      }
    }

    if (triggered.length > 0) {
      const persistResult = this.persistState({
        tasks: this.tasks,
        notes: this.notes,
        plans: this.plans,
        reminders: nextReminders,
      });

      if (!persistResult.success) {
        return persistResult;
      }
    }

    return { success: true, triggered };
  }

  // ==========================================
  // RESET & PERSISTENCE
  // ==========================================

  public reset(): void {
    this.tasks = [];
    this.notes = [];
    this.plans = [];
    this.reminders = [];
    this.clock = () => Date.now();

    if (!this.inMemoryOnly && fs.existsSync(this.storagePath)) {
      try {
        fs.unlinkSync(this.storagePath);
      } catch {
        // ignore
      }
    }
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(this.storagePath)) {
        const raw = fs.readFileSync(this.storagePath, "utf8");
        const parsed = JSON.parse(raw);

        if (typeof parsed === "object" && parsed !== null) {
          if (Array.isArray(parsed.tasks)) {
            this.tasks = parsed.tasks.filter(
              (t: unknown) =>
                typeof t === "object" &&
                t !== null &&
                typeof (t as Task).id === "string" &&
                typeof (t as Task).title === "string"
            );
          }
          if (Array.isArray(parsed.notes)) {
            this.notes = parsed.notes.filter(
              (n: unknown) =>
                typeof n === "object" &&
                n !== null &&
                typeof (n as Note).id === "string" &&
                typeof (n as Note).title === "string"
            );
          }
          if (Array.isArray(parsed.plans)) {
            this.plans = parsed.plans.filter(
              (p: unknown) =>
                typeof p === "object" &&
                p !== null &&
                typeof (p as PlanEntry).date === "string" &&
                Array.isArray((p as PlanEntry).taskIds)
            );
          }
          if (Array.isArray(parsed.reminders)) {
            this.reminders = parsed.reminders.filter(
              (r: unknown) =>
                typeof r === "object" &&
                r !== null &&
                typeof (r as Reminder).id === "string" &&
                typeof (r as Reminder).title === "string"
            );
          }
        }
      }
    } catch {
      // Fail closed gracefully without crashing or overwriting corrupted file
      this.tasks = [];
      this.notes = [];
      this.plans = [];
      this.reminders = [];
    }
  }

  /**
   * Safe atomic persistence:
   * 1. Prepares payload from candidate next state.
   * 2. Writes to temporary file (.tmp).
   * 3. Renames temporary file to final target path.
   * 4. ONLY upon durable success is the in-memory state updated.
   * 5. If writing or renaming fails, cleans up ONLY the temporary file, preserves existing
   *    valid storage file untouched, and returns code 'PERSISTENCE_ERROR'.
   */
  private persistState(nextState: {
    tasks: Task[];
    notes: Note[];
    plans: PlanEntry[];
    reminders: Reminder[];
  }): { success: true } | { success: false; error: string; code: "PERSISTENCE_ERROR" } {
    if (this.inMemoryOnly) {
      this.tasks = nextState.tasks;
      this.notes = nextState.notes;
      this.plans = nextState.plans;
      this.reminders = nextState.reminders;
      return { success: true };
    }

    let tmpPath: string | null = null;
    try {
      const dir = path.dirname(this.storagePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const payload = JSON.stringify(
        {
          version: "1.0.0",
          updatedAt: new Date(this.clock()).toISOString(),
          tasks: nextState.tasks,
          notes: nextState.notes,
          plans: nextState.plans,
          reminders: nextState.reminders,
        },
        null,
        2
      );

      // Atomic file write: write to unique .tmp file then rename
      tmpPath = `${this.storagePath}.${crypto.randomUUID()}.tmp`;
      fs.writeFileSync(tmpPath, payload, "utf8");
      fs.renameSync(tmpPath, this.storagePath);

      // Durable write succeeded: publish state to in-memory store
      this.tasks = nextState.tasks;
      this.notes = nextState.notes;
      this.plans = nextState.plans;
      this.reminders = nextState.reminders;
      return { success: true };
    } catch {
      // Safely clean up only the temporary file created by this operation
      if (tmpPath) {
        try {
          if (fs.existsSync(tmpPath)) {
            fs.unlinkSync(tmpPath);
          }
        } catch {
          // Never throw from cleanup; never touch the existing valid storagePath
        }
      }

      // Do NOT mutate in-memory state; it remains consistent with the valid disk state
      return {
        success: false,
        error: "Failed to persist productivity data to storage.",
        code: "PERSISTENCE_ERROR",
      };
    }
  }
}

export const defaultProductivityStore = new ProductivityStore();
