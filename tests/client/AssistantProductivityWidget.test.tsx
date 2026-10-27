import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AssistantProductivityWidget } from "../../client/src/components/AssistantProductivityWidget.js";
import * as api from "../../client/src/api.js";

describe("Quick Productivity Widget (<AssistantProductivityWidget />)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "fetchProductivityState").mockResolvedValue({
      tasks: [
        {
          id: "task-1",
          title: "Complete JARVIS UI upgrade",
          status: "open",
          priority: "high",
          tags: ["core"],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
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
    });
  });

  it("renders pending tasks with priority badges", async () => {
    render(<AssistantProductivityWidget />);

    await waitFor(() => {
      expect(screen.getByText("PRODUCTIVITY MATRIX")).toBeInTheDocument();
      expect(screen.getByText("Complete JARVIS UI upgrade")).toBeInTheDocument();
      expect(screen.getByText("HIGH")).toBeInTheDocument();
      expect(screen.getByText(/1 pending/i)).toBeInTheDocument();
    });
  });

  it("adds a new task when submitted", async () => {
    const onAction = vi.fn();
    vi.spyOn(api, "createTask").mockResolvedValue({
      success: true,
      task: {
        id: "task-2",
        title: "Test Ollama Streaming",
        status: "open",
        priority: "medium",
        tags: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    render(<AssistantProductivityWidget onTaskAction={onAction} />);

    await waitFor(() => {
      expect(screen.getByText("Complete JARVIS UI upgrade")).toBeInTheDocument();
    });

    const input = screen.getByRole("textbox", { name: /New task title/i });
    fireEvent.change(input, { target: { value: "Test Ollama Streaming" } });

    const submitBtn = screen.getByRole("button", { name: /Add task/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.createTask).toHaveBeenCalledWith({
        title: "Test Ollama Streaming",
        priority: "medium",
      });
      expect(onAction).toHaveBeenCalledWith('Created new task: "Test Ollama Streaming"');
    });
  });

  it("toggles a task to completed status", async () => {
    const onAction = vi.fn();
    vi.spyOn(api, "updateTask").mockResolvedValue({
      success: true,
      task: {
        id: "task-1",
        title: "Complete JARVIS UI upgrade",
        status: "completed",
        priority: "high",
        tags: ["core"],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    render(<AssistantProductivityWidget onTaskAction={onAction} />);

    await waitFor(() => {
      expect(screen.getByText("Complete JARVIS UI upgrade")).toBeInTheDocument();
    });

    const checkbox = screen.getByRole("button", { name: /Toggle task/i });
    fireEvent.click(checkbox);

    await waitFor(() => {
      expect(api.updateTask).toHaveBeenCalledWith("task-1", { status: "completed" });
      expect(onAction).toHaveBeenCalledWith('Task "Complete JARVIS UI upgrade" marked as completed');
    });
  });

  it("triggers onOpenFullHub when clicked", async () => {
    const onOpen = vi.fn();
    render(<AssistantProductivityWidget onOpenFullHub={onOpen} />);

    const openBtn = screen.getByRole("button", { name: /FULL HUB/i });
    fireEvent.click(openBtn);

    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
