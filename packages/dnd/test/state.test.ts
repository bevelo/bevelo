import { describe, expect, it } from "vite-plus/test";
import {
  dragReducer,
  hitTest,
  idle,
  isDragged,
  noModifiers,
  operationFor,
  placeholderOf,
  resultOf,
  shiftOf,
  zoneFlags,
} from "../src/pure/state";
import { boardZones, carrySelection, operations } from "../src/pure/plugins";
import { entityZones } from "../src/pure/entity-zones";
import type { DragConfig, DragInput, DragLayout, DragState, Operation } from "../src/pure/state";
import { trackFromRects } from "@bevelo/runtime/geometry";
import { ROW, layoutOf, listZone, rowCentre, treeZone } from "./drag-fixtures";

const list = layoutOf(listZone("list", ["A", "B", "C", "D"]));
const board = layoutOf(listZone("todo", ["A", "B", "C", "D"]), listZone("done", ["X", "Y"], 200));
const alt = { ...noModifiers, alt: true };

function startOn(
  layout: DragLayout,
  primary: string,
  at: { x: number; y: number },
  extra: Partial<Extract<DragInput, { type: "start" }>> = {},
): DragInput {
  return { type: "start", ids: [primary], primary, input: "pointer", pointer: at, layout, modifiers: noModifiers, ...extra };
}

const move = (x: number, y: number): DragInput => ({ type: "move", pointer: { x, y } });

function dragging<Op extends Operation>(state: DragState<Op>) {
  if (state.phase !== "dragging") throw new Error("expected dragging, got " + state.phase);
  return state;
}

describe("dragReducer phases", () => {
  const config: DragConfig<"move"> = { plugins: [boardZones(), operations(["move"]), { carry: carrySelection }] };
  const reduce = dragReducer(config);

  it("lifts onto the source's own placement, which drops as nothing", () => {
    const state = dragging(reduce(idle, startOn(list, "B", rowCentre(1))));
    expect(state.source.ids).toEqual(["B"]);
    expect(state.source.from).toEqual([{ parentId: "list", before: "C" }]);
    expect(state.target).toMatchObject({ kind: "gap", index: 1, placement: { parentId: "list", before: "C" } });
    expect(resultOf(state)).toBeNull();
  });

  it("ignores a start whose primary is in no zone", () => {
    expect(reduce(idle, startOn(list, "nope", rowCentre(1)))).toBe(idle);
  });

  it("returns the same reference for every non-start input while idle", () => {
    const inputs: DragInput[] = [
      move(1, 1),
      { type: "layout", layout: list },
      { type: "modifiers", modifiers: alt },
      { type: "step", direction: "next" },
      { type: "drop" },
      { type: "cancel", reason: "escape" },
      { type: "settled" },
    ];
    for (const input of inputs) expect(reduce(idle, input)).toBe(idle);
  });

  it("drops once: a second drop in dropping is ignored, settled returns to idle", () => {
    const lifted = reduce(idle, startOn(list, "B", rowCentre(1)));
    const over = reduce(lifted, move(50, 3 * ROW + 15));
    const dropped = reduce(over, { type: "drop" });
    expect(dropped).toMatchObject({
      phase: "dropping",
      result: { operation: "move", zone: "list", ids: ["B"], to: { parentId: "list", before: null } },
    });
    expect(reduce(dropped, { type: "drop" })).toBe(dropped);
    expect(reduce(dropped, move(0, 0))).toBe(dropped);
    expect(reduce(dropped, { type: "cancel", reason: "escape" })).toBe(dropped);
    expect(reduce(dropped, { type: "settled" })).toBe(idle);
  });

  it("cancels (escape) to a null result", () => {
    const lifted = reduce(idle, startOn(list, "B", rowCentre(1)));
    const over = reduce(lifted, move(50, 3 * ROW + 15));
    expect(resultOf(over)).not.toBeNull();
    expect(reduce(over, { type: "cancel", reason: "escape" })).toMatchObject({ phase: "dropping", result: null });
  });

  it("starts again during dropping and ignores start while dragging", () => {
    const lifted = reduce(idle, startOn(list, "B", rowCentre(1)));
    expect(reduce(lifted, startOn(list, "C", rowCentre(2)))).toBe(lifted);
    const dropping = reduce(lifted, { type: "cancel", reason: "escape" });
    const again = dragging(reduce(dropping, startOn(list, "C", rowCentre(2))));
    expect(again.source.primary).toBe("C");
  });

  it("cancels when a layout no longer holds the primary", () => {
    const lifted = reduce(idle, startOn(list, "B", rowCentre(1)));
    const gone = reduce(lifted, { type: "layout", layout: layoutOf(listZone("list", ["A", "C", "D"])) });
    expect(gone).toMatchObject({ phase: "dropping", result: null, outcome: { type: "cancel", reason: "unmounted" } });
  });

  it("returns the same reference when a move changes nothing", () => {
    const lifted = reduce(idle, startOn(list, "B", rowCentre(1)));
    expect(reduce(lifted, move(rowCentre(1).x, rowCentre(1).y))).toBe(lifted);
    expect(reduce(lifted, { type: "modifiers", modifiers: noModifiers })).toBe(lifted);
    expect(reduce(lifted, { type: "step", direction: "next" })).toBe(lifted);
  });
});

