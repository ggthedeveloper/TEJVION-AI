import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AssistantActivityFeed, type ActivityEvent } from "../../client/src/components/AssistantActivityFeed.js";

describe("Assistant Activity Timeline (<AssistantActivityFeed />)", () => {
  const mockEvents: ActivityEvent[] = [
    {
      id: "evt-1",
      type: "chat",
      title: "Query dispatched",
      details: "What is quantum computing?",
      timestamp: "10:30 AM",
    },
    {
      id: "evt-2",
      type: "tool",
      title: "Tool executed",
      details: "browser_open_tab",
      timestamp: "10:31 AM",
    },
    {
      id: "evt-3",
      type: "voice",
      title: "Microphone active",
      details: "Dictation started",
      timestamp: "10:32 AM",
    },
  ];

  it("renders chronological activity events and badges", () => {
    render(<AssistantActivityFeed events={mockEvents} />);

    expect(screen.getByText("ACTIVITY MATRIX")).toBeInTheDocument();
    expect(screen.getByText("3 EVENTS")).toBeInTheDocument();
    expect(screen.getByText("Query dispatched")).toBeInTheDocument();
    expect(screen.getByText("browser_open_tab")).toBeInTheDocument();
    expect(screen.getByText("Microphone active")).toBeInTheDocument();
    expect(screen.getByText("CHAT")).toBeInTheDocument();
    expect(screen.getByText("TOOL")).toBeInTheDocument();
    expect(screen.getByText("VOICE")).toBeInTheDocument();
  });

  it("displays empty state when events list is empty", () => {
    render(<AssistantActivityFeed events={[]} />);

    expect(screen.getByText("0 EVENTS")).toBeInTheDocument();
    expect(screen.getByText(/Telemetry standby/i)).toBeInTheDocument();
  });

  it("calls onClearEvents when clear button is clicked", () => {
    const onClear = vi.fn();
    render(<AssistantActivityFeed events={mockEvents} onClearEvents={onClear} />);

    const clearBtn = screen.getByRole("button", { name: /Clear activity feed/i });
    fireEvent.click(clearBtn);

    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
