import React, { useState, useEffect, useCallback } from "react";
import type {
  Task,
  Note,
  PlanEntry,
  Reminder,
  ProductivityConfig,
  TaskPriority,
  TaskStatus,
} from "@tejvion/shared";
import {
  fetchProductivityState,
  createTask,
  updateTask,
  deleteTask,
  createNote,
  updateNote,
  deleteNote,
  savePlan,
  deletePlan,
  createReminder,
  updateReminder,
  dismissReminder,
  snoozeReminder,
  deleteReminder,
  checkDueReminders,
} from "../api.js";

type ProductivityTab = "tasks" | "notes" | "plans" | "reminders";

function toLocalDatetimeInput(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  } catch {
    return "";
  }
}

export function ProductivityHub() {
  const [activeTab, setActiveTab] = useState<ProductivityTab>("tasks");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [plans, setPlans] = useState<PlanEntry[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [config, setConfig] = useState<ProductivityConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<{
    text: string;
    type: "success" | "error" | "info";
  } | null>(null);

  // Notification state
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      return Notification.permission;
    }
    return "default";
  });

  // Task form state
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("medium");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskFilterStatus, setTaskFilterStatus] = useState<"all" | TaskStatus>("all");
  const [taskSearch, setTaskSearch] = useState("");
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState("");
  const [editTaskDescription, setEditTaskDescription] = useState("");
  const [editTaskPriority, setEditTaskPriority] = useState<TaskPriority>("medium");
  const [editTaskDueDate, setEditTaskDueDate] = useState("");

  // Note form state
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [noteSearch, setNoteSearch] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editNoteTitle, setEditNoteTitle] = useState("");
  const [editNoteBody, setEditNoteBody] = useState("");

  // Plan form state
  const getTodayDateString = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };
  const [selectedPlanDate, setSelectedPlanDate] = useState<string>(getTodayDateString);
  const [planNotes, setPlanNotes] = useState("");

  // Reminder form state
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderDueAt, setReminderDueAt] = useState("");

  // Reminder edit / rescheduling state
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [editReminderTitle, setEditReminderTitle] = useState("");
  const [editReminderDueAt, setEditReminderDueAt] = useState("");

  // Confirmation dialogs
  const [confirmDeleteTask, setConfirmDeleteTask] = useState<string | null>(null);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const state = await fetchProductivityState();
      setTasks(state.tasks);
      setNotes(state.notes);
      setPlans(state.plans);
      setReminders(state.reminders);
      setConfig(state.config);

      // Populate plan notes for selected date if exists
      const currentPlan = state.plans.find((p) => p.date === selectedPlanDate);
      if (currentPlan) {
        setPlanNotes(currentPlan.notes || "");
      }
    } catch (err) {
      console.error("Failed to load productivity data:", err);
      setFeedback({
        text: "Could not load productivity data from server.",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [selectedPlanDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Periodic in-app reminder checker (runs every 10 seconds while app is open)
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const result = await checkDueReminders();
        if (result.count > 0) {
          // Update local reminders state
          setReminders((prev) =>
            prev.map((r) => {
              const matched = result.triggered.find((t) => t.id === r.id);
              return matched ? matched : r;
            })
          );

          // If browser notification permitted, fire for each triggered reminder
          if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
            for (const r of result.triggered) {
              try {
                new Notification("TEJVION Reminder", {
                  body: r.title,
                  icon: "/favicon.ico",
                });
              } catch {
                // Ignore notification construction errors in unsupported environments
              }
            }
          }

          setFeedback({
            text: `Reminder Alert: "${result.triggered.map((r) => r.title).join('", "')}"`,
            type: "info",
          });
        }
      } catch {
        // Silently catch background poll failures
      }
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  const handleRequestNotificationPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setFeedback({
        text: "Browser notifications are not supported in this browser.",
        type: "info",
      });
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === "granted") {
        setFeedback({
          text: "Browser notifications enabled for active sessions.",
          type: "success",
        });
      } else if (permission === "denied") {
        setFeedback({
          text: "Browser notifications were blocked in browser settings. In-app alerts remain active while TEJVION is open.",
          type: "info",
        });
      }
    } catch {
      setFeedback({
        text: "Could not request notification permissions.",
        type: "error",
      });
    }
  };

  // ==========================================
  // TASK HANDLERS
  // ==========================================

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;

    setFeedback(null);
    try {
      const res = await createTask({
        title: taskTitle.trim(),
        description: taskDescription.trim() || undefined,
        priority: taskPriority,
        dueDate: taskDueDate.trim() || undefined,
      });
      setTasks((prev) => [res.task, ...prev]);
      setTaskTitle("");
      setTaskDescription("");
      setTaskDueDate("");
      setFeedback({ text: "Task created successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to create task.",
        type: "error",
      });
    }
  };

  const handleToggleTaskStatus = async (task: Task) => {
    setFeedback(null);
    const nextStatus: TaskStatus = task.status === "open" ? "completed" : "open";
    try {
      const res = await updateTask(task.id, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
      setFeedback({
        text: nextStatus === "completed" ? "Task marked complete." : "Task reopened.",
        type: "info",
      });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to update task status.",
        type: "error",
      });
    }
  };

  const handleSaveEditTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTaskId || !editTaskTitle.trim()) return;

    setFeedback(null);
    try {
      const res = await updateTask(editingTaskId, {
        title: editTaskTitle.trim(),
        description: editTaskDescription.trim() || undefined,
        priority: editTaskPriority,
        dueDate: editTaskDueDate.trim() || null,
      });
      setTasks((prev) => prev.map((t) => (t.id === editingTaskId ? res.task : t)));
      setEditingTaskId(null);
      setFeedback({ text: "Task updated successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to update task.",
        type: "error",
      });
    }
  };

  const handleDeleteTask = async (id: string) => {
    setFeedback(null);
    try {
      await deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
      setConfirmDeleteTask(null);
      setFeedback({ text: "Task deleted successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to delete task.",
        type: "error",
      });
    }
  };

  // ==========================================
  // NOTE HANDLERS
  // ==========================================

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteBody.trim()) return;

    setFeedback(null);
    try {
      const res = await createNote({
        title: noteTitle.trim(),
        body: noteBody.trim(),
      });
      setNotes((prev) => [res.note, ...prev]);
      setNoteTitle("");
      setNoteBody("");
      setFeedback({ text: "Note saved successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to save note.",
        type: "error",
      });
    }
  };

  const handleSaveEditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNoteId || !editNoteTitle.trim() || !editNoteBody.trim()) return;

    setFeedback(null);
    try {
      const res = await updateNote(editingNoteId, {
        title: editNoteTitle.trim(),
        body: editNoteBody.trim(),
      });
      setNotes((prev) => prev.map((n) => (n.id === editingNoteId ? res.note : n)));
      setEditingNoteId(null);
      setFeedback({ text: "Note updated successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to update note.",
        type: "error",
      });
    }
  };

  const handleDeleteNote = async (id: string) => {
    setFeedback(null);
    try {
      await deleteNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      setConfirmDeleteNote(null);
      setFeedback({ text: "Note deleted successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to delete note.",
        type: "error",
      });
    }
  };

  // ==========================================
  // PLAN HANDLERS
  // ==========================================

  const activePlanForSelectedDate = plans.find((p) => p.date === selectedPlanDate);
  const plannedTaskIdsForDate = activePlanForSelectedDate?.taskIds || [];

  const handleToggleTaskInPlan = async (taskId: string) => {
    setFeedback(null);
    const isIncluded = plannedTaskIdsForDate.includes(taskId);
    const nextTaskIds = isIncluded
      ? plannedTaskIdsForDate.filter((id) => id !== taskId)
      : [...plannedTaskIdsForDate, taskId];

    try {
      const res = await savePlan({
        date: selectedPlanDate,
        taskIds: nextTaskIds,
        notes: planNotes.trim() || undefined,
      });
      setPlans((prev) => {
        const filtered = prev.filter((p) => p.date !== selectedPlanDate);
        return [...filtered, res.plan];
      });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to update plan.",
        type: "error",
      });
    }
  };

  const handleMovePlanTaskOrder = async (taskId: string, direction: "up" | "down") => {
    const idx = plannedTaskIdsForDate.indexOf(taskId);
    if (idx === -1) return;

    const nextTaskIds = [...plannedTaskIdsForDate];
    if (direction === "up" && idx > 0) {
      [nextTaskIds[idx - 1], nextTaskIds[idx]] = [nextTaskIds[idx], nextTaskIds[idx - 1]];
    } else if (direction === "down" && idx < nextTaskIds.length - 1) {
      [nextTaskIds[idx + 1], nextTaskIds[idx]] = [nextTaskIds[idx], nextTaskIds[idx + 1]];
    } else {
      return;
    }

    try {
      const res = await savePlan({
        date: selectedPlanDate,
        taskIds: nextTaskIds,
        notes: planNotes.trim() || undefined,
      });
      setPlans((prev) => {
        const filtered = prev.filter((p) => p.date !== selectedPlanDate);
        return [...filtered, res.plan];
      });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to reorder plan tasks.",
        type: "error",
      });
    }
  };

  const handleSavePlanNotes = async () => {
    setFeedback(null);
    try {
      const res = await savePlan({
        date: selectedPlanDate,
        taskIds: plannedTaskIdsForDate,
        notes: planNotes.trim() || undefined,
      });
      setPlans((prev) => {
        const filtered = prev.filter((p) => p.date !== selectedPlanDate);
        return [...filtered, res.plan];
      });
      setFeedback({ text: "Day focus note saved.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to save plan notes.",
        type: "error",
      });
    }
  };

  const handleClearPlanForDate = async () => {
    setFeedback(null);
    try {
      await deletePlan(selectedPlanDate);
      setPlans((prev) => prev.filter((p) => p.date !== selectedPlanDate));
      setPlanNotes("");
      setFeedback({ text: `Plan for ${selectedPlanDate} cleared.`, type: "info" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to clear plan.",
        type: "error",
      });
    }
  };

  // ==========================================
  // REMINDER HANDLERS
  // ==========================================

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reminderTitle.trim() || !reminderDueAt.trim()) return;

    setFeedback(null);
    try {
      const isoDueAt = new Date(reminderDueAt).toISOString();
      const res = await createReminder({
        title: reminderTitle.trim(),
        dueAt: isoDueAt,
      });
      setReminders((prev) => [...prev, res.reminder]);
      setReminderTitle("");
      setReminderDueAt("");
      setFeedback({ text: "Reminder scheduled successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to schedule reminder.",
        type: "error",
      });
    }
  };

  const handleDismissReminder = async (id: string) => {
    setFeedback(null);
    try {
      const res = await dismissReminder(id);
      setReminders((prev) => prev.map((r) => (r.id === id ? res.reminder : r)));
      setFeedback({ text: "Reminder dismissed.", type: "info" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to dismiss reminder.",
        type: "error",
      });
    }
  };

  const handleSnoozeReminder = async (id: string, minutes: number) => {
    setFeedback(null);
    try {
      const res = await snoozeReminder(id, minutes);
      setReminders((prev) => prev.map((r) => (r.id === id ? res.reminder : r)));
      setFeedback({ text: `Reminder snoozed for ${minutes} minutes.`, type: "info" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to snooze reminder.",
        type: "error",
      });
    }
  };

  const handleDeleteReminder = async (id: string) => {
    setFeedback(null);
    try {
      await deleteReminder(id);
      setReminders((prev) => prev.filter((r) => r.id !== id));
      setFeedback({ text: "Reminder deleted.", type: "info" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to delete reminder.",
        type: "error",
      });
    }
  };

  const handleStartEditReminder = (reminder: Reminder) => {
    setEditingReminderId(reminder.id);
    setEditReminderTitle(reminder.title);
    setEditReminderDueAt(toLocalDatetimeInput(reminder.dueAt));
    setFeedback(null);
  };

  const handleCancelEditReminder = () => {
    setEditingReminderId(null);
    setEditReminderTitle("");
    setEditReminderDueAt("");
  };

  const handleSaveEditReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReminderId || !editReminderTitle.trim() || !editReminderDueAt.trim()) return;

    setFeedback(null);

    // Client-side validation: ensure future date/time
    const targetMs = new Date(editReminderDueAt).getTime();
    if (isNaN(targetMs)) {
      setFeedback({
        text: "Please enter a valid scheduled date and time.",
        type: "error",
      });
      return;
    }

    if (targetMs <= Date.now()) {
      setFeedback({
        text: "Rescheduled reminder time must be in the future.",
        type: "error",
      });
      return;
    }

    try {
      const isoDueAt = new Date(editReminderDueAt).toISOString();
      const res = await updateReminder(editingReminderId, {
        title: editReminderTitle.trim(),
        dueAt: isoDueAt,
      });

      setReminders((prev) =>
        prev.map((r) => (r.id === editingReminderId ? res.reminder : r))
      );
      setEditingReminderId(null);
      setEditReminderTitle("");
      setEditReminderDueAt("");
      setFeedback({ text: "Reminder rescheduled successfully.", type: "success" });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : "Failed to reschedule reminder.",
        type: "error",
      });
    }
  };

  // Filtered lists
  const filteredTasks = tasks.filter((t) => {
    if (taskFilterStatus !== "all" && t.status !== taskFilterStatus) return false;
    if (taskSearch.trim()) {
      const q = taskSearch.toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description && t.description.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const filteredNotes = notes.filter((n) => {
    if (noteSearch.trim()) {
      const q = noteSearch.toLowerCase();
      return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <section className="card-section productivity-section" aria-labelledby="productivity-heading">
      <div className="section-header-flex">
        <div>
          <h3 id="productivity-heading" className="section-heading">
            Daily Productivity Workspace
          </h3>
          <p className="section-desc">
            Local tasks, notes, day planning, and user-controlled reminders.
            Zero cloud transmission; records remain strictly separate from personalization memories.
          </p>
        </div>
        <div className="productivity-storage-badge" title="Local storage file">
          <span className="status-dot status-dot-active" aria-hidden="true" />
          <span>{config?.storageLocation ?? "server/data/productivity.json"}</span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="productivity-nav-tabs" role="tablist" aria-label="Productivity Workspace Sections">
        <button
          type="button"
          role="tab"
          id="tab-tasks"
          aria-selected={activeTab === "tasks"}
          aria-controls="panel-tasks"
          className={`productivity-tab-btn ${activeTab === "tasks" ? "active" : ""}`}
          onClick={() => setActiveTab("tasks")}
        >
          Tasks ({tasks.filter((t) => t.status === "open").length})
        </button>
        <button
          type="button"
          role="tab"
          id="tab-notes"
          aria-selected={activeTab === "notes"}
          aria-controls="panel-notes"
          className={`productivity-tab-btn ${activeTab === "notes" ? "active" : ""}`}
          onClick={() => setActiveTab("notes")}
        >
          Notes ({notes.length})
        </button>
        <button
          type="button"
          role="tab"
          id="tab-plans"
          aria-selected={activeTab === "plans"}
          aria-controls="panel-plans"
          className={`productivity-tab-btn ${activeTab === "plans" ? "active" : ""}`}
          onClick={() => setActiveTab("plans")}
        >
          Daily Plan
        </button>
        <button
          type="button"
          role="tab"
          id="tab-reminders"
          aria-selected={activeTab === "reminders"}
          aria-controls="panel-reminders"
          className={`productivity-tab-btn ${activeTab === "reminders" ? "active" : ""}`}
          onClick={() => setActiveTab("reminders")}
        >
          Reminders ({reminders.filter((r) => r.status === "pending" || r.status === "snoozed").length})
        </button>
      </div>

      {/* Feedback status banner */}
      {feedback && (
        <div
          className={`feedback-banner feedback-${feedback.type}`}
          role="status"
          aria-live="polite"
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <p className="empty-state">Loading productivity workspace...</p>
      ) : (
        <>
          {/* ========================================================= */}
          {/* TAB 1: TASKS */}
          {/* ========================================================= */}
          {activeTab === "tasks" && (
            <div id="panel-tasks" role="tabpanel" aria-labelledby="tab-tasks" className="productivity-tab-content">
              {/* Task Add Card */}
              <div className="productivity-form-card">
                <h4 className="card-subheading">Create a Task</h4>
                <form onSubmit={handleCreateTask} className="task-form">
                  <div className="form-group">
                    <label htmlFor="task-title-input" className="form-label">
                      Title ({200 - taskTitle.length} chars left):
                    </label>
                    <input
                      id="task-title-input"
                      type="text"
                      className="form-input"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="e.g., Review project requirements and verify sandbox limits"
                      maxLength={200}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="task-desc-input" className="form-label">
                      Description (optional, {1000 - taskDescription.length} chars left):
                    </label>
                    <textarea
                      id="task-desc-input"
                      className="form-textarea"
                      value={taskDescription}
                      onChange={(e) => setTaskDescription(e.target.value)}
                      placeholder="Additional details or context..."
                      maxLength={1000}
                      rows={2}
                    />
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="task-priority-select" className="form-label">
                        Priority:
                      </label>
                      <select
                        id="task-priority-select"
                        className="form-select"
                        value={taskPriority}
                        onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label htmlFor="task-due-date" className="form-label">
                        Due Date (optional):
                      </label>
                      <input
                        id="task-due-date"
                        type="date"
                        className="form-input"
                        value={taskDueDate}
                        onChange={(e) => setTaskDueDate(e.target.value)}
                      />
                    </div>

                    <button type="submit" className="btn btn-primary form-submit-btn">
                      Add Task
                    </button>
                  </div>
                </form>
              </div>

              {/* Task Filters & Search */}
              <div className="productivity-filter-bar">
                <div className="filter-buttons" role="group" aria-label="Task status filter">
                  <button
                    type="button"
                    className={`btn-sm btn-filter ${taskFilterStatus === "all" ? "active" : ""}`}
                    onClick={() => setTaskFilterStatus("all")}
                  >
                    All ({tasks.length})
                  </button>
                  <button
                    type="button"
                    className={`btn-sm btn-filter ${taskFilterStatus === "open" ? "active" : ""}`}
                    onClick={() => setTaskFilterStatus("open")}
                  >
                    Open ({tasks.filter((t) => t.status === "open").length})
                  </button>
                  <button
                    type="button"
                    className={`btn-sm btn-filter ${taskFilterStatus === "completed" ? "active" : ""}`}
                    onClick={() => setTaskFilterStatus("completed")}
                  >
                    Completed ({tasks.filter((t) => t.status === "completed").length})
                  </button>
                </div>

                <div className="search-wrapper">
                  <input
                    type="search"
                    className="form-input search-input"
                    placeholder="Search tasks..."
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                    aria-label="Search tasks"
                  />
                </div>
              </div>

              {/* Task List */}
              {filteredTasks.length === 0 ? (
                <div className="empty-state-card" role="region" aria-label="No tasks found">
                  <p className="empty-state-title">No tasks found.</p>
                  <p className="empty-state-desc">
                    Capture your action items above. Tasks are stored locally and never synced externally.
                  </p>
                </div>
              ) : (
                <div className="task-list" role="list">
                  {filteredTasks.map((t) => (
                    <div key={t.id} className={`task-card ${t.status === "completed" ? "task-completed" : ""}`} role="listitem">
                      {editingTaskId === t.id ? (
                        <form onSubmit={handleSaveEditTask} className="edit-task-form">
                          <input
                            type="text"
                            className="form-input"
                            value={editTaskTitle}
                            onChange={(e) => setEditTaskTitle(e.target.value)}
                            maxLength={200}
                            required
                            aria-label="Edit task title"
                          />
                          <textarea
                            className="form-textarea"
                            value={editTaskDescription}
                            onChange={(e) => setEditTaskDescription(e.target.value)}
                            maxLength={1000}
                            rows={2}
                            aria-label="Edit task description"
                          />
                          <div className="form-row">
                            <select
                              className="form-select"
                              value={editTaskPriority}
                              onChange={(e) => setEditTaskPriority(e.target.value as TaskPriority)}
                              aria-label="Edit priority"
                            >
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                            </select>
                            <input
                              type="date"
                              className="form-input"
                              value={editTaskDueDate}
                              onChange={(e) => setEditTaskDueDate(e.target.value)}
                              aria-label="Edit due date"
                            />
                            <div className="btn-group">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setEditingTaskId(null)}
                              >
                                Cancel
                              </button>
                              <button type="submit" className="btn btn-primary btn-sm">
                                Save
                              </button>
                            </div>
                          </div>
                        </form>
                      ) : (
                        <div className="task-row">
                          <div className="task-left">
                            <input
                              type="checkbox"
                              id={`task-check-${t.id}`}
                              className="task-checkbox"
                              checked={t.status === "completed"}
                              onChange={() => handleToggleTaskStatus(t)}
                              aria-label={`Mark task '${t.title}' as ${t.status === "open" ? "completed" : "open"}`}
                            />
                            <div className="task-text-group">
                              <label htmlFor={`task-check-${t.id}`} className="task-title">
                                {t.title}
                              </label>
                              {t.description && <p className="task-description">{t.description}</p>}
                              <div className="task-meta">
                                <span className={`priority-tag priority-${t.priority}`}>
                                  {t.priority}
                                </span>
                                {t.dueDate && (
                                  <span className="due-date-tag">
                                    Due: {t.dueDate}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="task-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setEditingTaskId(t.id);
                                setEditTaskTitle(t.title);
                                setEditTaskDescription(t.description || "");
                                setEditTaskPriority(t.priority);
                                setEditTaskDueDate(t.dueDate || "");
                              }}
                              aria-label={`Edit task: ${t.title}`}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => setConfirmDeleteTask(t.id)}
                              aria-label={`Delete task: ${t.title}`}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB 2: NOTES */}
          {/* ========================================================= */}
          {activeTab === "notes" && (
            <div id="panel-notes" role="tabpanel" aria-labelledby="tab-notes" className="productivity-tab-content">
              {/* Note Create Card */}
              <div className="productivity-form-card">
                <h4 className="card-subheading">Create a Note</h4>
                <form onSubmit={handleCreateNote} className="note-form">
                  <div className="form-group">
                    <label htmlFor="note-title-input" className="form-label">
                      Title ({200 - noteTitle.length} chars left):
                    </label>
                    <input
                      id="note-title-input"
                      type="text"
                      className="form-input"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder="e.g., Ideas for local voice testing"
                      maxLength={200}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="note-body-input" className="form-label">
                      Body ({5000 - noteBody.length} chars left):
                    </label>
                    <textarea
                      id="note-body-input"
                      className="form-textarea"
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder="Write notes freely. Plain text rendering preserves formatting safely..."
                      maxLength={5000}
                      rows={4}
                      required
                    />
                  </div>

                  <button type="submit" className="btn btn-primary form-submit-btn">
                    Save Note
                  </button>
                </form>
              </div>

              {/* Note Search Bar */}
              <div className="productivity-filter-bar">
                <input
                  type="search"
                  className="form-input search-input"
                  placeholder="Search notes by title or body..."
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                  aria-label="Search notes"
                />
              </div>

              {/* Note List */}
              {filteredNotes.length === 0 ? (
                <div className="empty-state-card" role="region" aria-label="No notes found">
                  <p className="empty-state-title">No notes found.</p>
                  <p className="empty-state-desc">
                    Notes are stored in <code>server/data/productivity.json</code> and never transmitted outside your computer.
                  </p>
                </div>
              ) : (
                <div className="notes-grid" role="list">
                  {filteredNotes.map((n) => (
                    <div key={n.id} className="note-card" role="listitem">
                      {editingNoteId === n.id ? (
                        <form onSubmit={handleSaveEditNote} className="edit-note-form">
                          <input
                            type="text"
                            className="form-input"
                            value={editNoteTitle}
                            onChange={(e) => setEditNoteTitle(e.target.value)}
                            maxLength={200}
                            required
                            aria-label="Edit note title"
                          />
                          <textarea
                            className="form-textarea"
                            value={editNoteBody}
                            onChange={(e) => setEditNoteBody(e.target.value)}
                            maxLength={5000}
                            rows={4}
                            required
                            aria-label="Edit note body"
                          />
                          <div className="btn-group">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setEditingNoteId(null)}
                            >
                              Cancel
                            </button>
                            <button type="submit" className="btn btn-primary btn-sm">
                              Save
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="note-card-header">
                            <h5 className="note-title">{n.title}</h5>
                            <span className="timestamp-tag">
                              {new Date(n.updatedAt).toLocaleDateString(undefined, {
                                month: "short",
                                day: "numeric",
                              })}
                            </span>
                          </div>
                          {/* Safe plain text rendering */}
                          <div className="note-body-text">{n.body}</div>
                          <div className="note-card-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setEditingNoteId(n.id);
                                setEditNoteTitle(n.title);
                                setEditNoteBody(n.body);
                              }}
                              aria-label={`Edit note: ${n.title}`}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => setConfirmDeleteNote(n.id)}
                              aria-label={`Delete note: ${n.title}`}
                            >
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB 3: DAILY PLANNING */}
          {/* ========================================================= */}
          {activeTab === "plans" && (
            <div id="panel-plans" role="tabpanel" aria-labelledby="tab-plans" className="productivity-tab-content">
              {/* Date Selection Bar */}
              <div className="plan-header-bar">
                <div className="plan-date-picker">
                  <label htmlFor="plan-date-input" className="form-label">
                    Planning Date:
                  </label>
                  <input
                    id="plan-date-input"
                    type="date"
                    className="form-input plan-date-input"
                    value={selectedPlanDate}
                    onChange={(e) => {
                      setSelectedPlanDate(e.target.value);
                      const matching = plans.find((p) => p.date === e.target.value);
                      setPlanNotes(matching?.notes || "");
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const today = getTodayDateString();
                      setSelectedPlanDate(today);
                      const matching = plans.find((p) => p.date === today);
                      setPlanNotes(matching?.notes || "");
                    }}
                  >
                    Today
                  </button>
                </div>

                {plannedTaskIdsForDate.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={handleClearPlanForDate}
                  >
                    Clear Plan for {selectedPlanDate}
                  </button>
                )}
              </div>

              {/* Day Focus Note */}
              <div className="plan-notes-box">
                <label htmlFor="plan-focus-notes" className="form-label">
                  Day Focus &amp; Objectives ({selectedPlanDate}):
                </label>
                <div className="plan-notes-input-row">
                  <input
                    id="plan-focus-notes"
                    type="text"
                    className="form-input"
                    value={planNotes}
                    onChange={(e) => setPlanNotes(e.target.value)}
                    placeholder="e.g., Focus on security review and running vitest suites"
                    maxLength={500}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleSavePlanNotes}
                  >
                    Save Focus
                  </button>
                </div>
              </div>

              {/* Planned Tasks (Ordered) */}
              <div className="plan-tasks-section">
                <h4 className="card-subheading">
                  Planned for {selectedPlanDate} ({plannedTaskIdsForDate.length} tasks scheduled)
                </h4>

                {plannedTaskIdsForDate.length === 0 ? (
                  <p className="field-hint">
                    No tasks currently added to this day's plan. Select tasks from the available list below to schedule them.
                  </p>
                ) : (
                  <div className="plan-task-list" role="list">
                    {plannedTaskIdsForDate.map((tid, index) => {
                      const task = tasks.find((t) => t.id === tid);
                      if (!task) return null;
                      return (
                        <div key={tid} className="plan-task-item" role="listitem">
                          <span className="plan-order-badge">#{index + 1}</span>
                          <span className={`plan-task-title ${task.status === "completed" ? "task-completed-text" : ""}`}>
                            {task.title}
                          </span>
                          <span className={`priority-tag priority-${task.priority}`}>
                            {task.priority}
                          </span>

                          <div className="plan-order-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={index === 0}
                              onClick={() => handleMovePlanTaskOrder(tid, "up")}
                              aria-label={`Move task '${task.title}' up in schedule`}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={index === plannedTaskIdsForDate.length - 1}
                              onClick={() => handleMovePlanTaskOrder(tid, "down")}
                              aria-label={`Move task '${task.title}' down in schedule`}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => handleToggleTaskInPlan(tid)}
                              aria-label={`Remove task '${task.title}' from plan`}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Available Tasks to Add */}
              <div className="plan-available-tasks-section">
                <h4 className="card-subheading">Add Open Tasks to Schedule</h4>
                {tasks.filter((t) => !plannedTaskIdsForDate.includes(t.id) && t.status === "open").length === 0 ? (
                  <p className="empty-history-text">All open tasks are already planned for this date.</p>
                ) : (
                  <div className="available-tasks-grid">
                    {tasks
                      .filter((t) => !plannedTaskIdsForDate.includes(t.id) && t.status === "open")
                      .map((t) => (
                        <div key={t.id} className="available-task-pill">
                          <span className="available-task-name">{t.title}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleToggleTaskInPlan(t.id)}
                            aria-label={`Schedule task '${t.title}' for ${selectedPlanDate}`}
                          >
                            + Add to Plan
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB 4: REMINDERS */}
          {/* ========================================================= */}
          {activeTab === "reminders" && (
            <div id="panel-reminders" role="tabpanel" aria-labelledby="tab-reminders" className="productivity-tab-content">
              {/* Browser Notification Status & Control */}
              <div className="notification-status-card">
                <div className="notification-status-header">
                  <div>
                    <h4 className="card-subheading">Notification Preferences</h4>
                    <p className="notification-desc">
                      Reminders fire in-app while TEJVION is active. Browser system notifications are optional and require deliberate consent.
                    </p>
                  </div>
                  <div className="notification-action">
                    {notificationPermission === "granted" ? (
                      <span className="status-pill">
                        <span className="status-dot status-dot-active" aria-hidden="true" />
                        <span>Browser Notifications Active</span>
                      </span>
                    ) : notificationPermission === "denied" ? (
                      <span className="status-pill status-pill-denied">
                        <span>Notifications Blocked in Browser</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleRequestNotificationPermission}
                      >
                        Enable Browser Notifications
                      </button>
                    )}
                  </div>
                </div>

                <p className="notification-lifecycle-notice">
                  <strong>Lifecycle Notice:</strong> If TEJVION or the browser is closed, in-app notifications will not deliver until you reopen TEJVION. Durable closed-app delivery requires OS services not configured in this prototype.
                </p>
              </div>

              {/* Create Reminder Card */}
              <div className="productivity-form-card">
                <h4 className="card-subheading">Schedule a Reminder</h4>
                <form onSubmit={handleCreateReminder} className="reminder-form">
                  <div className="form-group">
                    <label htmlFor="reminder-title-input" className="form-label">
                      Reminder Message ({200 - reminderTitle.length} chars left):
                    </label>
                    <input
                      id="reminder-title-input"
                      type="text"
                      className="form-input"
                      value={reminderTitle}
                      onChange={(e) => setReminderTitle(e.target.value)}
                      placeholder="e.g., Stand up and stretch / Check build outputs"
                      maxLength={200}
                      required
                    />
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label htmlFor="reminder-due-input" className="form-label">
                        Scheduled Time (Local):
                      </label>
                      <input
                        id="reminder-due-input"
                        type="datetime-local"
                        className="form-input"
                        value={reminderDueAt}
                        onChange={(e) => setReminderDueAt(e.target.value)}
                        required
                      />
                    </div>

                    <button type="submit" className="btn btn-primary form-submit-btn">
                      Set Reminder
                    </button>
                  </div>
                </form>
              </div>

              {/* Reminders List */}
              {reminders.length === 0 ? (
                <div className="empty-state-card" role="region" aria-label="No reminders scheduled">
                  <p className="empty-state-title">No reminders scheduled.</p>
                  <p className="empty-state-desc">
                    Schedule time-based reminders above. Reminders are tracked locally without cloud push servers.
                  </p>
                </div>
              ) : (
                <div className="reminder-list" role="list">
                  {reminders.map((r) => {
                    const isDue = r.status === "triggered";
                    const isSnoozed = r.status === "snoozed";
                    const displayTime = isSnoozed && r.snoozedUntil ? r.snoozedUntil : r.dueAt;

                    if (editingReminderId === r.id) {
                      return (
                        <div key={r.id} className="reminder-card reminder-editing" role="listitem">
                          <form
                            onSubmit={handleSaveEditReminder}
                            className="reminder-edit-form"
                            aria-label={`Reschedule reminder: ${r.title}`}
                          >
                            <h5 className="edit-form-heading">Edit / Reschedule Reminder</h5>
                            <div className="form-group">
                              <label htmlFor={`edit-reminder-title-${r.id}`} className="form-label">
                                Reminder Title:
                              </label>
                              <input
                                id={`edit-reminder-title-${r.id}`}
                                type="text"
                                className="form-input"
                                value={editReminderTitle}
                                onChange={(e) => setEditReminderTitle(e.target.value)}
                                maxLength={200}
                                required
                                aria-label="Edit reminder title"
                              />
                            </div>
                            <div className="form-group">
                              <label htmlFor={`edit-reminder-due-${r.id}`} className="form-label">
                                Reschedule Time (Local):
                              </label>
                              <input
                                id={`edit-reminder-due-${r.id}`}
                                type="datetime-local"
                                className="form-input"
                                value={editReminderDueAt}
                                onChange={(e) => setEditReminderDueAt(e.target.value)}
                                required
                                aria-label="Reschedule date and time"
                              />
                            </div>
                            <div className="reminder-edit-actions">
                              <button type="submit" className="btn btn-primary btn-sm">
                                Save & Reschedule
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={handleCancelEditReminder}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={r.id}
                        className={`reminder-card ${isDue ? "reminder-triggered" : ""}`}
                        role="listitem"
                      >
                        <div className="reminder-header">
                          <span className={`status-badge-small ${
                            isDue ? "status-failed" : isSnoozed ? "status-expired" : "status-success"
                          }`}>
                            {r.status}
                          </span>
                          <span className="timestamp-tag">
                            {new Date(displayTime).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <p className="reminder-title">{r.title}</p>

                        <div className="reminder-actions">
                          {isDue && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => handleDismissReminder(r.id)}
                              >
                                Dismiss
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleSnoozeReminder(r.id, 15)}
                              >
                                Snooze (15m)
                              </button>
                            </>
                          )}
                          {!isDue && r.status === "pending" && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleSnoozeReminder(r.id, 30)}
                            >
                              Snooze (30m)
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleStartEditReminder(r)}
                            aria-label={`Edit or reschedule reminder: ${r.title}`}
                          >
                            Edit / Reschedule
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            onClick={() => handleDeleteReminder(r.id)}
                            aria-label={`Delete reminder: ${r.title}`}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Confirmation Modal for Task Deletion */}
      {confirmDeleteTask && (
        <div className="confirm-dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-task-title">
          <div className="confirm-dialog">
            <h4 id="delete-task-title" className="dialog-title">Delete Task?</h4>
            <p className="dialog-desc">Are you sure you want to delete this task? This action cannot be undone.</p>
            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDeleteTask(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleDeleteTask(confirmDeleteTask)}
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Note Deletion */}
      {confirmDeleteNote && (
        <div className="confirm-dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-note-title">
          <div className="confirm-dialog">
            <h4 id="delete-note-title" className="dialog-title">Delete Note?</h4>
            <p className="dialog-desc">Are you sure you want to delete this note? This action cannot be undone.</p>
            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDeleteNote(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleDeleteNote(confirmDeleteNote)}
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