describe("pointer hits", () => {
  const config: DragConfig<"move"> = { plugins: [boardZones(), operations(["move"]), { carry: carrySelection }] };
  const reduce = dragReducer(config);
  const lifted = reduce(idle, startOn(list, "B", rowCentre(1)));

  it("swaps a neighbour once the preview's leading edge passes its midpoint, plus hysteresis", () => {
    // C spans 40..60 with its midpoint at 50; B's preview leading edge rides 10 px below its
    // centre, so the raw swap point is a centre of 40 and the hysteresis margin pushes it past 48.
    const before = dragging(reduce(lifted, move(50, 39)));
    expect(before.hit?.gap).toBe(1);
    const near = dragging(reduce(before, move(50, 45)));
    expect(near.hit?.gap).toBe(1);
    const past = dragging(reduce(near, move(50, 49)));
    expect(past.hit?.gap).toBe(2);
    expect(resultOf(past)).toMatchObject({ to: { parentId: "list", before: "D" }, from: [{ before: "C" }] });
  });

  it("keeps the previous zone until the preview penetrates the next one", () => {
    // Columns 4 px apart: todo spans x 0..100, done 104..204.
    const adjacent = layoutOf(listZone("todo", ["A", "B", "C", "D"]), listZone("done", ["X", "Y"], 104));
    const lifted = reduce(idle, startOn(adjacent, "B", rowCentre(1)));
    const edge = dragging(reduce(lifted, move(106, 30)));
    expect(edge.hit?.zoneId).toBe("todo");
    const inside = dragging(reduce(edge, move(120, 30)));
    expect(inside.hit?.zoneId).toBe("done");
    expect(resultOf(inside)).toMatchObject({ zone: "done", from: [{ parentId: "todo" }] });
  });

  it("uses the true pointer for zone ownership when an edge grab moves the preview centre elsewhere", () => {
    const adjacent = layoutOf(listZone("todo", ["A", "B", "C", "D"]), listZone("done", ["X", "Y"], 104));
    const lifted = reduce(idle, startOn(adjacent, "B", { x: 1, y: 30 }));
    const state = dragging(reduce(lifted, move(90, 30)));
    expect(state.pointer).toEqual({ x: 90, y: 30 });
    expect(state.hit?.zoneId).toBe("todo");
  });

  it("lets a zone project slots from the true pointer instead of the preview centre", () => {
    const pointerProjected = layoutOf({ ...listZone("list", ["A", "B", "C", "D"]), hitPoint: "pointer" as const });
    const reduce = dragReducer<"move">({});
    const lifted = reduce(idle, startOn(pointerProjected, "B", { x: 50, y: 21 }));
    const state = dragging(reduce(lifted, move(50, 50)));
    expect(state.hit?.gap).toBe(1);
    const centred = layoutOf(listZone("list", ["A", "B", "C", "D"]));
    const control = dragging(reduce(reduce(idle, startOn(centred, "B", { x: 50, y: 21 })), move(50, 50)));
    expect(control.hit?.gap).toBe(2);
  });

  it("makes the only row of an entered list give way wherever the drag was grabbed", () => {
    const stacked = layoutOf(
      { ...listZone("up", ["X"]), frame: { x: 0, y: 0, width: 100, height: 20 } },
      { ...listZone("down", ["D"]), frame: { x: 0, y: 40, width: 100, height: 20 }, origin: { x: 0, y: 40 } },
    );
    const reduce = dragReducer<"move">({ hysteresis: 2, plugins: [boardZones()] });
    for (const grab of [2, 10, 18]) {
      let state = reduce(idle, startOn(stacked, "D", { x: 50, y: 40 + grab }));
      for (let top = 39; top >= 1; top -= 1) state = reduce(state, move(50, top + grab));
      expect(dragging(state).hit).toMatchObject({ zoneId: "up", gap: 0 });
    }
  });

  it("reaches the end of a list with no room below its rows, wherever the drag was grabbed", () => {
    const tight = { ...listZone("tight", ["X", "Y"], 200), frame: { x: 200, y: 0, width: 100, height: 40 } };
    const layout = layoutOf(listZone("from", ["A", "B"]), tight);
    const byEntity = entityZones({ rank: () => 0 });
    for (const plugin of [boardZones(), byEntity]) {
      const reduce = dragReducer<"move">({ plugins: [plugin] });
      for (const grab of [2, 10, 18]) {
        let state = reduce(idle, startOn(layout, "A", { x: 50, y: grab }));
        for (let top = 0; top <= 40; top += 1) state = reduce(state, move(250, top + grab));
        expect(dragging(state).hit).toMatchObject({ zoneId: "tight", gap: 2 });
        expect(dragging(reduce(state, move(250, 40 + 20 + 9 + grab))).hit).toBeNull();
      }
    }
  });

  it("keeps the source list's spacing in a list of one row", () => {
    const spaced = (keys: readonly string[]) =>
      trackFromRects(keys, (key) => ({ x: 0, y: keys.indexOf(key) * 24, width: 100, height: 20 }), "y", 1);
    const layout = layoutOf(
      { ...listZone("one", ["X"]), track: spaced(["X"]) },
      { ...listZone("many", ["A", "B"], 200), track: spaced(["A", "B"]) },
    );
    const reduce = dragReducer<"move">({ plugins: [boardZones()] });
    const lifted = reduce(idle, startOn(layout, "A", { x: 250, y: 10 }));
    expect(shiftOf(reduce(lifted, move(50, 10)), "X")).toEqual({ x: 0, y: 24 });
    expect(placeholderOf(reduce(lifted, move(50, 40)))).toMatchObject({ index: 1, start: 24 });
  });

  it("hits nothing outside every zone, so the drop cancels", () => {
    const away = dragging(reduce(lifted, move(800, 800)));
    expect(away.hit).toBeNull();
    expect(away.target).toBeNull();
    expect(reduce(away, { type: "drop" })).toMatchObject({ result: null });
  });

  it("hitTest skips carried rows when counting gaps", () => {
    const hit = hitTest(list, { x: 50, y: 75 }, null, 8, new Set(["B"]));
    expect(hit).toEqual({ zoneId: "list", gap: 3, item: { key: "D", index: 3, part: "after" } });
  });

  it("carries registered interaction identities through policy and the drop result", () => {
    const zoneEntity = { type: "document", scope: "page-1" } as const;
    const sourceEntity = { type: "block", scope: "page-1" } as const;
    const typed = layoutOf({ ...listZone("doc", ["A", "B", "C"]), entity: zoneEntity });
    const proposals: unknown[] = [];
    const reduce = dragReducer<"move">({
      policy: (proposal) => {
        proposals.push(proposal);
        return "move";
      },
    });
    const lifted = reduce(idle, startOn(typed, "B", rowCentre(1), { entity: sourceEntity }));
    const over = dragging(reduce(lifted, move(50, 65)));
    expect(over.source.entity).toBe(sourceEntity);
    expect(proposals.at(-1)).toMatchObject({ targetZoneEntity: zoneEntity });
    expect(resultOf(over)).toMatchObject({ sourceEntity, targetZoneEntity: zoneEntity });
  });
});

