import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryPanel } from "../../client/src/components/MemoryPanel.js";
import * as api from "../../client/src/api.js";
import type { MemoryItem, MemoryStateResponse, MemoryPersonalizationContext } from "@tejvion/shared";

describe("Memory & Personalization Panel (<MemoryPanel />)", () => {
  const initialMemoryState: MemoryStateResponse = {
    enabled: false,
    items: [],
    config: {
      maxItems: 100,
      maxItemLength: 500,
      storageType: "local_file",
      storageLocation: "server/data/memories.json",
    },
  };

  const initialPersonalization: MemoryPersonalizationContext = {
    enabled: false,
    relevantPreferences: [],
    disclaimer: "Memory is disabled. No saved preferences are used.",
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "fetchMemoryState").mockResolvedValue({ ...initialMemoryState });
    vi.spyOn(api, "fetchPersonalizationContext").mockResolvedValue({ ...initialPersonalization });
  });

  async function renderPanel() {
    let result: ReturnType<typeof render>;
    await act(async () => {
      result = render(<MemoryPanel />);
    });
    return result!;
  }

  it("renders with initial disabled state, disclosures, and empty state notice", async () => {
    await renderPanel();

    expect(screen.getByRole("heading", { name: /Memory & Personalization/i, level: 3 })).toBeInTheDocument();
    expect(screen.getByText("Memory: OFF")).toBeInTheDocument();
    expect(screen.getByText("No memory items saved.")).toBeInTheDocument();
    expect(screen.getByText(/Opt-in by default:/i)).toBeInTheDocument();
    expect(screen.getByText(/server\/data\/memories\.json/i)).toBeInTheDocument();
  });

  it("toggles memory ON and updates status pill and aria labels", async () => {
    vi.spyOn(api, "setMemoryStatus").mockResolvedValue({ success: true, enabled: true });
    vi.spyOn(api, "fetchPersonalizationContext").mockResolvedValue({
      enabled: true,
      relevantPreferences: [],
      disclaimer: "Current user instructions always override saved preferences.",
    });

    await renderPanel();

    const toggleBtn = screen.getByRole("button", { name: /Memory system is currently Disabled/i });
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");

    await act(async () => {
      fireEvent.click(toggleBtn);
    });

    expect(api.setMemoryStatus).toHaveBeenCalledWith(true);
    expect(screen.getByText("Memory: ON")).toBeInTheDocument();
  });

  it("adds a memory item and displays it in the list", async () => {
    const mockItem: MemoryItem = {
      id: "mem-uuid-1",
      text: "Prefers responses in Hindi and English",
      category: "preference",
      createdAt: "2026-10-19T10:00:00.000Z",
      updatedAt: "2026-10-19T10:00:00.000Z",
    };

    vi.spyOn(api, "fetchMemoryState").mockResolvedValue({
      enabled: true,
      items: [],
      config: initialMemoryState.config,
    });
    vi.spyOn(api, "addMemoryItem").mockResolvedValue({
      success: true,
      item: mockItem,
    });
    vi.spyOn(api, "fetchPersonalizationContext").mockResolvedValue({
      enabled: true,
      relevantPreferences: [mockItem.text],
      disclaimer: "Current user instructions always override saved preferences.",
    });

    await renderPanel();

    const textarea = screen.getByPlaceholderText(/Prefers dark mode/i);
    fireEvent.change(textarea, { target: { value: "Prefers responses in Hindi and English" } });

    const submitBtn = screen.getByRole("button", { name: /Save Memory/i });
    await act(async () => {
      fireEvent.click(submitBtn);
    });

    expect(api.addMemoryItem).toHaveBeenCalledWith("Prefers responses in Hindi and English", "preference");
    expect(screen.getByText("Prefers responses in Hindi and English")).toBeInTheDocument();
    expect(screen.getByText("Memory item saved successfully.")).toBeInTheDocument();
  });

  it("deletes a memory item and removes it from the display", async () => {
    const mockItem: MemoryItem = {
      id: "mem-uuid-delete",
      text: "To be deleted preference",
      category: "preference",
      createdAt: "2026-10-19T10:00:00.000Z",
      updatedAt: "2026-10-19T10:00:00.000Z",
    };

    vi.spyOn(api, "fetchMemoryState").mockResolvedValue({
      enabled: true,
      items: [mockItem],
      config: initialMemoryState.config,
    });
    vi.spyOn(api, "deleteMemoryItem").mockResolvedValue({
      success: true,
      id: mockItem.id,
    });

    await renderPanel();

    expect(screen.getByText("To be deleted preference")).toBeInTheDocument();

    const deleteBtn = screen.getByRole("button", { name: /Delete memory: To be deleted preference/i });
    await act(async () => {
      fireEvent.click(deleteBtn);
    });

    expect(api.deleteMemoryItem).toHaveBeenCalledWith(mockItem.id);
    expect(screen.queryByText("To be deleted preference")).not.toBeInTheDocument();
  });

  it("prompts for confirmation before clearing all memories", async () => {
    const mockItem: MemoryItem = {
      id: "mem-1",
      text: "Item 1",
      category: "preference",
      createdAt: "2026-10-19T10:00:00.000Z",
      updatedAt: "2026-10-19T10:00:00.000Z",
    };

    vi.spyOn(api, "fetchMemoryState").mockResolvedValue({
      enabled: true,
      items: [mockItem],
      config: initialMemoryState.config,
    });
    vi.spyOn(api, "clearAllMemories").mockResolvedValue({
      success: true,
      clearedCount: 1,
    });

    await renderPanel();

    const clearAllBtn = screen.getByRole("button", { name: "Clear all saved memories" });
    fireEvent.click(clearAllBtn);

    // Confirm dialog appears
    expect(screen.getByRole("heading", { name: "Clear All Memories?", level: 4 })).toBeInTheDocument();

    // Click confirm delete
    const confirmBtn = screen.getByRole("button", { name: "Confirm Delete All" });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    expect(api.clearAllMemories).toHaveBeenCalled();
    expect(screen.getByText("No memory items saved.")).toBeInTheDocument();
  });
});
