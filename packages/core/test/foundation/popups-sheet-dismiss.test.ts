import { describe, expect, it } from "vite-plus/test";
import {
  DISMISS_DISTANCE,
  FLICK_VELOCITY,
  decideSheetDismiss,
} from "../../src/foundation/popups/sheet-dismiss";
import type { SheetDismissTrigger } from "../../src/foundation/popups/sheet-dismiss";

/** A release at a travel and a speed, in the units the drag model reports them. */
function release(travel: number, velocity = 0): SheetDismissTrigger {
  return { kind: "release", travel, velocity };
}

describe("the distance a finger travels", () => {
  it("closes exactly at the threshold and keeps the sheet a hair below it", () => {
    expect(decideSheetDismiss(release(DISMISS_DISTANCE))).toEqual({
      dismiss: true,
      cause: "distance",
      travel: DISMISS_DISTANCE,
    });
    expect(decideSheetDismiss(release(DISMISS_DISTANCE - 0.1))).toEqual({
      dismiss: false,
      cause: "short",
      travel: DISMISS_DISTANCE - 0.1,
    });
  });

  it("measures toward closing only, so a drag that opens has travelled nowhere", () => {
    expect(decideSheetDismiss(release(-400))).toEqual({
      dismiss: false,
      cause: "short",
      travel: 0,
    });
    expect(decideSheetDismiss(release(0))).toEqual({ dismiss: false, cause: "short", travel: 0 });
  });

  it("treats a travel that is not a number as nothing travelled", () => {
    // An unusable coordinate closes nothing: a guard that let Infinity through
    // as "very far" is how a broken measurement dismisses a sheet.
    for (const travel of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(decideSheetDismiss(release(travel))).toEqual({
        dismiss: false,
        cause: "short",
        travel: 0,
      });
    }
  });
});

describe("the speed it was let go at", () => {
  it("closes on a flick well below the distance threshold", () => {
    expect(decideSheetDismiss(release(6, 1.4))).toEqual({
      dismiss: true,
      cause: "flick",
      travel: 6,
    });
  });

  it("closes at exactly the flick speed and settles just under it", () => {
    expect(decideSheetDismiss(release(6, FLICK_VELOCITY)).cause).toBe("flick");
    expect(decideSheetDismiss(release(6, FLICK_VELOCITY - 0.01))).toEqual({
      dismiss: false,
      cause: "short",
      travel: 6,
    });
  });

  it("does not read a fast upward flick as a dismissal", () => {
    // The mistake a speed-only rule makes: -1.4 is faster than the flick speed
    // and points the other way.
    expect(decideSheetDismiss(release(6, -1.4))).toMatchObject({
      dismiss: false,
      cause: "short",
    });
  });

  it("lets the distance rule win over an upward flick", () => {
    expect(decideSheetDismiss(release(DISMISS_DISTANCE + 20, -2))).toMatchObject({
      dismiss: true,
      cause: "distance",
    });
  });
});

describe("the deliberate triggers", () => {
  it("counts Escape as exactly the distance a finger has to travel", () => {
    const escape = decideSheetDismiss({ kind: "escape" });
    expect(escape).toEqual({
      dismiss: true,
      cause: "deliberate",
      travel: DISMISS_DISTANCE,
    });
    // The same number, one decision: Escape is not a shortcut past the
    // threshold, it is a trigger worth the threshold.
    expect(escape.dismiss).toBe(decideSheetDismiss(release(DISMISS_DISTANCE)).dismiss);
  });

  it("answers Escape, an outside press and an imperative close the same way", () => {
    const answers = (["escape", "outside-press", "close"] as const).map((kind) =>
      decideSheetDismiss({ kind }),
    );
    expect(answers).toEqual([
      { dismiss: true, cause: "deliberate", travel: DISMISS_DISTANCE },
      { dismiss: true, cause: "deliberate", travel: DISMISS_DISTANCE },
      { dismiss: true, cause: "deliberate", travel: DISMISS_DISTANCE },
    ]);
  });

  it("is worth the host's threshold when the host has its own", () => {
    expect(decideSheetDismiss({ kind: "escape" }, { distance: 120 })).toEqual({
      dismiss: true,
      cause: "deliberate",
      travel: 120,
    });
  });
});

describe("a sheet that cannot be dismissed", () => {
  it("refuses the finger and the key with the same answer", () => {
    const refused = { dismiss: false, cause: "refused" };
    expect(decideSheetDismiss(release(900, 3), { dismissible: false })).toEqual({
      ...refused,
      travel: 900,
    });
    expect(decideSheetDismiss({ kind: "escape" }, { dismissible: false })).toEqual({
      ...refused,
      travel: DISMISS_DISTANCE,
    });
    expect(decideSheetDismiss({ kind: "close" }, { dismissible: false })).toEqual({
      ...refused,
      travel: DISMISS_DISTANCE,
    });
  });
});

describe("a host's own numbers", () => {
  it("takes the distance and the flick speed from the policy", () => {
    expect(
      decideSheetDismiss(release(100), { distance: 120 }).dismiss,
    ).toBe(false);
    expect(
      decideSheetDismiss(release(20), { distance: 20 }).cause,
    ).toBe("distance");
    expect(
      decideSheetDismiss(release(30, 0.6), { flickVelocity: 1 }).cause,
    ).toBe("short");
    expect(
      decideSheetDismiss(release(30, 1), { flickVelocity: 1 }).cause,
    ).toBe("flick");
  });
});