describe("operations and policy", () => {
  it("operationFor maps platform modifiers to an allowed operation", () => {
    const ops: Operation[] = ["move", "copy", "link"];
    expect(operationFor(noModifiers, ops)).toBe("move");
    expect(operationFor(alt, ops)).toBe("copy");
    expect(operationFor({ ...noModifiers, alt: true, meta: true }, ops)).toBe("link");
    expect(operationFor(alt, ["move"])).toBe("move");
    expect(operationFor(noModifiers, [])).toBeNull();
  });

  it("Alt toggles copy without moving the pointer", () => {
    const reduce = dragReducer<"move" | "copy">({ plugins: [boardZones(), operations(["move", "copy"]), { carry: carrySelection }] });
    const over = reduce(reduce(idle, startOn(list, "B", rowCentre(1))), move(50, 3 * ROW + 15));
    const copying = dragging(reduce(over, { type: "modifiers", modifiers: alt }));
    expect(copying.operation).toBe("copy");
    expect(copying.pointer).toBe(dragging(over).pointer);
    expect(copying.hit).toBe(dragging(over).hit);
    expect(resultOf(copying)).toMatchObject({ operation: "copy", ids: ["B"], to: { before: null } });
    const back = dragging(reduce(copying, { type: "modifiers", modifiers: noModifiers }));
    expect(back.operation).toBe("move");
  });

  it("a copy onto the source's own placement still drops", () => {
    const reduce = dragReducer<"move" | "copy">({ plugins: [boardZones(), operations(["move", "copy"]), { carry: carrySelection }] });
    const lifted = reduce(idle, startOn(list, "B", rowCentre(1), { modifiers: alt }));
    expect(resultOf(lifted)).toMatchObject({ operation: "copy", to: { before: "C" } });
  });

  it("a policy that returns null rejects the drop", () => {
    const reduce = dragReducer<"move">({
      plugins: [boardZones(), operations(["move"]), { carry: carrySelection }],
      policy: ({ gap }) => (gap?.zoneId === "done" ? null : "move"),
    });
    const lifted = reduce(idle, startOn(board, "B", rowCentre(1)));
    const over = dragging(reduce(lifted, move(250, 30)));
    expect(zoneFlags(over, "done")).toEqual({ over: true, source: false, operation: null });
    expect(over.target).toBeNull();
    expect(reduce(over, { type: "drop" })).toMatchObject({ phase: "dropping", result: null });
  });

  it("drops an operation the config does not allow", () => {
    const reduce = dragReducer<"move">({ plugins: [boardZones(), operations(["move"]), { carry: carrySelection }], policy: () => "copy" as "move" });
    const state = dragging(reduce(idle, startOn(list, "B", rowCentre(1))));
    expect(state.operation).toBeNull();
  });

  it("swap with two ids is null; with one id it targets the item", () => {
    const config: DragConfig<"move" | "swap"> = { plugins: [boardZones(), operations(["move", "swap"]), { carry: carrySelection }], policy: () => "swap" };
    const reduce = dragReducer(config);
    const two = dragging(reduce(idle, startOn(list, "A", rowCentre(0), { ids: ["A", "C"] })));
    expect(two.operation).toBeNull();
    const one = dragging(reduce(reduce(idle, startOn(list, "A", rowCentre(0))), move(50, 50)));
    expect(one.target).toMatchObject({ kind: "item", key: "C" });
    expect(resultOf(one)).toEqual({
      operation: "swap",
      zone: "list",
      ids: ["A"],
      from: [{ parentId: "list", before: "B" }],
      with: "C",
      withFrom: { parentId: "list", before: "D" },
    });
    expect(shiftOf(one, "C")).toEqual({ x: 0, y: -2 * ROW });
    expect(shiftOf(one, "B")).toEqual({ x: 0, y: 0 });
    expect(placeholderOf(one)).toBeNull();
  });

  it("link targets the item and shifts nothing", () => {
    const reduce = dragReducer<"link">({ plugins: [boardZones(), operations(["link"]), { carry: carrySelection }] });
    const over = dragging(reduce(reduce(idle, startOn(list, "A", rowCentre(0))), move(50, 50)));
    expect(resultOf(over)).toEqual({ operation: "link", zone: "list", ids: ["A"], from: [{ parentId: "list", before: "B" }], onto: "C" });
    expect(shiftOf(over, "D")).toEqual({ x: 0, y: 0 });
  });
});

