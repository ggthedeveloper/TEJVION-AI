import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { JarvisHologram3D } from "../../client/src/components/JarvisHologram3D.js";

describe("3D J.A.R.V.I.S. Hologram (<JarvisHologram3D />)", () => {
  it("renders with fallback standby or WebGL container gracefully in JSDOM", () => {
    const onWakeTej = vi.fn();
    render(
      <JarvisHologram3D
        state="idle"
        audioLevel={0}
        onWakeTej={onWakeTej}
        userTitle="Sir"
      />
    );

    // In JSDOM where WebGL getContext returns null or throws, fallback is rendered
    expect(screen.getByText(/Hologram Engine: WebGL Standby/i)).toBeInTheDocument();
    expect(screen.getByText("T")).toBeInTheDocument();
  });

  it("handles click interaction to trigger wake Tej", () => {
    const onWakeTej = vi.fn();
    render(
      <JarvisHologram3D
        state="listening"
        audioLevel={0.5}
        onWakeTej={onWakeTej}
        userTitle="Gaurav"
      />
    );

    const fallbackCore = screen.getByText("T");
    fireEvent.click(fallbackCore);
    expect(onWakeTej).toHaveBeenCalledTimes(1);
  });
});
