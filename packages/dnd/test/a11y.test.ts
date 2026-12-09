import { describe, expect, it } from "vite-plus/test";
import { announcement, defaultMessages, handleAttributes } from "../src/pure/a11y";
import { dragReducer, idle, noModifiers } from "../src/pure/state";
import { boardZones, carrySelection, operations } from "../src/pure/plugins";
import type { DragInput, DragLayout } from "../src/pure/state";
import { layoutOf, listZone, rowCentre, treeZone } from "./drag-fixtures";

const label = (key: string) => key.toUpperCase();
const step = (direction: Extract<DragInput, { type: "step" }>["direction"]): DragInput => ({ type: "step", direction });
const lift = (layout: DragLayout, primary: string, index: number, left = 0): DragInput => ({
  type: "start",
  ids: [primary],
  primary,
  input: "keyboard",
  pointer: rowCentre(index, left),
  layout,
  modifiers: noModifiers,
});

describe("announcement", () => {
  const reduce = dragReducer<"move">({ plugins: [boardZones(), operations(["move"]), { carry: carrySelection }], policy: ({ gap }) => (gap?.zoneId === "archive" ? null : "move") });
  const board = layoutOf(listZone("todo", ["a", "b", "c"]), listZone("archive", ["z"], 200));
  const lifted = reduce(idle, lift(board, "b", 1));
  const moved = reduce(lifted, step("next"));

  it("says lift, move, blocked, drop and cancel", () => {
    const say = (prev: typeof idle | typeof lifted, next: typeof lifted) => announcement(prev, next, defaultMessages, label);
    expect(say(idle, lifted)).toBe("Picked up B, position 2 of 3.");
    expect(say(lifted, moved)).toBe("B, moved position 3 of 3.");
    const blocked = reduce(moved, step("zone-next"));
    expect(say(moved, blocked)).toBe("B cannot be dropped here.");
    expect(say(moved, reduce(moved, { type: "drop" }))).toBe("B dropped, moved position 3 of 3.");
    expect(say(moved, reduce(moved, { type: "cancel", reason: "escape" }))).toBe("Drag cancelled. B returned to its starting position.");
  });

  it("says nothing when no target or operation changed", () => {
    expect(announcement(lifted, lifted, defaultMessages, label)).toBeUndefined();
    expect(announcement(idle, idle, defaultMessages, label)).toBeUndefined();
  });

  it("names the parent and level in a tree", () => {
    const outline = layoutOf(treeZone("doc", [["t", 0], ["u", 1], ["p", 0]]));
    const start = reduce(idle, lift(outline, "p", 2, 0));
    const indented = reduce(start, step("indent"));
    expect(announcement(start, indented, defaultMessages, label)).toBe("P, moved into T, position 2 of 2, level 2.");
  });
});

describe("handleAttributes", () => {
  it("marks the lifted handle pressed", () => {
    const reduce = dragReducer<"move">({ plugins: [boardZones(), operations(["move"]), { carry: carrySelection }] });
    const lifted = reduce(idle, lift(layoutOf(listZone("todo", ["a", "b"])), "a", 0));
    expect(handleAttributes(lifted, "a", "instr")).toEqual({
      role: "button",
      tabindex: "0",
      "aria-roledescription": "draggable",
      "aria-describedby": "instr",
      "aria-pressed": "true",
    });
    expect(handleAttributes(lifted, "b", "instr")["aria-pressed"]).toBe("false");
    expect(handleAttributes(idle, "a", "instr")["aria-pressed"]).toBe("false");
  });
});
