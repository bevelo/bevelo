// Implicit invariants and bounded BFS state-space model checks for @bevelo/canvas.

import { describe, expect, it } from "vite-plus/test";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import {
  compareOrder,
  containsPoint,
  createCanvasSession,
  createDraftDocument,
  dirtyBatch,
  dirtyRects,
  hitTest,
  hitTestAll,
  intersectRects,
  markDirty,
  memoryDocument,
  orderAfter,
  orderBefore,
  orderBetween,
  snapEdge,
  snapOffset,
} from "../src";
import type { MemoryElement, Rect } from "../src";
import { orthogonalRoute, segmentCrosses, stubFor } from "../src/connector-avoid";
import type { Heading, RoutePort } from "../src/connector-avoid";
import { fakeCanvas, pointer, shapeOf, SURFACE } from "./support/recorder";

const PROBE_RECTS: readonly Rect[] = [
  { x: -10, y: -10, width: 600, height: 600 },
  { x: 240, y: 240, width: 40, height: 40 },
  { x: 0, y: 0, width: 20, height: 20 },
  { x: 480, y: 480, width: 40, height: 40 },
];

interface DraftModelState {
  readonly host: Readonly<Record<string, MemoryElement>>;
  readonly recording: boolean;
  readonly draft: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly preGesture: Readonly<Record<string, MemoryElement>> | null;
  /** Whether b was inserted or deleted since the gesture began; those pass straight to the host. */
  readonly structural: boolean;
}

type DraftAction =
  | { readonly type: "begin" }
  | { readonly type: "commit" }
  | { readonly type: "discard" }
  | { readonly type: "set"; readonly id: "a" | "b"; readonly field: "x" | "order"; readonly value: number | string }
  | { readonly type: "insertB" }
  | { readonly type: "deleteB" };

function linearList(elements: Iterable<MemoryElement>, rect: Rect): MemoryElement[] {
  const out: MemoryElement[] = [];
  for (const el of elements) {
    if (intersectRects(el.bounds, rect) !== undefined) out.push(el);
  }
  return out.sort(compareOrder);
}

function hydrateDraft(state: DraftModelState) {
  const host = memoryDocument<MemoryElement>({ elements: Object.values(state.host) });
  const draft = createDraftDocument({ document: host });
  if (state.recording) {
    draft.begin();
    for (const [id, fields] of Object.entries(state.draft)) {
      for (const [field, value] of Object.entries(fields)) {
        draft.document.set(id, field, value);
      }
    }
  }
  return { host, draft };
}

function snapshotHost(host: ReturnType<typeof memoryDocument<MemoryElement>>): Record<string, MemoryElement> {
  const out: Record<string, MemoryElement> = {};
  for (const id of host.ids()) {
    const el = host.get(id);
    if (el !== undefined) out[id] = el;
  }
  return out;
}

function snapshotDraft(draft: ReturnType<typeof createDraftDocument<MemoryElement>>): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [id, fields] of draft.pending()) {
    out[id] = Object.fromEntries(fields);
  }
  return out;
}

interface DeferredModelState {
  readonly committed: Readonly<Record<string, MemoryElement>>;
  readonly queue: Readonly<Record<string, "add" | "change" | "remove">>;
}

type DeferredAction =
  | { readonly type: "insert"; readonly id: "a" | "b"; readonly x: number }
  | { readonly type: "set"; readonly id: "a" | "b"; readonly x: number }
  | { readonly type: "delete"; readonly id: "a" | "b" }
  | { readonly type: "flush" };

type SessionAction =
  | { readonly type: "tool"; readonly id: "select" | "rect" | "pen" }
  | { readonly type: "down"; readonly x: number; readonly y: number }
  | { readonly type: "move"; readonly x: number; readonly y: number }
  | { readonly type: "up"; readonly x: number; readonly y: number }
  | { readonly type: "escape" }
  | { readonly type: "delete" };

