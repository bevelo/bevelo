import { describe, expect, it } from "vite-plus/test";
import {
  isPanelVisible,
  panelPresence,
  phaseAfter,
} from "../../src/foundation/disclosure";

describe("phaseAfter", () => {
  it("opens through the opening phase when the panel animates", () => {
    expect(phaseAfter("closed", { kind: "open" })).toBe("opening");
    expect(phaseAfter("closing", { kind: "open" })).toBe("opening");
    expect(phaseAfter("open", { kind: "open" })).toBe("open");
  });

  it("skips the opening phase without an animation", () => {
    expect(phaseAfter("closed", { kind: "open" }, { animate: false })).toBe("open");
    expect(phaseAfter("closing", { kind: "open" }, { animate: false })).toBe("open");
  });

  it("closes through the closing phase when the panel animates", () => {
    expect(phaseAfter("open", { kind: "close" })).toBe("closing");
    expect(phaseAfter("opening", { kind: "close" })).toBe("closing");
    expect(phaseAfter("closed", { kind: "close" })).toBe("closed");
  });

  it("skips the closing phase without an animation", () => {
    expect(phaseAfter("open", { kind: "close" }, { animate: false })).toBe("closed");
    expect(phaseAfter("opening", { kind: "close" }, { animate: false })).toBe("closed");
  });

  it("settles on the phase whose animation ended", () => {
    expect(phaseAfter("opening", { kind: "enter-end" })).toBe("open");
    expect(phaseAfter("closing", { kind: "exit-end" })).toBe("closed");
    expect(phaseAfter("open", { kind: "enter-end" })).toBe("open");
    expect(phaseAfter("closed", { kind: "exit-end" })).toBe("closed");
  });

  it("ignores an end event for an animation that was interrupted", () => {
    // The panel was reopened while its exit was running: the exit's end must not
    // close it again.
    expect(phaseAfter("opening", { kind: "exit-end" })).toBe("opening");
    expect(phaseAfter("closing", { kind: "enter-end" })).toBe("closing");
    expect(phaseAfter("open", { kind: "exit-end" })).toBe("open");
  });
});

describe("isPanelVisible", () => {
  it("is everything but closed", () => {
    expect(isPanelVisible("opening")).toBe(true);
    expect(isPanelVisible("open")).toBe(true);
    expect(isPanelVisible("closing")).toBe(true);
    expect(isPanelVisible("closed")).toBe(false);
  });
});

describe("panelPresence", () => {
  it("keeps an opening or open panel mounted, visible and interactive", () => {
    for (const phase of ["opening", "open"] as const) {
      expect(panelPresence(phase)).toEqual({
        phase,
        state: "open",
        mounted: true,
        hidden: false,
        inert: false,
      });
    }
  });

  it("keeps a closing panel painted but out of reach", () => {
    expect(panelPresence("closing")).toEqual({
      phase: "closing",
      state: "closed",
      mounted: true,
      hidden: false,
      inert: true,
    });
  });

  it("unmounts a closed panel by default", () => {
    expect(panelPresence("closed")).toEqual({
      phase: "closed",
      state: "closed",
      mounted: false,
      hidden: true,
      inert: true,
    });
  });

  it("keeps a closed panel mounted and hidden when the host retains it", () => {
    expect(panelPresence("closed", { keepMounted: true })).toEqual({
      phase: "closed",
      state: "closed",
      mounted: true,
      hidden: true,
      inert: true,
    });
  });

  it("never hides a panel that is animating out", () => {
    expect(panelPresence("closing", { keepMounted: true }).hidden).toBe(false);
  });
});
