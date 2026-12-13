import { describe, expect, it } from "vite-plus/test";
import { trackFromRects } from "@bevelo/runtime/geometry";
import type { ItemTrack } from "@bevelo/runtime/geometry";
import { editorBlocks } from "../src/pure/editor-blocks";
import type { EditorBlocksOptions } from "../src/pure/editor-blocks";
import { dragReducer, idle, noModifiers, resultOf, shiftOf } from "../src/pure/state";
import type { DragInput, DragState, TreeZone } from "../src/pure/state";
import { outline } from "../src/pure/tree";

const ROW = 20;

interface Row {
  readonly key: string;
  readonly depth: number;
  readonly x: number;
  readonly width: number;
}

const rows: readonly Row[] = [
  { key: "root-a", depth: 0, x: 0, width: 300 },
  { key: "child-a", depth: 1, x: 24, width: 276 },
  { key: "child-b", depth: 1, x: 24, width: 276 },
  { key: "root-b", depth: 0, x: 0, width: 300 },
  { key: "payload", depth: 0, x: 0, width: 300 },
];

function editorTrack(): ItemTrack {
  return trackFromRects(
    rows.map((row) => row.key),
    (key) => {
      const index = rows.findIndex((row) => row.key === key);
      const row = rows[index]!;
      return { x: row.x, y: index * ROW, width: row.width, height: ROW };
    },
    "y",
    1,
  );
}

function editorZone(track: ItemTrack = editorTrack()): TreeZone {
  const depth = new Map(rows.map((row) => [row.key, row.depth]));
  return {
    kind: "tree",
    id: "doc",
    axis: "y",
    frame: { x: 0, y: 0, width: 300, height: rows.length * ROW },
    origin: { x: 0, y: 0 },
    track,
    indent: 24,
    outline,
    depthOf: (key) => depth.get(key) ?? 0,
  };
}

function start(layout: { readonly zones: readonly [TreeZone] }, input: "pointer" | "keyboard" = "pointer"): DragInput {
  return {
    type: "start",
    ids: ["payload"],
    primary: "payload",
    input,
    pointer: { x: 150, y: (rows.length - 1) * ROW + ROW / 2 },
    layout,
    modifiers: noModifiers,
  };
}

function dragging(state: DragState<"move">) {
  if (state.phase !== "dragging") throw new Error("expected dragging, got " + state.phase);
  return state;
}

function dragTo(
  pointer: { readonly x: number; readonly y: number },
  options: EditorBlocksOptions = { acceptsInterior: () => false },
  zone: TreeZone = editorZone(),
) {
  const layout = { zones: [zone] as const };
  const reduce = dragReducer<"move">({ plugins: [editorBlocks(options)] });
  const lifted = reduce(idle, start(layout));
  return dragging(reduce(lifted, { type: "move", pointer }));
}

describe("editorBlocks pointer geometry", () => {
  it.each([
    ["before", { x: 150, y: 24 }],
    ["after", { x: 150, y: 36 }],
    ["beside-start", { x: 79.2, y: 30 }],
    ["beside-end", { x: 244.8, y: 30 }],
  ] as const)("classifies %s with verdeln's local fractions", (edge, pointer) => {
    const state = dragTo(pointer);
    expect(state.target).toMatchObject({ facts: { key: "child-a", edge } });
  });

  it("uses interior acceptance only in the middle band", () => {
    const state = dragTo({ x: 150, y: 30 }, { acceptsInterior: (key) => key === "child-a" });
    expect(state.target).toMatchObject({ facts: { key: "child-a", edge: "into" }, placement: { parentId: "child-a", before: null }, depth: 2 });
  });

  it("falls back to the nearest vertical half without interior acceptance", () => {
    expect(dragTo({ x: 150, y: 29 }).target).toMatchObject({ facts: { edge: "before" } });
    expect(dragTo({ x: 150, y: 31 }).target).toMatchObject({ facts: { edge: "after" } });
  });

  it("lets an interior-only surface own its whole rect", () => {
    const state = dragTo({ x: 150, y: 61 }, { acceptsInterior: () => false, interiorOnly: (key) => key === "root-b" });
    expect(state.target).toMatchObject({ facts: { key: "root-b", edge: "into" } });
  });

  it("turns lateral wrap off without changing vertical bands", () => {
    const state = dragTo({ x: 79.2, y: 29 }, { acceptsInterior: () => false, lateralWrap: false });
    expect(state.target).toMatchObject({ facts: { key: "child-a", edge: "before" } });
  });


  it("keeps the single document zone when a left-edge handle pushes the preview centre outside", () => {
    const zone = editorZone();
    const layout = { zones: [zone] as const };
    const reduce = dragReducer<"move">({ plugins: [editorBlocks({ acceptsInterior: () => false })] });
    const lifted = reduce(idle, {
      type: "start",
      ids: ["payload"],
      primary: "payload",
      input: "pointer",
      pointer: { x: 10, y: (rows.length - 1) * ROW + ROW / 2 },
      layout,
      modifiers: noModifiers,
    });
    const state = dragging(reduce(lifted, { type: "move", pointer: { x: 290, y: 30 } }));
    expect(state.target).toMatchObject({ facts: { key: "child-a", edge: "beside-end" } });

    const outside = dragging(reduce(lifted, { type: "move", pointer: { x: 400, y: 30 } }));
    expect(outside.target).toBeNull();
  });
});

