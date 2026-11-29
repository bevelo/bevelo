import { describe, expect, it } from "vite-plus/test";
import {
  focusWithinMessage,
  nextFocusWithin,
  FOCUS_OUTSIDE,
} from "../../src/foundation/focus/announce";
import {
  focusableKeys,
  isFocusable,
  isTabbable,
  nextTabbable,
  tabbableKeys,
} from "../../src/foundation/focus/candidates";
import type { FocusCandidate } from "../../src/foundation/focus/candidates";
import { modalityAfter, showsFocusRing, trackInputModality } from "../../src/foundation/focus/focus-visible";
import { fieldKeepsKey, stepForKey } from "../../src/foundation/focus/keys";
import { focusMemory, restoreTarget } from "../../src/foundation/focus/restoration";
import { spatialNearest } from "../../src/foundation/focus/spatial";
import { moveIndex, rovingStop, rovingTabIndex, rovingTarget } from "../../src/foundation/focus/roving";
import { trapTab } from "../../src/foundation/focus/trap";

const button = (key: string, extra: Partial<FocusCandidate> = {}): FocusCandidate => ({
  key,
  ...extra,
});

describe("isFocusable", () => {
  it("answers for a part with nothing wrong with it", () => {
    expect(isFocusable(button("a"))).toBe(true);
    expect(isFocusable(button("a", { tabIndex: -1 }))).toBe(true);
  });

  it("refuses disabled, hidden and inert parts, and only those", () => {
    expect(isFocusable(button("a", { disabled: true }))).toBe(false);
    expect(isFocusable(button("a", { hidden: true }))).toBe(false);
    expect(isFocusable(button("a", { inert: true }))).toBe(false);
    expect(isFocusable(button("a", { disabled: false, hidden: false, inert: false }))).toBe(true);
  });
});

describe("isTabbable", () => {
  it("is a Tab stop only from tabIndex 0 up", () => {
    expect(isTabbable(button("a"))).toBe(true);
    expect(isTabbable(button("a", { tabIndex: 0 }))).toBe(true);
    expect(isTabbable(button("a", { tabIndex: 3 }))).toBe(true);
    expect(isTabbable(button("a", { tabIndex: -1 }))).toBe(false);
  });

  it("is never a stop when it cannot take focus", () => {
    expect(isTabbable(button("a", { disabled: true }))).toBe(false);
    expect(isTabbable(button("a", { hidden: true }))).toBe(false);
    expect(isTabbable(button("a", { inert: true }))).toBe(false);
  });
});

describe("tabbableKeys", () => {
  it("keeps document order for the stops", () => {
    expect(tabbableKeys([button("a"), button("b"), button("c")])).toEqual(["a", "b", "c"]);
  });

  it("drops what Tab cannot stop on", () => {
    const candidates = [
      button("a"),
      button("gone", { hidden: true }),
      button("off", { disabled: true }),
      button("inert", { inert: true }),
      button("script", { tabIndex: -1 }),
      button("b"),
    ];
    expect(tabbableKeys(candidates)).toEqual(["a", "b"]);
  });

  it("visits positive tabindex stops first, ascending", () => {
    const candidates = [
      button("a"),
      button("two", { tabIndex: 2 }),
      button("b"),
      button("one", { tabIndex: 1 }),
    ];
    expect(tabbableKeys(candidates)).toEqual(["one", "two", "a", "b"]);
  });

  it("keeps document order among equal positive stops", () => {
    const candidates = [button("a"), button("x", { tabIndex: 1 }), button("y", { tabIndex: 1 })];
    expect(tabbableKeys(candidates)).toEqual(["x", "y", "a"]);
  });

  it("takes one Tab press per radio group, the checked one", () => {
    const candidates = [
      button("small", { radioGroup: "size" }),
      button("medium", { radioGroup: "size", checked: true }),
      button("large", { radioGroup: "size" }),
    ];
    expect(tabbableKeys(candidates)).toEqual(["medium"]);
  });

  it("takes the first radio of a group with nothing checked", () => {
    const candidates = [
      button("small", { radioGroup: "size" }),
      button("medium", { radioGroup: "size" }),
    ];
    expect(tabbableKeys(candidates)).toEqual(["small"]);
  });

  it("leaves the group reachable when the checked radio cannot take focus", () => {
    const candidates = [
      button("small", { radioGroup: "size" }),
      button("medium", { radioGroup: "size", checked: true, disabled: true }),
      button("large", { radioGroup: "size" }),
    ];
    expect(tabbableKeys(candidates)).toEqual(["small"]);
  });

  it("keeps two groups apart", () => {
    const candidates = [
      button("s", { radioGroup: "size" }),
      button("m", { radioGroup: "size" }),
      button("red", { radioGroup: "colour" }),
      button("blue", { radioGroup: "colour" }),
    ];
    expect(tabbableKeys(candidates)).toEqual(["s", "red"]);
  });

  it("keeps document order for two stops that share a key", () => {
    const candidates = [button("x", { tabIndex: 1 }), button("y"), button("x", { tabIndex: 1 })];
    expect(tabbableKeys(candidates)).toEqual(["x", "x", "y"]);
  });

  it("answers nothing for an empty list", () => {
    expect(tabbableKeys([])).toEqual([]);
  });
});

