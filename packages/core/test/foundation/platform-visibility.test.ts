import { describe, expect, it } from "vite-plus/test";
import {
  crossedVisibility,
  visibilityPolicy,
  visibilityState,
} from "../../../dom/src/foundation/platform/visibility";

describe("visibilityState", () => {
  it("is visible with no signals, which is the default a page starts in", () => {
    expect(visibilityState({})).toBe("visible");
    expect(visibilityState({ intersecting: true })).toBe("visible");
  });

  it("is off screen when the box is not intersecting", () => {
    expect(visibilityState({ intersecting: false })).toBe("offscreen");
  });

  it("is hidden when the document is hidden, whatever the box says", () => {
    expect(visibilityState({ documentHidden: true, intersecting: false })).toBe("hidden");
  });

  it("is frozen even when the document also claims to be hidden", () => {
    expect(visibilityState({ pageFrozen: true, documentHidden: true, intersecting: false })).toBe("frozen");
  });

  it("does not let a box measurement talk it out of a frozen page", () => {
    expect(visibilityState({ pageFrozen: true, intersecting: true })).toBe("frozen");
  });
});

describe("visibilityPolicy", () => {
  it("allows everything on screen", () => {
    expect(visibilityPolicy({})).toEqual({
      state: "visible",
      animates: true,
      measures: true,
      polls: true,
      acceptsFocus: true,
      announces: true,
    });
  });

  it("stops animation off screen but keeps measuring and announcing", () => {
    expect(visibilityPolicy({ intersecting: false })).toEqual({
      state: "offscreen",
      animates: false,
      measures: true,
      polls: false,
      acceptsFocus: true,
      announces: true,
    });
  });

  it("polls off screen only when asked", () => {
    expect(visibilityPolicy({ intersecting: false }, { offscreenPolling: true }).polls).toBe(true);
    expect(visibilityPolicy({ intersecting: false }, { offscreenPolling: false }).polls).toBe(false);
  });

  it("stops everything in a hidden tab except measuring what is already laid out", () => {
    const hidden = visibilityPolicy({ documentHidden: true });
    expect(hidden.state).toBe("hidden");
    expect(hidden.animates).toBe(false);
    expect(hidden.measures).toBe(false);
    expect(hidden.polls).toBe(false);
    expect(hidden.acceptsFocus).toBe(false);
    expect(hidden.announces).toBe(false);
  });

  it("does nothing at all on a frozen page", () => {
    expect(visibilityPolicy({ pageFrozen: true })).toEqual({
      state: "frozen",
      animates: false,
      measures: false,
      polls: false,
      acceptsFocus: false,
      announces: false,
    });
  });

  it("keeps off-screen polling off on a frozen page even when it was asked for", () => {
    expect(visibilityPolicy({ pageFrozen: true }, { offscreenPolling: true }).polls).toBe(false);
  });
});

describe("crossedVisibility", () => {
  it("enters on the first visible pixel and leaves on the last", () => {
    expect(crossedVisibility(false, 0.01)).toBe("entered");
    expect(crossedVisibility(false, 0)).toBe("unchanged");
    expect(crossedVisibility(true, 0)).toBe("left");
    expect(crossedVisibility(true, 0.5)).toBe("unchanged");
  });

  it("holds a band between the thresholds, so a fold does not flap", () => {
    const options = { enterAt: 0.5, exitAt: 0.2 };
    expect(crossedVisibility(false, 0.4, options)).toBe("unchanged");
    expect(crossedVisibility(false, 0.6, options)).toBe("entered");
    expect(crossedVisibility(true, 0.3, options)).toBe("unchanged");
    expect(crossedVisibility(true, 0.1, options)).toBe("left");
  });

  it("pulls the exit down to the entry when a host writes them the wrong way round", () => {
    const inverted = { enterAt: 0.2, exitAt: 0.8 };
    expect(crossedVisibility(true, 0.3, inverted)).toBe("unchanged");
    expect(crossedVisibility(true, 0.1, inverted)).toBe("left");
  });

  it("answers unchanged for a ratio it cannot read", () => {
    expect(crossedVisibility(true, Number.NaN)).toBe("unchanged");
    expect(crossedVisibility(false, Number.NaN)).toBe("unchanged");
  });

  it("refuses a threshold outside the range a ratio can have", () => {
    expect(crossedVisibility(false, 0.5, { enterAt: -1 })).toBe("entered");
    // A threshold a ratio can never reach is refused to 0, so any visible pixel
    // enters: a component must not be left invisible because of a typo.
    expect(crossedVisibility(false, 0.5, { enterAt: 2 })).toBe("entered");
    expect(crossedVisibility(true, 0.5, { exitAt: Number.NaN })).toBe("unchanged");
  });
});
