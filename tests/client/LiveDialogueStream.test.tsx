import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LiveDialogueStream } from "../../client/src/components/LiveDialogueStream.js";
import type { ConversationTurn } from "../../client/src/voice/agentChatEngine.js";

describe("Live Dialogue Stream HUD (<LiveDialogueStream />)", () => {
  const mockTurns: ConversationTurn[] = [
    {
      id: "turn-1",
      sender: "user",
      text: "How is the Arc Reactor holding up?",
      timestamp: "11:42 AM",
    },
    {
      id: "turn-2",
      sender: "agent",
      text: "Arc Reactor output is stable at 100% capacity, Sir.",
      timestamp: "11:42 AM",
      provider: "openai",
    },
  ];

  it("renders the active dialogue turn and sender identity", () => {
    render(
      <LiveDialogueStream
        turns={mockTurns}
        agentState="idle"
        audioLevel={0}
        userTitle="Sir"
      />
    );

    expect(screen.getByText("Arc Reactor output is stable at 100% capacity, Sir.")).toBeInTheDocument();
    expect(screen.getByText("TEJVION")).toBeInTheDocument();
    expect(screen.getByText("OPENAI")).toBeInTheDocument();
  });

  it("displays accurate status label based on agent state", () => {
    const { rerender } = render(
      <LiveDialogueStream
        turns={[]}
        agentState="listening"
        audioLevel={0.4}
        userTitle="Sir"
      />
    );

    expect(screen.getByText(/ACOUSTIC SENSORS CAPTURING SPEECH/i)).toBeInTheDocument();

    rerender(
      <LiveDialogueStream
        turns={[]}
        agentState="thinking"
        audioLevel={0}
        userTitle="Sir"
      />
    );

    expect(screen.getByText(/QUANTUM NEURAL MATRIX PROCESSING/i)).toBeInTheDocument();

    rerender(
      <LiveDialogueStream
        turns={[]}
        agentState="speaking"
        audioLevel={0.7}
        userTitle="Sir"
      />
    );

    expect(screen.getByText(/VOCAL MATRIX BROADCASTING/i)).toBeInTheDocument();
  });

  it("triggers action callbacks on button clicks", () => {
    const onInterrupt = vi.fn();
    const onOpenSettings = vi.fn();
    const onToggleContinuous = vi.fn();

    render(
      <LiveDialogueStream
        turns={mockTurns}
        agentState="speaking"
        audioLevel={0.5}
        userTitle="Sir"
        onInterrupt={onInterrupt}
        onOpenSettings={onOpenSettings}
        onToggleContinuous={onToggleContinuous}
        isContinuous={false}
      />
    );

    const muteBtn = screen.getByRole("button", { name: /Mute/i });
    fireEvent.click(muteBtn);
    expect(onInterrupt).toHaveBeenCalledTimes(1);

    const keyBtn = screen.getByRole("button", { name: /Configure/i });
    fireEvent.click(keyBtn);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    const continuousBtn = screen.getByRole("button", { name: /LIVE TALK/i });
    fireEvent.click(continuousBtn);
    expect(onToggleContinuous).toHaveBeenCalledTimes(1);
  });

  it("renders a clickable action link pill when turn has linkUrl", () => {
    const turnsWithLink: ConversationTurn[] = [
      {
        id: "turn-link-1",
        sender: "agent",
        text: "Permission granted. Opened https://www.youtube.com in a new browser tab.",
        linkUrl: "https://www.youtube.com",
        timestamp: "11:45 AM",
      },
    ];

    render(
      <LiveDialogueStream
        turns={turnsWithLink}
        agentState="idle"
        audioLevel={0}
        userTitle="Sir"
      />
    );

    const link = screen.getByRole("link", { name: /Open in New Tab/i });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute("href", "https://www.youtube.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders Hands-Free Auto Mode button and triggers onToggleHandsFree callback", () => {
    const onToggleHandsFree = vi.fn();
    const { rerender } = render(
      <LiveDialogueStream
        turns={[]}
        agentState="idle"
        audioLevel={0}
        userTitle="Sir"
        onToggleHandsFree={onToggleHandsFree}
        isHandsFree={true}
      />
    );

    const handsFreeBtn = screen.getByRole("button", { name: /Hands-Free Auto Mode ON/i });
    expect(handsFreeBtn).toBeInTheDocument();
    expect(screen.getByText("AUTO: HEY TEJ")).toBeInTheDocument();
    expect(screen.getByText(/AUTO STANDBY \/\/ SAY "HEY TEJ" TO WAKE/i)).toBeInTheDocument();

    fireEvent.click(handsFreeBtn);
    expect(onToggleHandsFree).toHaveBeenCalledTimes(1);

    // When hands-free is off
    rerender(
      <LiveDialogueStream
        turns={[]}
        agentState="idle"
        audioLevel={0}
        userTitle="Sir"
        onToggleHandsFree={onToggleHandsFree}
        isHandsFree={false}
      />
    );
    expect(screen.getByText("AUTO: OFF")).toBeInTheDocument();
  });

  it("prefers onActivateLiveTalk callback when activating live dialogue", () => {
    const onActivateLiveTalk = vi.fn();
    const onToggleContinuous = vi.fn();

    render(
      <LiveDialogueStream
        turns={[]}
        agentState="idle"
        audioLevel={0}
        userTitle="Sir"
        onActivateLiveTalk={onActivateLiveTalk}
        onToggleContinuous={onToggleContinuous}
        isContinuous={false}
      />
    );

    const liveTalkBtn = screen.getByRole("button", { name: /Activate Live Talk/i });
    fireEvent.click(liveTalkBtn);

    expect(onActivateLiveTalk).toHaveBeenCalledTimes(1);
    expect(onToggleContinuous).not.toHaveBeenCalled();
  });

  it("allows clicking quick suggestion chips to trigger commands", () => {
    const onQuickPrompt = vi.fn();

    render(
      <LiveDialogueStream
        turns={[]}
        agentState="idle"
        audioLevel={0}
        userTitle="Sir"
        onQuickPrompt={onQuickPrompt}
      />
    );

    const chromeChip = screen.getByRole("button", { name: /open Chrome/i });
    fireEvent.click(chromeChip);

    expect(onQuickPrompt).toHaveBeenCalledWith("open Chrome");
  });
});