describe("focusableKeys", () => {
  it("keeps parts Tab skips, because script can still reach them", () => {
    const candidates = [button("root", { tabIndex: -1 }), button("a"), button("gone", { hidden: true })];
    expect(focusableKeys(candidates)).toEqual(["root", "a"]);
  });
});

describe("nextTabbable", () => {
  const candidates = [button("a"), button("b"), button("c")];

  it("moves to the next stop", () => {
    expect(nextTabbable(candidates, "a")).toBe("b");
  });

  it("wraps at the end unless told not to", () => {
    expect(nextTabbable(candidates, "c")).toBe("a");
    expect(nextTabbable(candidates, "c", { wrap: false })).toBeUndefined();
  });

  it("starts at the first stop when the part it is given is gone", () => {
    expect(nextTabbable(candidates, "vanished")).toBe("a");
    expect(nextTabbable(candidates, null)).toBe("a");
  });

  it("answers undefined when there is nowhere to go", () => {
    expect(nextTabbable([], "a")).toBeUndefined();
    expect(nextTabbable([button("off", { tabIndex: -1 })], null)).toBeUndefined();
  });
});

describe("stepForKey", () => {
  it("moves along the horizontal axis, and follows the reading direction", () => {
    expect(stepForKey("ArrowRight", "horizontal", false)).toBe(1);
    expect(stepForKey("ArrowLeft", "horizontal", false)).toBe(-1);
    expect(stepForKey("ArrowLeft", "horizontal", true)).toBe(1);
    expect(stepForKey("ArrowRight", "horizontal", true)).toBe(-1);
  });

  it("moves along the vertical axis, where reading direction does not apply", () => {
    expect(stepForKey("ArrowDown", "vertical", false)).toBe(1);
    expect(stepForKey("ArrowUp", "vertical", true)).toBe(-1);
  });

  it("moves on either axis when the group says both", () => {
    expect(stepForKey("ArrowDown", "both", false)).toBe(1);
    expect(stepForKey("ArrowUp", "both", false)).toBe(-1);
    expect(stepForKey("ArrowRight", "both", false)).toBe(1);
    expect(stepForKey("ArrowLeft", "both", true)).toBe(1);
    expect(stepForKey("ArrowRight", "both", true)).toBe(-1);
    expect(stepForKey("ArrowLeft", "both", false)).toBe(-1);
  });

  it("takes Home and End on every orientation", () => {
    expect(stepForKey("Home", "horizontal", false)).toBe("first");
    expect(stepForKey("End", "vertical", true)).toBe("last");
    expect(stepForKey("Home", "both", true)).toBe("first");
  });

  it("leaves the other axis and unrelated keys alone", () => {
    expect(stepForKey("ArrowDown", "horizontal", false)).toBeUndefined();
    expect(stepForKey("ArrowLeft", "vertical", false)).toBeUndefined();
    expect(stepForKey("Enter", "horizontal", false)).toBeUndefined();
    expect(stepForKey("PageDown", "both", false)).toBeUndefined();
  });
});