describe("derived preview", () => {
  const reduce = dragReducer<"move" | "copy">({ plugins: [boardZones(), operations(["move", "copy"]), { carry: carrySelection }] });
  const lifted = reduce(idle, startOn(list, "B", rowCentre(1)));
  const beforeD = dragging(reduce(lifted, move(50, 59)));

  it("a move closes the origin and opens the gap", () => {
    expect(shiftOf(beforeD, "A")).toEqual({ x: 0, y: 0 });
    expect(shiftOf(beforeD, "C")).toEqual({ x: 0, y: -ROW });
    expect(shiftOf(beforeD, "D")).toEqual({ x: 0, y: 0 });
    expect(shiftOf(beforeD, "B")).toEqual({ x: 0, y: 0 });
    expect(placeholderOf(beforeD)).toEqual({ zoneId: "list", index: 2, depth: 0, start: 2 * ROW, size: ROW });
  });

  it("counts the spacing between rows in the close, the open and the placeholder", () => {
    // Rows of 20 px with 4 px of spacing between neighbours: A 0..20, B 24..44, C 48..68, D 72..92.
    const gapped = layoutOf({
      ...listZone("list", ["A", "B", "C", "D"]),
      track: trackFromRects(
        ["A", "B", "C", "D"],
        (key) => ({ x: 0, y: "ABCD".indexOf(key) * 24, width: 100, height: 20 }),
        "y",
        1,
      ),
    });
    const reduce = dragReducer<"move">({});
    const lifted = reduce(idle, startOn(gapped, "B", { x: 50, y: 34 }));
    const over = dragging(reduce(lifted, move(50, 60)));
    expect(over.hit?.gap).toBe(2);
    // C closes into B's pitch and the gap opens where C sat, so D never moves.
    expect(shiftOf(over, "C")).toEqual({ x: 0, y: -24 });
    expect(shiftOf(over, "D")).toEqual({ x: 0, y: 0 });
    expect(placeholderOf(over)?.start).toBe(48);
  });

  it("a copy keeps the origin and only opens the gap", () => {
    const copying = dragging(reduce(beforeD, { type: "modifiers", modifiers: alt }));
    expect(shiftOf(copying, "C")).toEqual({ x: 0, y: 0 });
    expect(shiftOf(copying, "D")).toEqual({ x: 0, y: ROW });
    expect(placeholderOf(copying)?.start).toBe(3 * ROW);
  });

  it("flags the dragged keys and zones", () => {
    expect(isDragged(beforeD, "B")).toBe(true);
    expect(isDragged(beforeD, "C")).toBe(false);
    expect(zoneFlags(beforeD, "list")).toEqual({ over: true, source: true, operation: "move" });
    expect(isDragged(idle, "B")).toBe(false);
    expect(shiftOf(idle, "C")).toEqual({ x: 0, y: 0 });
  });
});