describe("editorBlocks tree placements", () => {
  const options: EditorBlocksOptions = { acceptsInterior: (key) => key === "child-a" };

  it("places before a nested target inside its parent", () => {
    const state = dragTo({ x: 150, y: 24 }, options);
    expect(state.target).toMatchObject({
      placement: { parentId: "root-a", before: "child-a" },
      depth: 1,
      index: 1,
      facts: { key: "child-a", edge: "before" },
      siblingShifts: false,
    });
    expect(shiftOf(state, "root-b")).toEqual({ x: 0, y: 0 });
  });

  it("places after a nested target before its next visible sibling", () => {
    const state = dragTo({ x: 150, y: 36 }, options);
    expect(state.target).toMatchObject({
      placement: { parentId: "root-a", before: "child-b" },
      depth: 1,
      index: 2,
      facts: { key: "child-a", edge: "after" },
      siblingShifts: false,
    });
  });

  it("uses the correct visual gap for an interior append without translating siblings", () => {
    const state = dragTo({ x: 150, y: 30 }, options);
    expect(state.target).toMatchObject({
      placement: { parentId: "child-a", before: null },
      depth: 2,
      index: 2,
      facts: { key: "child-a", edge: "into" },
      siblingShifts: false,
    });
  });

  it("translates siblings for vertical reorder intent only when enabled", () => {
    const vertical = dragTo({ x: 150, y: 36 }, { ...options, siblingShifts: true });
    expect(vertical.target).toMatchObject({ facts: { edge: "after" }, siblingShifts: true });
    expect(shiftOf(vertical, "child-a")).toEqual({ x: 0, y: 0 });
    expect(shiftOf(vertical, "child-b")).toEqual({ x: 0, y: ROW });
    expect(shiftOf(vertical, "root-b")).toEqual({ x: 0, y: ROW });

    const lateral = dragTo({ x: 244.8, y: 30 }, { ...options, siblingShifts: true });
    expect(lateral.target).toMatchObject({ facts: { edge: "beside-end" }, siblingShifts: false });
    expect(shiftOf(lateral, "child-b")).toEqual({ x: 0, y: 0 });
    expect(shiftOf(lateral, "root-b")).toEqual({ x: 0, y: 0 });

    const interior = dragTo({ x: 150, y: 30 }, { ...options, siblingShifts: true });
    expect(interior.target).toMatchObject({ facts: { edge: "into" }, siblingShifts: false });
  });

  it("carries lateral intent in the drop result even when the fallback placement is unchanged", () => {
    const state = dragTo({ x: 240, y: 70 }, options);
    const result = resultOf(state);
    expect(result).toMatchObject({
      operation: "move",
      to: { parentId: null, before: null },
      facts: { key: "root-b", edge: "beside-end" },
    });
  });

  it("honours the host nesting rule and maximum depth", () => {
    const denied = { ...editorZone(), canNest: (parentId: string | null) => parentId !== "child-a" };
    expect(dragTo({ x: 150, y: 30 }, options, denied).target).toBeNull();

    const shallow = { ...editorZone(), maxDepth: 1 };
    expect(dragTo({ x: 150, y: 30 }, options, shallow).target).toBeNull();
  });

  it("does not let the depth-first sibling seat veto a legal interior target", () => {
    const zone = { ...editorZone(), canNest: (parentId: string | null) => parentId !== "root-a" };
    const state = dragTo({ x: 150, y: 30 }, { acceptsInterior: (key) => key === "child-a" }, zone);
    expect(state.target).toMatchObject({ facts: { key: "child-a", edge: "into" }, placement: { parentId: "child-a", before: null } });
  });

  it("refuses a carried target and exact-less tracks", () => {
    expect(dragging(dragReducer<"move">({ plugins: [editorBlocks({ acceptsInterior: () => false })] })(idle, start({ zones: [editorZone()] as const }))).target).toBeNull();

    const measured = editorTrack();
    const compressed = { ...measured };
    delete compressed.rectOf;
    expect(dragTo({ x: 150, y: 24 }, { acceptsInterior: () => false }, editorZone(compressed)).target).toBeNull();
  });

  it("keeps ordinary keyboard tree targets without inventing lateral intent", () => {
    const zone = editorZone();
    const layout = { zones: [zone] as const };
    const reduce = dragReducer<"move">({ plugins: [editorBlocks({ acceptsInterior: () => false })] });
    const lifted = reduce(idle, start(layout, "keyboard"));
    const state = dragging(reduce(lifted, { type: "step", direction: "prev" }));
    expect(state.target?.kind).toBe("gap");
  });

  it("keeps an empty scope as an append target", () => {
    const emptyTrack = trackFromRects([], () => ({ x: 0, y: 0, width: 0, height: 0 }), "y", 1);
    const empty = {
      ...editorZone(emptyTrack),
      id: "empty-scope",
      frame: { x: 0, y: 0, width: 300, height: 40 },
    };
    const source = {
      ...editorZone(),
      frame: { x: 0, y: 100, width: 300, height: rows.length * ROW },
      origin: { x: 0, y: 100 },
    };
    const layout = { zones: [empty, source] as const };
    const reduce = dragReducer<"move">({ plugins: [editorBlocks({ acceptsInterior: () => false })] });
    const lifted = reduce(idle, {
      type: "start",
      ids: ["payload"],
      primary: "payload",
      input: "pointer",
      pointer: { x: 150, y: 100 + (rows.length - 1) * ROW + ROW / 2 },
      layout,
      modifiers: noModifiers,
    });
    const state = dragging(reduce(lifted, { type: "move", pointer: { x: 150, y: 20 } }));
    expect(state.hit?.zoneId).toBe("empty-scope");
    expect(state.target).toMatchObject({
      kind: "gap",
      zoneId: "empty-scope",
      placement: { parentId: null, before: null },
      index: 0,
      depth: 0,
    });
  });
});
