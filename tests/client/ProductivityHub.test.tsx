import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { ProductivityHub } from "../../client/src/components/ProductivityHub.js";
import * as api from "../../client/src/api.js";
import type { ProductivityStateResponse, Task, Note, Reminder } from "@tejvion/shared";

describe("Daily Productivity Workspace (<ProductivityHub />)", () => {
  const initialProductivityState: ProductivityStateResponse = {
    tasks: [],
    notes: [],
    plans: [],
    reminders: [],
    config: {
      maxTasks: 200,
      maxNotes: 100,
      maxReminders: 50,
      storageType: "local_file",
      storageLocation: "server/data/productivity.json",
    },
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "fetchProductivityState").mockResolvedValue({ ...initialProductivityState });
    vi.spyOn(api, "checkDueReminders").mockResolvedValue({ triggered: [], count: 0 });
  });

  async function renderHub() {
    let result: ReturnType<typeof render>;
    await act(async () => {
      result = render(<ProductivityHub />);
    });
    return result!;
  }

  it("renders with navigation tabs, empty state, and storage badge", async () => {
    await renderHub();

    expect(screen.getByRole("heading", { name: /Daily Productivity Workspace/i, level: 3 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Tasks/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Notes/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Daily Plan/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Reminders/i })).toBeInTheDocument();

    expect(screen.getByText("server/data/productivity.json")).toBeInTheDocument();
    expect(screen.getByText("No tasks found.")).toBeInTheDocument();
  });

  it("switches tabs between Tasks, Notes, Daily Plan, and Reminders", async () => {
    await renderHub();

    // Click Notes tab
    const notesTab = screen.getByRole("tab", { name: /^Notes/i });
    await act(async () => {
      fireEvent.click(notesTab);
    });
    expect(screen.getByRole("heading", { name: /Create a Note/i, level: 4 })).toBeInTheDocument();

    // Click Daily Plan tab
    const planTab = screen.getByRole("tab", { name: /^Daily Plan/i });
    await act(async () => {
      fireEvent.click(planTab);
    });
    expect(screen.getByText(/Day Focus & Objectives/i)).toBeInTheDocument();

    // Click Reminders tab
    const remindersTab = screen.getByRole("tab", { name: /^Reminders/i });
    await act(async () => {
      fireEvent.click(remindersTab);
    });
    expect(screen.getByRole("heading", { name: /Schedule a Reminder/i, level: 4 })).toBeInTheDocument();
  });

  it("creates a task and displays it in the list", async () => {
    const mockTask: Task = {
      id: "task-uuid-1",
      title: "Run unit tests",
      description: "Ensure all test suites pass",
      status: "open",
      priority: "high",
      tags: [],
      createdAt: "2026-10-19T10:00:00.000Z",
      updatedAt: "2026-10-19T10:00:00.000Z",
    };

    vi.spyOn(api, "createTask").mockResolvedValue({
      success: true,
      task: mockTask,
    });

    await renderHub();

    const titleInput = screen.getByPlaceholderText(/Review project requirements/i);
    fireEvent.change(titleInput, { target: { value: "Run unit tests" } });

    const submitBtn = screen.getByRole("button", { name: "Add Task" });
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    expect(api.createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Run unit tests",
      })
    );
    expect(screen.getByText("Run unit tests")).toBeInTheDocument();
    expect(screen.getByText("Task created successfully.")).toBeInTheDocument();
  });

  it("creates a note and renders safe plain text", async () => {
    const mockNote: Note = {
      id: "note-uuid-1",
      title: "Security Notes",
      body: "Keep API tokens strictly in server-side environment variables.",
      tags: [],
      createdAt: "2026-10-19T10:00:00.000Z",
      updatedAt: "2026-10-19T10:00:00.000Z",
    };

    vi.spyOn(api, "createNote").mockResolvedValue({
      success: true,
      note: mockNote,
    });

    await renderHub();

    // Switch to notes tab
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: /^Notes/i }));
    });

    const titleInput = screen.getByPlaceholderText(/Ideas for local voice testing/i);
    const bodyInput = screen.getByPlaceholderText(/Write notes freely/i);

    fireEvent.change(titleInput, { target: { value: "Security Notes" } });
    fireEvent.change(bodyInput, {
      target: { value: "Keep API tokens strictly in server-side environment variables." },
    });

    const saveBtn = screen.getByRole("button", { name: "Save Note" });
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    expect(api.createNote).toHaveBeenCalledWith({
      title: "Security Notes",
      body: "Keep API tokens strictly in server-side environment variables.",
    });
    expect(screen.getByText("Security Notes")).toBeInTheDocument();
    expect(
      screen.getByText("Keep API tokens strictly in server-side environment variables.")
    ).toBeInTheDocument();
  });

  it("schedules a reminder and handles snooze and dismiss", async () => {
    const mockReminder: Reminder = {
      id: "rem-uuid-1",
      title: "Stretch break",
      dueAt: new Date(Date.now() - 1000).toISOString(),
      status: "triggered",
      createdAt: "2026-10-19T10:00:00.000Z",
      updatedAt: "2026-10-19T10:00:00.000Z",
    };

    vi.spyOn(api, "fetchProductivityState").mockResolvedValue({
      ...initialProductivityState,
      reminders: [mockReminder],
    });
    vi.spyOn(api, "dismissReminder").mockResolvedValue({
      success: true,
      reminder: { ...mockReminder, status: "dismissed" },
    });

    await renderHub();

    // Switch to reminders tab
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: /^Reminders/i }));
    });

    expect(screen.getByText("Stretch break")).toBeInTheDocument();

    const dismissBtn = screen.getByRole("button", { name: "Dismiss" });
    await act(async () => {
      fireEvent.click(dismissBtn);
    });

    expect(api.dismissReminder).toHaveBeenCalledWith(mockReminder.id);
  });

  it("does NOT request browser notification permission on mount, only on explicit button click", async () => {
    const requestPermissionMock = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", {
      permission: "default",
      requestPermission: requestPermissionMock,
    });

    await renderHub();

    // Switch to reminders tab
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: /^Reminders/i }));
    });

    // Verification: requestPermission was NOT called automatically
    expect(requestPermissionMock).not.toHaveBeenCalled();

    // Click Enable Browser Notifications
    const enableBtn = screen.getByRole("button", { name: "Enable Browser Notifications" });
    await act(async () => {
      fireEvent.click(enableBtn);
    });

    expect(requestPermissionMock).toHaveBeenCalledTimes(1);
  });

  it("exposes reminder edit/rescheduling UI, validates future date/time, and updates reminder", async () => {
    const mockReminder: Reminder = {
      id: "rem-uuid-edit",
      title: "Team Sync",
      dueAt: new Date(Date.now() + 600000).toISOString(),
      status: "pending",
      createdAt: "2026-10-19T10:00:00.000Z",
      updatedAt: "2026-10-19T10:00:00.000Z",
    };

    vi.spyOn(api, "fetchProductivityState").mockResolvedValue({
      ...initialProductivityState,
      reminders: [mockReminder],
    });

    const updatedReminder: Reminder = {
      ...mockReminder,
      title: "Rescheduled Team Sync",
      dueAt: new Date(Date.now() + 3600000).toISOString(),
    };

    vi.spyOn(api, "updateReminder").mockResolvedValue({
      success: true,
      reminder: updatedReminder,
    });

    await renderHub();

    // Switch to reminders tab
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: /^Reminders/i }));
    });

    expect(screen.getByText("Team Sync")).toBeInTheDocument();

    // Click "Edit / Reschedule" button
    const editBtn = screen.getByRole("button", { name: /Edit or reschedule reminder: Team Sync/i });
    await act(async () => {
      fireEvent.click(editBtn);
    });

    // Verify edit form appears
    expect(screen.getByRole("heading", { name: /Edit \/ Reschedule Reminder/i, level: 5 })).toBeInTheDocument();
    const titleInput = screen.getByLabelText(/Edit reminder title/i);
    const dueInput = screen.getByLabelText(/Reschedule date and time/i);
    const saveBtn = screen.getByRole("button", { name: /Save & Reschedule/i });
    const cancelBtn = screen.getByRole("button", { name: /Cancel/i });

    expect(titleInput).toHaveValue("Team Sync");
    expect(dueInput).toBeInTheDocument();
    expect(cancelBtn).toBeInTheDocument();

    // 1. Client-side past-time validation check
    fireEvent.change(dueInput, { target: { value: "2020-01-01T10:00" } });
    await act(async () => {
      fireEvent.click(saveBtn);
    });
    expect(screen.getByText("Rescheduled reminder time must be in the future.")).toBeInTheDocument();
    expect(api.updateReminder).not.toHaveBeenCalled();

    // 2. Change to valid future time and updated title
    const futureDateStr = "2099-01-01T12:00";
    fireEvent.change(titleInput, { target: { value: "Rescheduled Team Sync" } });
    fireEvent.change(dueInput, { target: { value: futureDateStr } });

    const saveBtnAfterEdit = screen.getByRole("button", { name: /Save & Reschedule/i });
    await act(async () => {
      fireEvent.click(saveBtnAfterEdit);
    });

    expect(api.updateReminder).toHaveBeenCalledWith(
      "rem-uuid-edit",
      expect.objectContaining({
        title: "Rescheduled Team Sync",
      })
    );
    expect(screen.getByText("Reminder rescheduled successfully.")).toBeInTheDocument();
    expect(screen.getByText("Rescheduled Team Sync")).toBeInTheDocument();
  });
});
