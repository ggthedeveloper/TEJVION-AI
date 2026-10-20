import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import App from "../../client/src/App.js";
import * as api from "../../client/src/api.js";

describe("Frontend Application Shell (<App />)", () => {
  async function renderApp() {
    let result: ReturnType<typeof render>;
    await act(async () => {
      result = render(<App />);
    });
    return result!;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, "fetchTools").mockResolvedValue([]);
    vi.spyOn(api, "fetchPendingActions").mockResolvedValue([]);
    vi.spyOn(api, "fetchActionHistory").mockResolvedValue([]);
    vi.spyOn(api, "fetchMemoryState").mockResolvedValue({
      enabled: false,
      items: [],
      config: {
        maxItems: 100,
        maxItemLength: 500,
        storageType: "local_file",
        storageLocation: "server/data/memories.json",
      },
    });
    vi.spyOn(api, "fetchPersonalizationContext").mockResolvedValue({
      enabled: false,
      relevantPreferences: [],
      disclaimer: "Memory is disabled. No saved preferences are used.",
    });
    vi.spyOn(api, "fetchProductivityState").mockResolvedValue({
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
    });
    vi.spyOn(api, "checkDueReminders").mockResolvedValue({
      triggered: [],
      count: 0,
    });
    vi.spyOn(api, "fetchIntegrations").mockResolvedValue([]);
    vi.spyOn(api, "fetchAutomations").mockResolvedValue([]);
  });

  it("renders the calm TEJVION header and Phase 6 identity", async () => {
    await renderApp();

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /TEJVION/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("Phase 6 Integrations & Safe Automation")).toBeInTheDocument();
  });

  it("renders calm introductory state with active voice experience pill", async () => {
    await renderApp();

    expect(
      screen.getByRole("heading", { name: /Calm, privacy-first personal assistant\./i, level: 2 })
    ).toBeInTheDocument();
    expect(screen.getByText("Voice Experience Active")).toBeInTheDocument();
  });

  it("renders the Voice Experience & Controls section in the main layout", async () => {
    await renderApp();

    expect(
      screen.getByRole("heading", { name: /Voice Experience & Controls/i, level: 3 })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start voice input/i })).toBeInTheDocument();
  });

  it("clearly marks roadmap capabilities and active phases", async () => {
    await renderApp();

    expect(screen.getByText("Active (Phase 2)")).toBeInTheDocument();
    expect(screen.getByText("Active (Phase 3)")).toBeInTheDocument();
    expect(screen.getByText("Active (Phase 4)")).toBeInTheDocument();
    expect(screen.getByText("Active (Phase 5)")).toBeInTheDocument();
    expect(screen.getByText("Active (Phase 6)")).toBeInTheDocument();
    expect(screen.getByText("Not configured in Phase 6")).toBeInTheDocument();
  });

  it("displays the Phase 6 privacy and safety notice", async () => {
    await renderApp();

    expect(screen.getByText(/Privacy & Safety Notice:/i)).toBeInTheDocument();
    expect(
      screen.getByText(/All Phase 6 integrations and automations are local-first and user-directed/i)
    ).toBeInTheDocument();
  });

  it("triggers health verification on button click and renders backend status", async () => {
    const mockHealthResponse = {
      status: "ok" as const,
      timestamp: "2026-10-19T10:00:00.000Z",
      version: "0.1.0",
      service: "tejvion-core",
    };

    vi.spyOn(api, "fetchHealth").mockResolvedValue(mockHealthResponse);

    await renderApp();

    const verifyButton = screen.getByRole("button", { name: /Verify Backend Health/i });
    expect(verifyButton).toBeInTheDocument();

    fireEvent.click(verifyButton);

    await waitFor(() => {
      expect(screen.getByText(/"service": "tejvion-core"/i)).toBeInTheDocument();
      expect(screen.getByText(/"status": "ok"/i)).toBeInTheDocument();
    });
  });

  it("gracefully displays error if backend health call fails", async () => {
    vi.spyOn(api, "fetchHealth").mockRejectedValue(new Error("Connection refused"));

    await renderApp();

    const verifyButton = screen.getByRole("button", { name: /Verify Backend Health/i });
    fireEvent.click(verifyButton);

    await waitFor(() => {
      expect(screen.getByText("Error: Connection refused")).toBeInTheDocument();
    });
  });
});
