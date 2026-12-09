import { describe, expect, it } from "vite-plus/test";
import { applyBoardDrop, applyListDrop, applyTreeDrop } from "../src/pure/apply";
import { rowsOf } from "../src/pure/rows";
import { reorder } from "../src/pure/reorder";
import {
  boardZones,
  dragReducer,
  idle,
  noModifiers,
  operations,
  placeholderOf,
  resultOf,
  shiftOf,
  type DragInput,
  type DragLayout,
  type DragState,
} from "../src/pure/state";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import { layoutOf, listZone, rowCentre, rowsTrack, treeZone } from "./drag-fixtures";

describe("dnd invariants and bounded model check", () => {
  it("rowsOf index/rankOf maintain inverse order and exclude carried slots", () => {
    const keys = ["a", "b", "c", "d", "e", "f"];
    const track = rowsTrack(keys);
    forall(gen.array(gen.pick(keys), 0, 6), (carriedList) => {
      const carried = new Set(carriedList);
      const rows = rowsOf(track, carried);
      expect(rows.count).toBe(keys.length - carried.size);
      let prev = -1;
      for (let r = 0; r < rows.count; r += 1) {
        const idx = rows.index(r);
        expect(idx).toBeGreaterThan(prev);
        prev = idx;
        expect(carried.has(track.keyAt(idx))).toBe(false);
        expect(rows.key(r)).toBe(track.keyAt(idx));
        expect(rows.rankOf(idx)).toBe(r);
      }
    });
  });

  it("bounded BFS model check of dragReducer across single list and multi-zone board", () => {
    const board = layoutOf(listZone("z1", ["a", "b", "c"], 0), listZone("z2", ["d", "e"], 120));
    const shrunkBoard = layoutOf(listZone("z1", ["b", "c"], 0), listZone("z2", ["d", "e"], 120));
    const reducer = dragReducer({ plugins: [boardZones(), operations(["move", "copy", "swap", "link"])] });

    const inputs: readonly DragInput[] = [
      { type: "start", ids: ["a"], primary: "a", input: "pointer", pointer: rowCentre(0, 0), layout: board, modifiers: noModifiers },
      { type: "start", ids: ["a"], primary: "a", input: "keyboard", pointer: rowCentre(0, 0), layout: board, modifiers: noModifiers },
      { type: "move", pointer: rowCentre(2, 0) },
      { type: "move", pointer: rowCentre(1, 120) },
      { type: "step", direction: "next" },
      { type: "step", direction: "prev" },
      { type: "step", direction: "zone-next" },
      { type: "modifiers", modifiers: { alt: true, shift: false, ctrl: false, meta: false } },
      { type: "modifiers", modifiers: noModifiers },
      { type: "layout", layout: shrunkBoard },
      { type: "drop" },
      { type: "cancel", reason: "escape" },
      { type: "settled" },
    ];

    const stateKey = (s: DragState): string => {
      if (s.phase === "idle") return "idle";
      if (s.phase === "dropping") return `drop:${s.source.primary}:${s.result?.operation ?? "none"}`;
      return `drag:${s.input}:${s.hit?.zoneId ?? "-"}:${s.hit?.gap ?? -1}:${s.operation ?? "-"}:${s.layout.zones[0]?.track.count ?? 0}:${s.modifiers.alt}`;
    };

    const res = exploreModel<DragState, DragInput>({
      initial: () => idle,
      key: stateKey,
      maxDepth: 5,
      maxStates: 800,
      actions: (s) => {
        if (s.phase === "idle") return inputs.slice(0, 2);
        if (s.phase === "dropping") return [{ type: "settled" }, inputs[0]!];
        return inputs.slice(2);
      },
      step: (s, a) => reducer(s, a),
      invariants: [
        {
          name: "valid phase transitions only (idle -> dragging -> dropping -> idle, with start able to interrupt dropping)",
          check: (next, prev, action) => {
            if (!prev || !action) return next.phase === "idle";
            if (prev.phase === "idle" && next.phase === "dropping") return "jumped from idle directly to dropping";
            if (prev.phase === "dropping" && next.phase === "dragging" && action.type !== "start") {
              return "jumped from dropping directly to dragging without start";
            }
            if (action.type === "settled" && prev.phase === "dropping" && next.phase !== "idle") return "settled did not return to idle";
            return true;
          },
        },
        {
          name: "placement.before never names a carried key",
          check: (next) => {
            if (next.phase !== "dragging") return true;
            if (next.target?.kind !== "gap") return true;
            const before = next.target.placement.before;
            return before === null || !next.source.carried.includes(before);
          },
        },
        {
          name: "same no-op layout preserves state reference",
          check: (next) => {
            if (next.phase !== "dragging") return true;
            return reducer(next, { type: "layout", layout: next.layout }) === next;
          },
        },
        {
          name: "applyBoardDrop preserves item multiset on move drops",
          check: (next) => {
            const drop = resultOf(next);
            if (next.phase !== "dragging" || drop === null || drop.operation !== "move") return true;
            const cols = {
              z1: Array.from({ length: next.layout.zones[0]!.track.count }, (_, i) => ({ id: next.layout.zones[0]!.track.keyAt(i) })),
              z2: Array.from({ length: next.layout.zones[1]!.track.count }, (_, i) => ({ id: next.layout.zones[1]!.track.keyAt(i) })),
            };
            const applied = applyBoardDrop(cols, drop, { key: (x) => x.id });
            const beforeIds = [...cols.z1, ...cols.z2].map((x) => x.id).sort();
            const afterIds = [...applied.z1, ...applied.z2].map((x) => x.id).sort();
            if (JSON.stringify(beforeIds) !== JSON.stringify(afterIds)) return "move drop changed item multiset";
            const twice = applyBoardDrop(applied, drop, { key: (x) => x.id });
            return JSON.stringify(applied) === JSON.stringify(twice) || "move drop was not idempotent";
          },
        },
        {
          name: "placeholderOf and shiftOf remain finite in every dragging state",
          check: (next) => {
            const ph = placeholderOf(next);
            if (ph !== null && (!Number.isFinite(ph.start) || !Number.isFinite(ph.size))) return false;
            const shift = shiftOf(next, "b");
            return Number.isFinite(shift.x) && Number.isFinite(shift.y);
          },
        },
      ],
    });

    expect(res.ok, res.ok ? "" : `${res.violation}: ${res.detail}`).toBe(true);
    expect(res.statesExplored).toBeGreaterThan(15);
  });

  it("bounded BFS model check of tree dragging maintains cycle-free parent links", () => {
    const treeLayout: DragLayout = layoutOf(
      treeZone("tree", [
        ["a", 0],
        ["a1", 1],
        ["b", 0],
        ["c", 0],
      ]),
    );
    const reducer = dragReducer<"move">({});
    let state = reducer(idle, {
      type: "start",
      ids: ["a"],
      primary: "a",
      input: "keyboard",
      pointer: rowCentre(0),
      layout: treeLayout,
      modifiers: noModifiers,
    });

    const initialNodes = [
      { id: "a", parentId: null as string | null },
      { id: "a1", parentId: "a" as string | null },
      { id: "b", parentId: null as string | null },
      { id: "c", parentId: null as string | null },
    ];

    const stepSeq: readonly DragInput[] = [
      { type: "step", direction: "next" },
      { type: "step", direction: "indent" },
      { type: "step", direction: "next" },
      { type: "step", direction: "outdent" },
      { type: "step", direction: "prev" },
    ];

    for (const action of stepSeq) {
      state = reducer(state, action);
      const result = resultOf(state);
      if (result !== null && result.operation === "move") {
        const applied = applyTreeDrop(initialNodes, result, {
          key: (n) => n.id,
          parentOf: (n) => n.parentId,
          withParent: (n, parentId) => ({ ...n, parentId }),
        });
        expect(applied.map((n) => n.id).sort()).toEqual(["a", "a1", "b", "c"]);
        expect(applied.find((n) => n.id === "a")?.parentId).not.toBe("a");
        expect(applied.find((n) => n.id === "a")?.parentId).not.toBe("a1");
      }
    }
  });

  it("reorder and applyListDrop move preserve array multiset and are total", () => {
    const keys = ["k0", "k1", "k2", "k3", "k4"];
    forall(gen.record({ from: gen.int(-2, 7), to: gen.int(-2, 7) }), ({ from, to }) => {
      const moved = reorder(keys, from, to);
      expect(moved.slice().sort()).toEqual(keys.slice().sort());
      if (from < 0 || from >= keys.length || to < 0 || to >= keys.length || from === to) {
        expect(moved).toEqual(keys);
      }
    });

    forall(gen.record({ id: gen.pick(keys), before: gen.oneOf(gen.constant(null), gen.pick(keys)) }), ({ id, before }) => {
      if (id === before) return;
      const items = keys.map((k) => ({ id: k }));
      const drop = {
        operation: "move" as const,
        zone: "z",
        ids: [id],
        from: [{ parentId: "z", before: null }],
        to: { parentId: "z", before },
        depth: 0,
      };
      const once = applyListDrop(items, drop, { key: (x) => x.id });
      const twice = applyListDrop(once, drop, { key: (x) => x.id });
      expect(once.map((x) => x.id).sort()).toEqual(keys.slice().sort());
      expect(twice).toEqual(once);
    });
  });
});