describe("fieldKeepsKey", () => {
  const empty = { start: 0, end: 0, length: 0 };

  it("gives Home and End to the caret", () => {
    expect(fieldKeepsKey("Home", empty)).toBe(true);
    expect(fieldKeepsKey("End", empty)).toBe(true);
  });

  it("gives Up and Down only to a field that uses them", () => {
    const caret = { start: 2, end: 2, length: 5 };
    expect(fieldKeepsKey("ArrowUp", caret)).toBe(false);
    expect(fieldKeepsKey("ArrowDown", { ...caret, usesUpDown: true })).toBe(true);
  });

  it("gives Left and Right to the caret until it reaches the edge it points at", () => {
    expect(fieldKeepsKey("ArrowLeft", { start: 2, end: 2, length: 5 })).toBe(true);
    expect(fieldKeepsKey("ArrowRight", { start: 2, end: 2, length: 5 })).toBe(true);
    expect(fieldKeepsKey("ArrowLeft", { start: 0, end: 0, length: 5 })).toBe(false);
    expect(fieldKeepsKey("ArrowRight", { start: 5, end: 5, length: 5 })).toBe(false);
  });

  it("keeps the arrow while a selection is there to collapse", () => {
    expect(fieldKeepsKey("ArrowLeft", { start: 0, end: 3, length: 5 })).toBe(true);
    expect(fieldKeepsKey("ArrowRight", { start: 2, end: 5, length: 5 })).toBe(true);
  });

  it("swaps Left and Right in right-to-left text", () => {
    expect(fieldKeepsKey("ArrowRight", { start: 0, end: 0, length: 5, rtl: true })).toBe(false);
    expect(fieldKeepsKey("ArrowLeft", { start: 0, end: 0, length: 5, rtl: true })).toBe(true);
  });

  it("keeps nothing for a part with no caret, like a checkbox in a toolbar", () => {
    expect(fieldKeepsKey("ArrowLeft", { start: null, end: null, length: 0 })).toBe(false);
    expect(fieldKeepsKey("ArrowRight", { start: null, end: null, length: 0 })).toBe(false);
  });

  it("keeps no other key", () => {
    expect(fieldKeepsKey("Enter", { start: 1, end: 1, length: 5 })).toBe(false);
    expect(fieldKeepsKey("a", empty)).toBe(false);
  });
});

describe("moveIndex", () => {
  it("steps and clamps at the edges", () => {
    expect(moveIndex(0, 1, 3, false)).toBe(1);
    expect(moveIndex(2, 1, 3, false)).toBe(2);
    expect(moveIndex(0, -1, 3, false)).toBe(0);
    expect(moveIndex(1, -1, 3, false)).toBe(0);
  });

  it("wraps when the group loops", () => {
    expect(moveIndex(2, 1, 3, true)).toBe(0);
    expect(moveIndex(0, -1, 3, true)).toBe(2);
    expect(moveIndex(0, 5, 3, true)).toBe(2);
  });

  it("takes the ends for first and last", () => {
    expect(moveIndex(1, "first", 4, true)).toBe(0);
    expect(moveIndex(1, "last", 4, false)).toBe(3);
  });

  it("enters from the edge a step points at when no index is current", () => {
    expect(moveIndex(-1, 1, 3, false)).toBe(0);
    expect(moveIndex(-1, -1, 3, false)).toBe(2);
    expect(moveIndex(3, 1, 3, false)).toBe(0);
    expect(moveIndex(3, -1, 3, false)).toBe(2);
    expect(moveIndex(Number.NaN, 1, 3, false)).toBe(0);
    expect(moveIndex(Number.POSITIVE_INFINITY, -1, 3, false)).toBe(2);
  });

  it("truncates a fractional index instead of returning one", () => {
    expect(moveIndex(1.7, 1, 5, false)).toBe(2);
    expect(moveIndex(1.7, -1, 5, false)).toBe(0);
  });

  it("answers the first place for a group with no places", () => {
    expect(moveIndex(0, 1, 0, false)).toBe(0);
    expect(moveIndex(0, "last", 0, false)).toBe(0);
    expect(moveIndex(Number.NaN, -1, 0, true)).toBe(0);
  });

  it("stays put in a group of one", () => {
    expect(moveIndex(0, 1, 1, true)).toBe(0);
    expect(moveIndex(0, -1, 1, false)).toBe(0);
  });
});