interface SessionModelState {
  readonly trace: readonly SessionAction[];
  readonly summary: string;
}

function replaySession(trace: readonly SessionAction[]) {
  const doc = memoryDocument<MemoryElement>({
    elements: [
      { id: "seed-1", order: "1", bounds: { x: 20, y: 20, width: 30, height: 30 }, kind: "rect" },
    ],
  });
  const { canvas } = fakeCanvas();
  let seq = 0;
  const session = createCanvasSession<MemoryElement>({
    document: doc,
    renderer: { draw: () => {} },
    canvas,
    newId: () => `new-${++seq}`,
    shape: shapeOf,
  });
  let inGesture = false;
  for (const act of trace) {
    switch (act.type) {
      case "tool":
        session.tools.use(act.id);
        inGesture = false;
        break;
      case "down":
        session.pointer("down", pointer(act.x, act.y), SURFACE);
        inGesture = true;
        break;
      case "move":
        session.pointer("move", pointer(act.x, act.y), SURFACE);
        break;
      case "up":
        session.pointer("up", pointer(act.x, act.y), SURFACE);
        inGesture = false;
        break;
      case "escape":
        session.keyDown({ key: "Escape", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
        inGesture = false;
        break;
      case "delete":
        session.keyDown({ key: "Delete", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false });
        break;
    }
  }
  return { session, doc, inGesture };
}

describe("canvas: bounded model checking (exploreModel)", () => {
  it("draftDocument + memoryDocument: spatial hash matches brute-force oracle and discard restores pre-gesture state", () => {
    const result = exploreModel<DraftModelState, DraftAction>({
      maxDepth: 5,
      maxStates: 2500,
      initial: () => ({
        host: {
          a: { id: "a", order: "2", bounds: { x: 10, y: 10, width: 30, height: 30 } },
        },
        recording: false,
        draft: {},
        preGesture: null,
        structural: false,
      }),
      key: (state) => JSON.stringify(state),
      actions: (state) => {
        const actions: DraftAction[] = [{ type: "begin" }];
        if (state.recording) {
          actions.push({ type: "commit" }, { type: "discard" });
        }
        actions.push(
          { type: "set", id: "a", field: "x", value: 250 },
          { type: "set", id: "a", field: "x", value: 10 },
          { type: "set", id: "a", field: "order", value: "3" },
        );
        if (state.host["b"] === undefined) {
          actions.push({ type: "insertB" });
        } else {
          actions.push({ type: "deleteB" }, { type: "set", id: "b", field: "x", value: 490 });
        }
        return actions;
      },
      step: (state, action) => {
        const { host, draft } = hydrateDraft(state);
        let preGesture = state.preGesture;
        let structural = state.structural;
        switch (action.type) {
          case "begin":
            draft.begin();
            preGesture = snapshotHost(host);
            structural = false;
            break;
          case "commit":
            draft.commit();
            preGesture = null;
            break;
          case "discard":
            draft.discard();
            preGesture = null;
            break;
          case "set":
            draft.document.set(action.id, action.field, action.value);
            break;
          case "insertB":
            structural = true;
            draft.document.insert({ id: "b", order: "1", bounds: { x: 250, y: 250, width: 20, height: 20 } });
            break;
          case "deleteB":
            structural = true;
            draft.document.delete("b");
            break;
        }
        const next: DraftModelState = {
          host: snapshotHost(host),
          recording: draft.active(),
          draft: snapshotDraft(draft),
          preGesture,
          structural,
        };
        draft.destroy();
        return next;
      },
      invariants: [
        {
          name: "spatial-hash-matches-linear-oracle",
          check: (state) => {
            const { host, draft } = hydrateDraft(state);
            const allElements = Object.values(state.host);
            for (const rect of PROBE_RECTS) {
              const actual = host.list(rect).map((e) => e.id);
              const oracle = linearList(allElements, rect).map((e) => e.id);
              if (JSON.stringify(actual) !== JSON.stringify(oracle)) {
                draft.destroy();
                return `list mismatch for ${JSON.stringify(rect)}: got ${JSON.stringify(actual)} vs ${JSON.stringify(oracle)}`;
              }
            }
            const sortedIds = [...allElements].sort(compareOrder).map((e) => e.id);
            const actualIds = [...host.ids()];
            draft.destroy();
            return JSON.stringify(actualIds) === JSON.stringify(sortedIds) || `ids mismatch: ${actualIds} vs ${sortedIds}`;
          },
        },
        {
          name: "discard-leaves-host-unchanged",
          check: (state, prev, action) => {
            if (action?.type !== "discard" || prev?.preGesture == null) return true;
            // Inserts and deletes pass straight to the host, so b is only compared when the
            // gesture left it structurally alone.
            const liveB = prev.structural ? undefined : state.host["b"];
            const prevB = prev.preGesture["b"];
            if (JSON.stringify(state.host["a"]) !== JSON.stringify(prev.preGesture["a"])) {
              return "discard mutated element a";
            }
            if (liveB !== undefined && prevB !== undefined && JSON.stringify(liveB) !== JSON.stringify(prevB)) {
              return "discard mutated element b";
            }
            return true;
          },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBeGreaterThan(20);
    }
  });

  it("memoryDocument deferred queue: flush delivers add/change/remove coherent with document state", () => {
    const result = exploreModel<DeferredModelState, DeferredAction>({
      maxDepth: 5,
      maxStates: 2000,
      initial: () => ({
        committed: { a: { id: "a", order: "1", bounds: { x: 0, y: 0, width: 20, height: 20 } } },
        queue: {},
      }),
      key: (s) => JSON.stringify(s),
      actions: (s) => {
        const acts: DeferredAction[] = [{ type: "flush" }, { type: "set", id: "a", x: 10 }, { type: "set", id: "a", x: 300 }];
        if (s.committed["b"] === undefined) acts.push({ type: "insert", id: "b", x: 250 });
        else acts.push({ type: "delete", id: "b" }, { type: "set", id: "b", x: 15 });
        return acts;
      },
      step: (s, act) => {
        const nextCommitted: Record<string, MemoryElement> = { ...s.committed };
        const nextQueue: Record<string, "add" | "change" | "remove"> = { ...s.queue };
        if (act.type === "flush") {
          for (const k of Object.keys(nextQueue)) delete nextQueue[k];
          return { committed: nextCommitted, queue: nextQueue };
        }
        if (act.type === "insert") {
          nextCommitted[act.id] = { id: act.id, order: "2", bounds: { x: act.x, y: 0, width: 20, height: 20 } };
          nextQueue[act.id] = "add";
        } else if (act.type === "delete") {
          if (nextCommitted[act.id] !== undefined) {
            delete nextCommitted[act.id];
            nextQueue[act.id] = "remove";
          }
        } else {
          const existing = nextCommitted[act.id];
          if (existing !== undefined && existing.bounds.x !== act.x) {
            nextCommitted[act.id] = { ...existing, bounds: { ...existing.bounds, x: act.x } };
            nextQueue[act.id] = nextQueue[act.id] === "add" ? "add" : "change";
          }
        }
        return { committed: nextCommitted, queue: nextQueue };
      },
      invariants: [
        {
          name: "deferred-flush-events-match-document-presence",
          check: (s, _prev, act) => {
            if (act?.type !== "flush") return true;
            const doc = memoryDocument<MemoryElement>({ elements: Object.values(s.committed), deferred: true });
            const seen: Array<{ kind: string; id: string; present: boolean }> = [];
            doc.subscribe((ev) => {
              for (const id of ev.ids) seen.push({ kind: ev.kind, id, present: doc.has(id) });
            });
            doc.flush();
            return seen.every((entry) => (entry.kind === "remove" ? !entry.present : entry.present));
          },
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it("canvas session tool/selection state machine: selection ids exist and Escape cancels active gestures cleanly", () => {
    const ALL_ACTIONS: readonly SessionAction[] = [
      { type: "tool", id: "select" },
      { type: "tool", id: "rect" },
      { type: "tool", id: "pen" },
      { type: "down", x: 30, y: 30 },
      { type: "move", x: 80, y: 80 },
      { type: "up", x: 80, y: 80 },
      { type: "down", x: 100, y: 100 },
      { type: "move", x: 140, y: 140 },
      { type: "up", x: 140, y: 140 },
      { type: "escape" },
      { type: "delete" },
    ];

    const result = exploreModel<SessionModelState, SessionAction>({
      maxDepth: 5,
      maxStates: 1500,
      initial: () => {
        const { session, doc } = replaySession([]);
        const summary = JSON.stringify({
          tool: session.tools.current(),
          sel: session.selection.ids(),
          ids: doc.ids(),
        });
        session.destroy();
        return { trace: [], summary };
      },
      key: (s) => s.summary,
      actions: () => ALL_ACTIONS,
      step: (s, action) => {
        const trace = [...s.trace, action];
        const { session, doc, inGesture } = replaySession(trace);
        const summary = JSON.stringify({
          tool: session.tools.current(),
          sel: session.selection.ids(),
          docs: [...doc.ids()].map((id) => ({ id, bounds: doc.get(id)?.bounds })),
          g: inGesture,
        });
        session.destroy();
        return { trace, summary };
      },
      invariants: [
        {
          name: "selection-ids-always-exist-in-document",
          check: (s) => {
            const { session } = replaySession(s.trace);
            const sel = session.selection.ids();
            const unique = new Set(sel).size === sel.length;
            const allExist = sel.every((id) => session.document.has(id));
            session.destroy();
            return (unique && allExist) || `invalid selection: ${JSON.stringify(sel)}`;
          },
        },
        {
          name: "escape-cancels-without-orphan-rect-creation",
          check: (s, prev, action) => {
            if (action?.type !== "escape" || prev === undefined) return true;
            const before = replaySession(prev.trace);
            const after = replaySession(s.trace);
            const countBefore = before.doc.ids().length;
            const countAfter = after.doc.ids().length;
            before.session.destroy();
            after.session.destroy();
            return countAfter === countBefore || `escape changed element count from ${countBefore} to ${countAfter}`;
          },
        },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBeGreaterThan(25);
    }
  });
});

describe("canvas: implicit invariants (forall)", () => {
  it("memoryDocument spatial hash agrees with brute-force oracle across negative, large, and zero-area boxes", () => {
    const coord = gen.oneOf(gen.int(-2000, 2000), gen.int(-20_000_000, 20_000_000), gen.pick([-1e13, 0, 256, -256, 1e13]));
    const dim = gen.oneOf(gen.int(0, 600), gen.constant(10_000));
    const elArb = gen.record({
      x: coord,
      y: coord,
      width: dim,
      height: dim,
      order: gen.pick(["1", "2", "A", "V", "z"] as const),
    });

    forall(
      gen.record({
        elements: gen.array(elArb, 1, 20),
        query: gen.record({ x: gen.int(-3000, 3000), y: gen.int(-3000, 3000), width: gen.int(1, 2000), height: gen.int(1, 2000) }),
        moveIdx: gen.int(0, 19),
        newX: coord,
      }),
      ({ elements, query, moveIdx, newX }) => {
        const list: MemoryElement[] = elements.map((e, idx) => ({
          id: `e-${idx}`,
          order: e.order,
          bounds: { x: e.x, y: e.y, width: e.width, height: e.height },
        }));
        const doc = memoryDocument<MemoryElement>({ elements: list });
        const target = list[moveIdx % list.length]!;
        doc.set(target.id, "x", newX);
        const updated = list.map((el) =>
          el.id === target.id ? { ...el, bounds: { ...el.bounds, x: Number.isFinite(newX) ? newX : el.bounds.x } } : el,
        );

        const actual = doc.list(query).map((e) => e.id);
        const oracle = linearList(updated, query).map((e) => e.id);
        expect(actual).toEqual(oracle);
      },
      { runs: 200, seed: 0x4001 },
    );
  });

  it("order keys maintain strict total order and never emit trailing zeros", () => {
    forall(
      gen.record({
        a: gen.pick(["1", "9", "A", "Z", "a", "y", "z", "z1", "V"] as const),
        b: gen.pick(["1", "9", "A", "Z", "a", "y", "z", "z1", "V"] as const),
      }),
      ({ a, b }) => {
        const afterA = orderAfter(a);
        const beforeA = orderBefore(a);
        expect(afterA > a && !afterA.endsWith("0")).toBe(true);
        expect(beforeA < a && !beforeA.endsWith("0")).toBe(true);
        if (a < b) {
          const mid = orderBetween(a, b);
          expect(a < mid && mid < b && !mid.endsWith("0")).toBe(true);
        }
      },
      { runs: 150, seed: 0x4002 },
    );
  });

  it("connector-avoid: segmentCrosses is symmetric and orthogonalRoute is permutation-invariant", () => {
    forall(
      gen.record({
        x1: gen.int(-50, 150),
        y1: gen.int(-50, 150),
        x2: gen.int(-50, 150),
        y2: gen.int(-50, 150),
        box: gen.record({ x: gen.int(0, 80), y: gen.int(0, 80), width: gen.int(10, 60), height: gen.int(10, 60) }),
      }),
      ({ x1, y1, x2, y2, box }) => {
        const a = { x: x1, y: y1 };
        const b = { x: x2, y: y2 };
        expect(segmentCrosses(a, b, box)).toBe(segmentCrosses(b, a, box));
      },
      { runs: 150, seed: 0x4003 },
    );

    const area: Rect = { x: 0, y: 0, width: 400, height: 300 };
    const fromBox: Rect = { x: 20, y: 120, width: 40, height: 40 };
    const toBox: Rect = { x: 320, y: 120, width: 40, height: 40 };
    const startPort: RoutePort = {
      point: { x: 60, y: 140 },
      heading: "e" as Heading,
      stub: stubFor(fromBox, { x: 60, y: 140 }, "e", 10),
      own: -1,
    };
    const endPort: RoutePort = {
      point: { x: 320, y: 140 },
      heading: "w" as Heading,
      stub: stubFor(toBox, { x: 320, y: 140 }, "w", 10),
      own: -1,
    };

    forall(
      gen.array(
        gen.record({ x: gen.int(80, 260), y: gen.int(40, 220), width: gen.int(20, 50), height: gen.int(20, 60) }),
        1,
        5,
      ),
      (walls) => {
        const r1 = orthogonalRoute({ area, blocked: walls, starts: [startPort], ends: [endPort], bendCost: 30, maxExpansions: 2000 });
        const r2 = orthogonalRoute({ area, blocked: [...walls].reverse(), starts: [startPort], ends: [endPort], bendCost: 30, maxExpansions: 2000 });
        expect(r2).toEqual(r1);
      },
      { runs: 100, seed: 0x4004 },
    );
  });

  it("dirty: markDirty respects clip, maxRects, and idempotency", () => {
    const clip: Rect = { x: 0, y: 0, width: 200, height: 200 };
    forall(
      gen.record({
        maxRects: gen.int(1, 5),
        rects: gen.array(
          gen.record({ x: gen.int(-40, 220), y: gen.int(-40, 220), width: gen.int(0, 80), height: gen.int(0, 80) }),
          0,
          10,
        ),
      }),
      ({ maxRects, rects }) => {
        let batch = dirtyBatch(clip, { maxRects });
        for (const r of rects) {
          const prev = batch;
          batch = markDirty(batch, r);
          const list = dirtyRects(batch);
          expect(list.length).toBeLessThanOrEqual(maxRects);
          for (const d of list) {
            expect(d.x).toBeGreaterThanOrEqual(clip.x);
            expect(d.y).toBeGreaterThanOrEqual(clip.y);
            expect(d.x + d.width).toBeLessThanOrEqual(clip.x + clip.width);
            expect(d.y + d.height).toBeLessThanOrEqual(clip.y + clip.height);
            expect(d.width).toBeGreaterThan(0);
            expect(d.height).toBeGreaterThan(0);
          }
          // Empty rects return identical batch reference.
          if (r.width === 0 || r.height === 0) {
            expect(batch).toBe(prev);
          }
          // Re-marking an already covered rect is a no-op if already contained.
          const clipped = intersectRects(clip, r);
          if (clipped !== undefined && list.some((d) => d.x <= clipped.x && d.y <= clipped.y && d.x + d.width >= clipped.x + clipped.width && d.y + d.height >= clipped.y + clipped.height)) {
            expect(markDirty(batch, r)).toBe(batch);
          }
        }
      },
      { runs: 150, seed: 0x4005 },
    );
  });

  it("hit: half-open bounds and topmost paint-order consistency", () => {
    forall(
      gen.record({
        px: gen.int(-20, 120),
        py: gen.int(-20, 120),
        targets: gen.array(
          gen.record({
            x: gen.int(0, 80),
            y: gen.int(0, 80),
            width: gen.int(0, 50),
            height: gen.int(0, 50),
            enabled: gen.bool(0.8),
          }),
          0,
          8,
        ),
      }),
      ({ px, py, targets }) => {
        const hitTargets = targets.map((t, idx) => ({
          key: `t-${idx}`,
          bounds: { x: t.x, y: t.y, width: t.width, height: t.height },
          enabled: t.enabled,
        }));
        const pt = { x: px, y: py };
        const top = hitTest(pt, hitTargets);
        const all = hitTestAll(pt, hitTargets);
        expect(top).toEqual(all[0]);
        for (const h of all) {
          expect(h.enabled).not.toBe(false);
          expect(containsPoint(h.bounds, pt)).toBe(true);
        }
        // Right/bottom edges are excluded.
        for (const t of hitTargets) {
          expect(containsPoint(t.bounds, { x: t.bounds.x + t.bounds.width, y: t.bounds.y })).toBe(false);
          expect(containsPoint(t.bounds, { x: t.bounds.x, y: t.bounds.y + t.bounds.height })).toBe(false);
        }
      },
      { runs: 150, seed: 0x4006 },
    );
  });

  it("snap: corrections stay bounded within threshold", () => {
    const targets: readonly Rect[] = [
      { x: 0, y: 0, width: 80, height: 60 },
      { x: 200, y: 0, width: 80, height: 60 },
      { x: 100, y: 150, width: 80, height: 60 },
    ];
    forall(
      gen.record({
        dx: gen.int(-150, 250),
        dy: gen.int(-150, 250),
        threshold: gen.int(0, 20),
        grid: gen.oneOf(gen.constant(undefined), gen.int(4, 24)),
        spacing: gen.bool(),
      }),
      ({ dx, dy, threshold, grid, spacing }) => {
        const origin: Rect = { x: 100, y: 0, width: 60, height: 60 };
        const res = snapOffset(origin, dx, dy, targets, threshold, { grid, spacing });
        expect(Math.abs(res.dx - dx)).toBeLessThanOrEqual(threshold + 1e-9);
        expect(Math.abs(res.dy - dy)).toBeLessThanOrEqual(threshold + 1e-9);

        const edge = snapEdge(origin.x + dx, "x", targets, threshold, { grid });
        expect(Math.abs(edge.value - (origin.x + dx))).toBeLessThanOrEqual(threshold + 1e-9);
      },
      { runs: 150, seed: 0x4007 },
    );
  });
});