describe("keyboard", () => {
  const reduce = dragReducer<"move">({ plugins: [boardZones(), operations(["move"]), { carry: carrySelection }] });
  const lift = (layout: DragLayout, key: string, index: number, left = 0) =>
    reduce(idle, startOn(layout, key, rowCentre(index, left), { input: "keyboard" }));
  const step = (direction: Extract<DragInput, { type: "step" }>["direction"]): DragInput => ({ type: "step", direction });

  it("starts from the logical slot when the row centre is clipped outside the scroll frame", () => {
    const zone = listZone("list", ["A", "B", "C", "D"]);
    const clipped = layoutOf({ ...zone, frame: { ...zone.frame, height: 35 } });
    const state = dragging(lift(clipped, "C", 2));
    expect(state.hit).toMatchObject({ zoneId: "list", gap: 2 });
    expect(state.target).toMatchObject({ kind: "gap", index: 2, placement: { parentId: "list", before: "D" } });
    expect(resultOf(state)).toBeNull();
  });

  it("steps over slots and puts the pointer on the target slot", () => {
    const next = dragging(reduce(lift(list, "B", 1), step("next")));
    expect(next.target).toMatchObject({ kind: "gap", index: 2, placement: { before: "D" } });
    expect(next.pointer).toEqual(rowCentre(2));
    const top = dragging([step("prev"), step("prev"), step("prev")].reduce(reduce, next as DragState<"move">));
    expect(top.target).toMatchObject({ index: 0, placement: { before: "A" } });
    expect(reduce(top, step("prev"))).toBe(top);
    expect(resultOf(top)).toMatchObject({ to: { parentId: "list", before: "A" } });
  });

  it("ignores pointer moves and steps between zones", () => {
    const lifted = lift(board, "B", 1);
    expect(reduce(lifted, move(250, 30))).toBe(lifted);
    const other = dragging(reduce(lifted, step("zone-next")));
    expect(other.target).toMatchObject({ zoneId: "done", index: 1, placement: { parentId: "done", before: "Y" } });
    expect(other.pointer).toEqual(rowCentre(1, 200));
    expect(reduce(other, step("zone-next"))).toBe(other);
  });

  it("continues main-axis overflow through zones when board sequencing asks for it", () => {
    const grouped = layoutOf(listZone("todo", ["A", "B"]), listZone("doing", ["X", "Y"]));
    const sequence = dragReducer<"move">({ plugins: [boardZones({ mainAxisOverflow: "sequence" }), operations(["move"])] });
    const lifted = sequence(idle, startOn(grouped, "A", rowCentre(0), { input: "keyboard" }));
    const end = dragging(sequence(lifted, step("next")));
    expect(end.target).toMatchObject({ zoneId: "todo", index: 1, placement: { parentId: "todo", before: null } });
    const nextZone = dragging(sequence(end, step("next")));
    expect(nextZone.target).toMatchObject({ zoneId: "doing", index: 0, placement: { parentId: "doing", before: "X" } });
    const back = dragging(sequence(nextZone, step("prev")));
    expect(back.target).toMatchObject({ zoneId: "todo", index: 1, placement: { parentId: "todo", before: null } });
  });

  it("ignores indent in a list", () => {
    const lifted = lift(list, "B", 1);
    expect(reduce(lifted, step("indent"))).toBe(lifted);
  });

  it("indents and outdents through the tree projection", () => {
    const tree = layoutOf(treeZone("doc", [["a", 0], ["b", 0], ["c", 0]], { maxDepth: 1 }));
    const lifted = dragging(lift(tree, "c", 2, 0));
    expect(lifted.target).toMatchObject({ depth: 0, placement: { parentId: null, before: null } });
    const indented = dragging(reduce(lifted, step("indent")));
    expect(indented.target).toMatchObject({ depth: 1, placement: { parentId: "b", before: null } });
    expect(indented.pointer.x).toBe(lifted.pointer.x + 24);
    expect(reduce(indented, step("indent"))).toBe(indented);
    const outdented = dragging(reduce(indented, step("outdent")));
    expect(outdented.target).toMatchObject({ depth: 0, placement: { parentId: null } });
  });
});