describe("rovingStop", () => {
  it("opens on the preferred part", () => {
    expect(rovingStop([{ key: "a" }, { key: "b", preferred: true }, { key: "c" }])).toBe("b");
  });

  it("skips a preferred part that cannot be used", () => {
    expect(rovingStop([{ key: "a" }, { key: "b", preferred: true, disabled: true }])).toBe("a");
  });

  it("falls back to the first enabled part, then to the first focusable one", () => {
    expect(rovingStop([{ key: "a", disabled: true }, { key: "b" }])).toBe("b");
    expect(rovingStop([{ key: "a", disabled: true }, { key: "b", focusable: false }])).toBe("a");
  });

  it("keeps the remembered part while it exists and can take focus", () => {
    const items = [{ key: "a", preferred: true }, { key: "b" }];
    expect(rovingStop(items, "b")).toBe("b");
    expect(rovingStop(items, "gone")).toBe("a");
    expect(rovingStop(items, null)).toBe("a");
  });

  it("forgets a remembered part that can no longer take focus", () => {
    const items = [{ key: "a" }, { key: "b", focusable: false }];
    expect(rovingStop(items, "b")).toBe("a");
  });

  it("answers null for a group with nothing in it", () => {
    expect(rovingStop([])).toBeNull();
    expect(rovingStop([{ key: "a", focusable: false }])).toBeNull();
  });
});

describe("rovingTarget", () => {
  const items = [{ key: "a" }, { key: "b" }, { key: "c" }];

  it("moves one part with the arrow and stops at the ends", () => {
    expect(rovingTarget(items, "a", 1)).toBe("b");
    expect(rovingTarget(items, "c", 1)).toBe("c");
    expect(rovingTarget(items, "a", -1)).toBe("a");
  });

  it("wraps when the group loops", () => {
    expect(rovingTarget(items, "c", 1, { loop: true })).toBe("a");
    expect(rovingTarget(items, "a", -1, { loop: true })).toBe("c");
  });

  it("goes to the ends for Home and End", () => {
    expect(rovingTarget(items, "b", "first")).toBe("a");
    expect(rovingTarget(items, "b", "last")).toBe("c");
  });

  it("enters from the edge the key points at when focus is elsewhere", () => {
    expect(rovingTarget(items, "gone", 1)).toBe("a");
    expect(rovingTarget(items, "gone", -1)).toBe("c");
  });

  it("skips parts that cannot take focus without reordering the rest", () => {
    const some = [{ key: "a" }, { key: "b", focusable: false }, { key: "c" }];
    expect(rovingTarget(some, "a", 1)).toBe("c");
    // "b" is not in the group a move can start from, so the arrow enters from
    // the edge it points at rather than stepping off a part that is not there.
    expect(rovingTarget(some, "b", 1)).toBe("a");
  });

  it("walks onto a disabled part, because it can still take focus", () => {
    expect(rovingTarget([{ key: "a" }, { key: "b", disabled: true }], "a", 1)).toBe("b");
  });

  it("answers null when no part can take focus", () => {
    expect(rovingTarget([], "a", 1)).toBeNull();
    expect(rovingTarget([{ key: "a", focusable: false }], "a", 1)).toBeNull();
  });
});

describe("rovingTabIndex", () => {
  it("renders one stop and no more", () => {
    expect(rovingTabIndex("a", "a")).toBe("0");
    expect(rovingTabIndex("b", "a")).toBe("-1");
    expect(rovingTabIndex("a", null)).toBe("-1");
  });
});

describe("trapTab", () => {
  const stops = ["a", "b", "c"];

  it("lets the browser move between the stops", () => {
    expect(trapTab(stops, "b", "forward")).toEqual({ kind: "pass" });
    expect(trapTab(stops, "b", "backward")).toEqual({ kind: "pass" });
  });

  it("wraps at either end", () => {
    expect(trapTab(stops, "c", "forward")).toEqual({ kind: "wrap", to: "a" });
    expect(trapTab(stops, "a", "backward")).toEqual({ kind: "wrap", to: "c" });
  });

  it("pulls focus in from the end the press points at", () => {
    expect(trapTab(stops, null, "forward")).toEqual({ kind: "enter", to: "a" });
    expect(trapTab(stops, null, "backward")).toEqual({ kind: "enter", to: "c" });
    expect(trapTab(stops, "escaped", "forward")).toEqual({ kind: "enter", to: "a" });
    expect(trapTab(stops, "escaped", "backward")).toEqual({ kind: "enter", to: "c" });
  });

  it("holds focus on the root when there is no stop inside", () => {
    expect(trapTab([], "a", "forward")).toEqual({ kind: "hold" });
    expect(trapTab([], null, "backward")).toEqual({ kind: "hold" });
  });

  it("wraps a trap of one stop onto itself", () => {
    expect(trapTab(["only"], "only", "forward")).toEqual({ kind: "wrap", to: "only" });
    expect(trapTab(["only"], "only", "backward")).toEqual({ kind: "wrap", to: "only" });
  });
});

