import React, { useState, useEffect, useCallback } from "react";
import type { Task, Reminder, ProductivityStateResponse } from "@tejvion/shared";
import {
  fetchProductivityState,
  createTask,
  updateTask,
} from "../api.js";
import { CpuIcon, CheckIcon, PlusIcon, ArrowRightIcon } from "./Icons.js";
import { mcuAudio } from "../audio/mcuAudio.js";

interface AssistantProductivityWidgetProps {
  onOpenFullHub?: () => void;
  onTaskAction?: (actionText: string) => void;
}

export function AssistantProductivityWidget({
  onOpenFullHub,
  onTaskAction,
}: AssistantProductivityWidgetProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState<string>("");
  const [isAdding, setIsAdding] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  const loadData = useCallback(async () => {
    try {
      const state: ProductivityStateResponse = await fetchProductivityState();
      setTasks(state.tasks || []);
      setReminders(state.reminders || []);
    } catch {
      // offline or server disconnected
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleTask = async (task: Task) => {
    mcuAudio.playTargetLock();
    const newStatus: "open" | "completed" = task.status === "completed" ? "open" : "completed";
    try {
      const res = await updateTask(task.id, { status: newStatus });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? res.task : t)));
      onTaskAction?.(`Task "${task.title}" marked as ${newStatus}`);
    } catch {
      // ignore
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title || isAdding) return;

    setIsAdding(true);
    mcuAudio.playHudChirp(2000);
    try {
      const res = await createTask({
        title,
        priority: "medium",
      });
      setTasks((prev) => [res.task, ...prev]);
      setNewTaskTitle("");
      onTaskAction?.(`Created new task: "${title}"`);
    } catch {
      // ignore
    } finally {
      setIsAdding(false);
    }
  };

  const pendingTasks = tasks.filter((t) => t.status !== "completed");
  const completedTasks = tasks.filter((t) => t.status === "completed");

  return (
    <div className="holo-deck-card productivity-widget-card" aria-label="Quick Productivity Widget">
      <div className="widget-header">
        <div className="header-left">
          <CpuIcon size={14} className="widget-icon" />
          <h3 className="card-title">PRODUCTIVITY MATRIX</h3>
        </div>
        {onOpenFullHub && (
          <button
            type="button"
            className="open-full-hub-btn"
            onClick={onOpenFullHub}
            title="Expand to Full Productivity Hub"
          >
            <span>FULL HUB</span>
            <ArrowRightIcon size={11} />
          </button>
        )}
      </div>

      {/* Quick Add Input */}
      <form className="quick-task-form" onSubmit={handleAddTask}>
        <input
          type="text"
          className="quick-task-input"
          placeholder="Add pending goal or task..."
          value={newTaskTitle}
          onChange={(e) => setNewTaskTitle(e.target.value)}
          disabled={isAdding}
          aria-label="New task title"
        />
        <button
          type="submit"
          className="quick-task-submit"
          disabled={!newTaskTitle.trim() || isAdding}
          title="Add task"
          aria-label="Add task"
        >
          <PlusIcon size={14} />
        </button>
      </form>

      {/* Tasks List */}
      <div className="quick-tasks-list" role="list">
        {loading ? (
          <div className="widget-loading">
            <span>Loading task matrices...</span>
          </div>
        ) : pendingTasks.length === 0 ? (
          <div className="widget-empty">
            <span className="empty-check">✓</span>
            <p>All objectives accomplished. No pending tasks.</p>
          </div>
        ) : (
          pendingTasks.slice(0, 5).map((t) => (
            <div key={t.id} className="quick-task-row" role="listitem">
              <button
                type="button"
                className={`task-checkbox ${t.status === "completed" ? "checked" : ""}`}
                onClick={() => handleToggleTask(t)}
                title={t.status === "completed" ? "Mark incomplete" : "Mark completed"}
                aria-label={`Toggle task "${t.title}"`}
              >
                {t.status === "completed" && <CheckIcon size={11} />}
              </button>
              <div className="task-info">
                <span className="task-title-text">{t.title}</span>
                {t.dueDate && <span className="task-due-date">Due: {new Date(t.dueDate).toLocaleDateString()}</span>}
              </div>
              <span className={`task-priority-pill priority-${t.priority}`}>{t.priority.toUpperCase()}</span>
            </div>
          ))
        )}
      </div>

      {/* Footer Summary */}
      <div className="widget-footer-meta">
        <span>
          {pendingTasks.length} pending • {completedTasks.length} completed
        </span>
        {reminders.length > 0 && (
          <span className="reminders-pill">{reminders.length} Active Reminders</span>
        )}
      </div>
    </div>
  );
}

export default AssistantProductivityWidget;