describe("selection and subtree carry", () => {
  const reduce = dragReducer<"move">({ plugins: [boardZones(), operations(["move"]), { carry: carrySelection }] });

  it("carries the selection in track order when the primary is in it", () => {
    const state = dragging(reduce(idle, startOn(list, "B", rowCentre(1), { ids: ["D", "B"] })));
    expect(state.source.ids).toEqual(["B", "D"]);
    expect(state.source.from).toEqual([
      { parentId: "list", before: "C" },
      { parentId: "list", before: null },
    ]);
    const over = dragging(reduce(state, move(50, -5)));
    expect(resultOf(over)).toMatchObject({ ids: ["B", "D"], to: { before: "A" } });
    expect(shiftOf(over, "C")).toEqual({ x: 0, y: 0 });
  });

  it("carries only the primary when it is outside the selection", () => {
    const state = dragging(reduce(idle, startOn(list, "B", rowCentre(1), { ids: ["C", "D"] })));
    expect(state.source.ids).toEqual(["B"]);
  });

  it("a contiguous selection dropped where it is changes nothing", () => {
    const state = dragging(reduce(idle, startOn(list, "B", rowCentre(1), { ids: ["B", "C"] })));
    expect(state.source.from).toEqual([
      { parentId: "list", before: "D" },
      { parentId: "list", before: "D" },
    ]);
    expect(resultOf(state)).toBeNull();
  });

  it("carries visible descendants and names only selection roots", () => {
    const outline = treeZone("doc", [
      ["a", 0],
      ["b", 1],
      ["c", 2],
      ["d", 1],
      ["e", 0],
    ]);
    const state = dragging(reduce(idle, startOn(layoutOf(outline), "b", rowCentre(1, 0, 300), { ids: ["b", "c"] })));
    expect(state.source.ids).toEqual(["b"]);
    expect(state.source.carried).toEqual(["b", "c"]);
    expect(state.source.height).toBe(1);
    expect(state.source.from).toEqual([{ parentId: "a", before: "d" }]);
    expect(isDragged(state, "c")).toBe(true);
    // Rows without the carried subtree: a d e. Past e's midpoint (90 + hysteresis).
    const nested = dragging(reduce(state, move(150, 99)));
    expect(nested.hit?.gap).toBe(3);
    expect(resultOf(nested)).toMatchObject({ to: { parentId: "e", before: null }, depth: 1 });
    // One indent to the left reaches the root.
    const over = dragging(reduce(nested, move(150 - 24, 99)));
    expect(shiftOf(over, "d")).toEqual({ x: 0, y: -2 * ROW });
    expect(resultOf(over)).toMatchObject({ ids: ["b"], to: { parentId: null, before: null }, depth: 0 });
  });

  it("projects depth from horizontal travel, mirrored in RTL", () => {
    const rows = [
      ["a", 0],
      ["b", 0],
      ["c", 0],
    ] as const;
    const layout = layoutOf(treeZone("doc", rows));
    const ltr = dragReducer<"move">({ plugins: [boardZones(), operations(["move"]), { carry: carrySelection }] });
    const lifted = ltr(idle, startOn(layout, "c", rowCentre(2, 0, 300)));
    expect(dragging(ltr(lifted, move(150 + 30, rowCentre(2).y))).target).toMatchObject({ depth: 1, placement: { parentId: "b" } });
    const rtl = dragReducer<"move">({ plugins: [boardZones(), operations(["move"]), { carry: carrySelection }], rtl: true });
    const rtlLifted = rtl(idle, startOn(layout, "c", rowCentre(2, 0, 300)));
    expect(dragging(rtl(rtlLifted, move(150 - 30, rowCentre(2).y))).target).toMatchObject({ depth: 1 });
    expect(dragging(rtl(rtlLifted, move(150 + 30, rowCentre(2).y))).target).toMatchObject({ depth: 0 });
  });
});
