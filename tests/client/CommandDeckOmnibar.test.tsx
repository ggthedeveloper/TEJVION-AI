import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CommandDeckOmnibar } from "../../client/src/components/CommandDeckOmnibar.js";

describe("CommandDeckOmnibar", () => {
  it("focuses the omnibar input on Cmd+K / Ctrl+K", () => {
    render(<CommandDeckOmnibar />);
    const input = screen.getByLabelText("Ask TEJVION AI");
    expect(document.activeElement).not.toBe(input);

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(document.activeElement).toBe(input);
  });
});