describe("modalityAfter", () => {
  it("follows the user's hands", () => {
    expect(modalityAfter("none", "keydown")).toBe("keyboard");
    expect(modalityAfter("keyboard", "pointerdown")).toBe("pointer");
  });

  it("keeps the previous modality for script focus", () => {
    expect(modalityAfter("keyboard", "programmatic")).toBe("keyboard");
    expect(modalityAfter("pointer", "programmatic")).toBe("pointer");
    expect(modalityAfter("none", "programmatic")).toBe("none");
  });
});

describe("showsFocusRing", () => {
  it("draws a ring for the keyboard and not for a click", () => {
    expect(showsFocusRing("keyboard")).toBe(true);
    expect(showsFocusRing("pointer")).toBe(false);
    expect(showsFocusRing("none")).toBe(false);
  });

  it("draws it on a text field however focus arrived", () => {
    expect(showsFocusRing("pointer", { textEntry: true })).toBe(true);
    expect(showsFocusRing("none", { textEntry: true })).toBe(true);
    expect(showsFocusRing("pointer", { textEntry: false })).toBe(false);
  });

  it("obeys a policy that overrides the heuristic", () => {
    expect(showsFocusRing("pointer", { policy: "always" })).toBe(true);
    expect(showsFocusRing("keyboard", { policy: "never" })).toBe(false);
    expect(showsFocusRing("none", { policy: "always", textEntry: false })).toBe(true);
    expect(showsFocusRing("keyboard", { policy: "auto" })).toBe(true);
  });
});

describe("focusMemory and restoreTarget", () => {
  it("restores the remembered part while it is still there", () => {
    const memory = focusMemory("b", ["a", "b", "c"]);
    expect(restoreTarget(memory, { available: ["a", "b", "c"] })).toEqual({ kind: "focus", key: "b" });
  });

  it("copies the order, so a caller mutating its list does not rewrite the memory", () => {
    const order = ["a", "b"];
    const memory = focusMemory("a", order);
    order.push("c");
    expect(memory.order).toEqual(["a", "b"]);
  });

  it("lands on the next part when the remembered one is gone", () => {
    const memory = focusMemory("b", ["a", "b", "c"]);
    expect(restoreTarget(memory, { available: ["a", "c"] })).toEqual({ kind: "focus", key: "c" });
  });

  it("lands on the previous part when nothing after it survived", () => {
    const memory = focusMemory("c", ["a", "b", "c"]);
    expect(restoreTarget(memory, { available: ["a", "b"] })).toEqual({ kind: "focus", key: "b" });
  });

  it("falls back to the container, then to nothing", () => {
    const memory = focusMemory("b", ["a", "b"]);
    expect(restoreTarget(memory, { available: [] })).toEqual({ kind: "skip", reason: "nothing" });
    expect(restoreTarget(memory, { available: [], container: true })).toEqual({ kind: "container" });
    expect(restoreTarget(focusMemory(null, []), { available: [], container: true })).toEqual({
      kind: "container",
    });
  });

  it("skips a part that already has focus, so a second restore is a no-op", () => {
    const memory = focusMemory("b", ["a", "b"]);
    expect(restoreTarget(memory, { available: ["a", "b"], active: "b" })).toEqual({
      kind: "skip",
      reason: "already-focused",
    });
  });

  it("leaves focus alone when it moved for a reason", () => {
    const memory = focusMemory("b", ["a", "b"]);
    expect(restoreTarget(memory, { available: ["a", "b"], active: "a" })).toEqual({
      kind: "skip",
      reason: "moved",
    });
    expect(restoreTarget(memory, { available: ["a", "b"], elsewhere: true })).toEqual({
      kind: "skip",
      reason: "moved",
    });
    expect(
      restoreTarget(focusMemory(null, []), { available: [], container: true, elsewhere: true }),
    ).toEqual({ kind: "skip", reason: "moved" });
    expect(
      restoreTarget(focusMemory(null, []), { available: [], container: true, active: "a" }),
    ).toEqual({ kind: "skip", reason: "moved" });
  });

  it("does not land on a part that appeared after focus left", () => {
    const memory = focusMemory("b", ["a", "b"]);
    expect(restoreTarget(memory, { available: ["new", "a"] })).toEqual({ kind: "focus", key: "a" });
  });

  it("answers nothing for a memory whose part was never in its order", () => {
    expect(restoreTarget(focusMemory("x", []), { available: ["a"] })).toEqual({
      kind: "skip",
      reason: "nothing",
    });
  });
});

