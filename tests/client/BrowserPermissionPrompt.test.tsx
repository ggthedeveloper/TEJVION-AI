import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BrowserPermissionPrompt } from "../../client/src/components/BrowserPermissionPrompt.js";
import type { PendingAction } from "@tejvion/shared";

describe("Browser Permission Confirmation Gate (<BrowserPermissionPrompt />)", () => {
  const mockPending: PendingAction = {
    id: "action-browser-1",
    toolId: "browser_open_tab",
    toolName: "Open Website in New Tab",
    operationType: "mutating",
    riskLevel: "consequential",
    params: { url: "https://github.com" },
    canonicalHash: "hash_gh_123",
    summary: "Open Website in New Tab: https://github.com",
    consequences: "Opens https://github.com in a new browser tab upon explicit confirmation.",
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 300000).toISOString(),
    status: "pending",
  };

  it("renders null when no pending action is present", () => {
    const { container } = render(
      <BrowserPermissionPrompt pendingAction={null} onConfirm={vi.fn()} onCancel={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders the browser permission prompt with target website URL and Mac restriction notice", () => {
    render(
      <BrowserPermissionPrompt pendingAction={mockPending} onConfirm={vi.fn()} onCancel={vi.fn()} />
    );

    expect(screen.getByTestId("browser-permission-prompt")).toBeInTheDocument();
    expect(screen.getByText("PERMISSION REQUIRED • OPEN IN NEW TAB")).toBeInTheDocument();
    expect(screen.getByText("https://github.com")).toBeInTheDocument();
    expect(screen.getByText(/TEJVION does not have permission to access your Mac operating system/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Allow opening website in new tab/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancel opening website/i })).toBeInTheDocument();
  });

  it("calls onConfirm when 'Yes, Allow' is clicked", () => {
    const mockWindow = {} as Window;
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => mockWindow);
    const confirmSpy = vi.fn();
    render(
      <BrowserPermissionPrompt pendingAction={mockPending} onConfirm={confirmSpy} onCancel={vi.fn()} />
    );

    const allowBtn = screen.getByRole("button", { name: /Allow opening website in new tab/i });
    fireEvent.click(allowBtn);

    expect(openSpy).toHaveBeenCalledWith("about:blank", "_blank");
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy).toHaveBeenCalledWith(mockPending, mockWindow);
    openSpy.mockRestore();
  });

  it("calls onCancel when 'Cancel' is clicked", () => {
    const cancelSpy = vi.fn();
    render(
      <BrowserPermissionPrompt pendingAction={mockPending} onConfirm={vi.fn()} onCancel={cancelSpy} />
    );

    const cancelBtn = screen.getByRole("button", { name: /Cancel opening website/i });
    fireEvent.click(cancelBtn);

    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledWith(mockPending);
  });

  it("disables buttons when isProcessing is true", () => {
    render(
      <BrowserPermissionPrompt
        pendingAction={mockPending}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        isProcessing={true}
      />
    );

    expect(screen.getByRole("button", { name: /Allow opening website in new tab/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Cancel opening website/i })).toBeDisabled();
    expect(screen.getByText("Opening...")).toBeInTheDocument();
  });
});