describe("focusWithinMessage", () => {
  it("names the region, with its role first", () => {
    expect(focusWithinMessage("Details", "dialog")).toBe("dialog, Details");
    expect(focusWithinMessage("Shipping")).toBe("Shipping");
  });

  it("trims, and is silent without a name", () => {
    expect(focusWithinMessage("  Details  ", "  dialog  ")).toBe("dialog, Details");
    expect(focusWithinMessage(undefined, "dialog")).toBeUndefined();
    expect(focusWithinMessage("   ", "dialog")).toBeUndefined();
    expect(focusWithinMessage("", "")).toBeUndefined();
  });

  it("keeps a name in any script intact", () => {
    expect(focusWithinMessage("詳細", "dialog")).toBe("dialog, 詳細");
    expect(focusWithinMessage("Résumé", "region")).toBe("region, Résumé");
  });
});

describe("nextFocusWithin", () => {
  it("announces a region on entry", () => {
    const first = nextFocusWithin(FOCUS_OUTSIDE, { kind: "enter", label: "Details", role: "dialog" });
    expect(first.message).toBe("dialog, Details");
    expect(first.state.inside).toBe(true);
  });

  it("stays silent on a move inside the region", () => {
    const entered = nextFocusWithin(FOCUS_OUTSIDE, { kind: "enter", label: "Details" });
    const within = nextFocusWithin(entered.state, { kind: "within" });
    expect(within.message).toBeUndefined();
    expect(within.state.inside).toBe(true);
  });

  it("stays silent for a second entry event for the same arrival", () => {
    const entered = nextFocusWithin(FOCUS_OUTSIDE, { kind: "enter", label: "Details" });
    const again = nextFocusWithin(entered.state, { kind: "enter", label: "Details" });
    expect(again.message).toBeUndefined();
    expect(again.state.inside).toBe(true);
  });

  it("announces again after leaving", () => {
    const entered = nextFocusWithin(FOCUS_OUTSIDE, { kind: "enter", label: "Details" });
    const left = nextFocusWithin(entered.state, { kind: "leave" });
    expect(left.state.inside).toBe(false);
    const back = nextFocusWithin(left.state, { kind: "enter", label: "Details" });
    expect(back.message).toBe("Details");
  });

  it("takes an entry with no name in silence, and still counts as inside", () => {
    const entered = nextFocusWithin(FOCUS_OUTSIDE, { kind: "enter", label: undefined });
    expect(entered.message).toBeUndefined();
    expect(entered.state.inside).toBe(true);
  });

  it("leaves a state that was never entered without complaint", () => {
    const left = nextFocusWithin(FOCUS_OUTSIDE, { kind: "leave" });
    expect(left.state.inside).toBe(false);
    expect(left.message).toBeUndefined();
  });
});


describe("spatialNearest", () => {
  it("chooses the nearest candidate in the requested direction only", () => {
    expect(spatialNearest({ x: 0, y: 0 }, [
      { x: -10, y: 0 },
      { x: 20, y: 0 },
      { x: 10, y: 0 },
    ], "right")).toBe(2);
    expect(spatialNearest({ x: 0, y: 0 }, [{ x: 0, y: -10 }], "down")).toBe(-1);
  });

  it("prefers alignment over a slightly closer diagonal and keeps order on ties", () => {
    expect(spatialNearest({ x: 0, y: 0 }, [
      { x: 10, y: 8 },
      { x: 11, y: 0 },
    ], "right")).toBe(1);
    expect(spatialNearest({ x: 0, y: 0 }, [
      { x: 10, y: 0 },
      { x: 10, y: 0 },
    ], "right")).toBe(0);
  });
});

describe("trackInputModality", () => {
  it("starts at none and only trusted events move it", () => {
    const tracker = trackInputModality(document);
    expect(tracker.current).toBe("none");
    // Synthetic events are not user input: the agent's dispatchEvent must
    // not stamp itself as keyboard or pointer.
    document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true }));
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(tracker.current).toBe("none");
    tracker.dispose();
  });

  it("subscribes and disposes cleanly", () => {
    const tracker = trackInputModality(document);
    const seen: string[] = [];
    const off = tracker.subscribe((m) => seen.push(m));
    off();
    tracker.dispose();
    expect(seen).toEqual([]);
  });
});
