import { describe, expect, it, vi } from "vite-plus/test";
import { canvasAgentTools, createCanvasCollabHub } from "../src/agent";
import { rectsIntersect } from "../src/geometry";
import { memoryDocument } from "../src/memory";
import type { MemoryElement } from "../src/memory";
import { compareOrder } from "../src/order";
import { livePeers } from "../src/presence";
import type { PresencePeer } from "../src/presence";
import { createStructure } from "../src/structure";
import type { ElementTraits, ToolIntent } from "../src/tool";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { box, drag, sessionHarness, shapeOf } from "./support/recorder";

const traits = (element: MemoryElement): ElementTraits => ({
  locked: false,
  editable: false,
  linkable: true,
  container: element.kind === "group" || element.kind === "frame" ? element.kind : undefined,
});

function shape(intent: ToolIntent, id: string, order: string): MemoryElement {
  return { ...shapeOf(intent, id, order), kind: intent.kind };
}

describe("canvas: hierarchical spatial pyramid & scale", () => {
  it("memoryDocument.list agrees with brute-force intersection+order across all levels and zoomed-out queries (PBT)", () => {
    const sizeGen = gen.pick([12, 180, 420, 1800, 6000, 22000]);
    const itemGen = gen.record({
      x: gen.int(-20_000, 20_000),
      y: gen.int(-20_000, 20_000),
      w: sizeGen,
      h: sizeGen,
      order: gen.pick(["a", "b", "c", "V", "V0", "m", "z"]),
    });
    const queryGen = gen.record({
      x: gen.int(-25_000, 15_000),
      y: gen.int(-25_000, 15_000),
      w: gen.pick([20, 640, 6000, 16_000, 40_000]),
      h: gen.pick([20, 480, 6000, 16_000, 40_000]),
    });

    forall(
      gen.record({
        items: gen.array(itemGen, 5, 45),
        queries: gen.array(queryGen, 3, 6),
        moveIdx: gen.int(0, 4),
        dx: gen.int(-5000, 5000),
      }),
      ({ items, queries, moveIdx, dx }) => {
        const elements: MemoryElement[] = items.map((it, idx) => ({
          id: `e-${idx}`,
          order: it.order,
          bounds: { x: it.x, y: it.y, width: it.w, height: it.h },
        }));
        const doc = memoryDocument({ elements });
        const moved = elements[moveIdx % elements.length]!;
        doc.set(moved.id, "x", moved.bounds.x + dx);
        elements[moveIdx % elements.length] = {
          ...moved,
          bounds: { ...moved.bounds, x: moved.bounds.x + dx },
        };

        for (const q of queries) {
          const rect = { x: q.x, y: q.y, width: q.w, height: q.h };
          const actual = doc.list(rect).map((el) => el.id);
          const expected = elements
            .filter((el) => rectsIntersect(el.bounds, rect))
            .sort(compareOrder)
            .map((el) => el.id);
          expect(actual).toEqual(expected);
        }
      },
      { runs: 120 },
    );
  });

  it("handles 20k elements with zoomed-out tile queries and moving large frames", () => {
    const initial: MemoryElement[] = Array.from({ length: 20_000 }, (_, idx) => ({
      id: `n-${idx}`,
      order: String(idx).padStart(6, "0"),
      bounds: { x: (idx % 200) * 200, y: Math.floor(idx / 200) * 200, width: 100, height: 80 },
    }));
    initial.push({ id: "frame", order: "z", bounds: { x: 0, y: 0, width: 2400, height: 1800 } });
    const doc = memoryDocument({ elements: initial });

    // Zoomed-out query (> 256 level-0 cells, answered through coarse tile directory).
    const wide = doc.list({ x: 0, y: 0, width: 10_000, height: 8_000 });
    expect(wide.some((e) => e.id === "frame")).toBe(true);
    expect(wide.length).toBeGreaterThan(1900);

    doc.set("frame", "x", 30_000);
    doc.set("frame", "y", 15_000);
    expect(doc.list({ x: 100, y: 100, width: 20, height: 20 }).some((e) => e.id === "frame")).toBe(false);
    expect(doc.list({ x: 30_050, y: 15_050, width: 20, height: 20 }).some((e) => e.id === "frame")).toBe(true);
  });

  it("structure updates leaf insert and remove incrementally without full list rebuilds", () => {
    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "g1", order: "01", kind: "group", bounds: box(0, 0, 10, 10) },
        { id: "a", order: "03", bounds: box(0, 0, 20, 20), parentId: "g1" },
      ],
    });
    const view = createStructure({
      document: doc,
      parentField: "parentId",
      containerOf: (el) => (el.kind === "group" ? "group" : undefined),
    });
    expect(view.structure.childrenOf("g1")).toEqual(["a"]);
    const baseListCalls = doc.listCalls;

    doc.insert({ id: "b", order: "02", bounds: box(100, 50, 30, 30), parentId: "g1" });
    expect(doc.listCalls).toBe(baseListCalls);
    expect(view.structure.childrenOf("g1")).toEqual(["b", "a"]);
    expect(view.document.get("g1")?.bounds).toEqual(box(0, 0, 130, 80));

    doc.delete("b");
    expect(doc.listCalls).toBe(baseListCalls);
    expect(view.structure.childrenOf("g1")).toEqual(["a"]);
    expect(view.document.get("g1")?.bounds).toEqual(box(0, 0, 20, 20));
    view.destroy();
  });

  it("session keeps defaultOrder incremental and scopes snap.targets to near the viewport", () => {
    const { session, document } = sessionHarness({
      elements: [
        { id: "near", order: "01", bounds: box(10, 10, 20, 20) },
        { id: "far", order: "02", bounds: box(50_000, 50_000, 20, 20) },
      ],
      shape,
      more: { snap: true, traits },
    });
    const listSpy = vi.spyOn(document, "list");
    session.tools.use("rect");
    drag(session, [40, 40], [80, 80]);
    drag(session, [90, 90], [130, 130]);

    const worldQueries = listSpy.mock.calls.filter(([r]) => r.width >= 1e5);
    expect(worldQueries.length).toBeLessThanOrEqual(1);
    session.tools.use("select");
    listSpy.mockClear();
    drag(session, [50, 50], [60, 60]);
    expect(listSpy.mock.calls.some(([r]) => r.width >= 1e5)).toBe(false);
    session.destroy();
  });
});

describe("canvas: multi-user & multi-agent collaboration", () => {
  it("supports PresencePeer actorType/status and atomic hub leases with expiration", () => {
    let nowMs = 1000;
    const peers: PresencePeer[] = [
      { id: "u1", name: "Alice", colour: "#4f8cff", actorType: "human", seen: 950 },
      { id: "ag1", name: "LayoutBot", colour: "#ff5c93", actorType: "agent", status: "arranging", seen: 980 },
    ];
    expect(livePeers(peers, nowMs).map((p) => p.actorType)).toEqual(["human", "agent"]);

    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "n1", order: "a", bounds: box(0, 0, 40, 40) },
        { id: "n2", order: "b", bounds: box(60, 0, 40, 40) },
      ],
    });
    const hub = createCanvasCollabHub({ document: doc, now: () => nowMs, defaultLeaseMs: 500 });

    expect(hub.acquireLease("agent-1", ["n1", "n2"])).toEqual({ ok: true, leased: ["n1", "n2"], conflicts: [] });
    // Second actor cannot steal an active lease or mutate atomically over it.
    expect(hub.acquireLease("agent-2", ["n2"]).ok).toBe(false);
    const blocked = hub.transact("agent-2", [{ op: "set", id: "n2", field: "x", value: 999 }]);
    expect(blocked).toEqual({ ok: false, applied: 0, conflicts: [{ id: "n2", holder: "agent-1", reason: "lease" }] });
    expect(doc.get("n2")?.bounds.x).toBe(60);

    // Lease expires cleanly when clock passes TTL.
    nowMs = 1600;
    expect(hub.leaseOf("n2")).toBeUndefined();
    expect(hub.transact("agent-2", [{ op: "set", id: "n2", field: "x", value: 120 }]).ok).toBe(true);
    expect(doc.get("n2")?.bounds.x).toBe(120);
  });

  it("isolates undo/redo per actor and leaves other actors' concurrent work untouched", () => {
    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: box(0, 0, 20, 20), text: "init-a" },
        { id: "b", order: "b", bounds: box(40, 0, 20, 20), text: "init-b" },
      ],
    });
    const hub = createCanvasCollabHub({ document: doc });

    hub.transact("agent-1", [
      { op: "set", id: "a", field: "x", value: 100 },
      { op: "insert", element: { id: "c", order: "c", bounds: box(80, 0, 20, 20) } },
    ]);
    hub.transact("human-1", [{ op: "set", id: "b", field: "y", value: 75 }]);

    expect(hub.undo("agent-1")).toBe(true);
    expect(doc.get("a")?.bounds.x).toBe(0);
    expect(doc.has("c")).toBe(false);
    expect(doc.get("b")?.bounds.y).toBe(75);

    expect(hub.redo("agent-1")).toBe(true);
    expect(doc.get("a")?.bounds.x).toBe(100);
    expect(doc.has("c")).toBe(true);

    // Undo respects active leases held by another actor.
    hub.acquireLease("human-1", ["a"]);
    expect(hub.undo("agent-1")).toBe(false);
    expect(doc.get("a")?.bounds.x).toBe(100);
  });

  it("exposes bounded region query and collab agent tools without disturbing human selection", () => {
    const elements: MemoryElement[] = Array.from({ length: 120 }, (_, i) => ({
      id: `item-${i}`,
      order: String(i).padStart(4, "0"),
      bounds: box((i % 10) * 30, Math.floor(i / 10) * 30, 20, 20),
    }));
    const { session, document } = sessionHarness({ elements, shape, more: { traits } });
    session.tools.use("select");
    drag(session, [5, 5], [5, 5]);
    expect(session.selection.ids()).toEqual(["item-0"]);

    const hub = createCanvasCollabHub({ document });
    const tools = canvasAgentTools(session, { hub, actorId: "layout-agent" });
    const byName = new Map(tools.map((t) => [t.name, t]));

    const region = byName.get("canvas_query_region")?.execute?.({
      rect: box(0, 0, 1000, 1000),
      limit: 15,
    }) as { total: number; truncated: boolean; items: unknown[] };
    expect(region.total).toBe(120);
    expect(region.truncated).toBe(true);
    expect(region.items).toHaveLength(15);

    byName.get("canvas_batch_edit")?.execute?.({
      ops: [{ op: "set", id: "item-5", field: "x", value: 444 }],
    });
    expect(document.get("item-5")?.bounds.x).toBe(444);
    expect(session.selection.ids()).toEqual(["item-0"]);

    byName.get("canvas_actor_undo")?.execute?.({ direction: "undo" });
    expect(document.get("item-5")?.bounds.x).toBe(150);
    session.destroy();
  });

  it("supports selectiveUndo, atomic stale field checks, and human lease bypass", () => {
    const doc = memoryDocument<MemoryElement>({
      elements: [
        { id: "a", order: "a", bounds: box(10, 20, 40, 40), colour: "#111111" },
        { id: "b", order: "b", bounds: box(80, 20, 40, 40), colour: "#222222" },
      ],
    });
    const hub = createCanvasCollabHub({ document: doc });

    hub.acquireLease("agent-1", ["a"]);
    // Human bypasses an active agent lease and receives notifiedHolders.
    const humanBypass = hub.transact(
      "human-1",
      [{ op: "set", id: "a", field: "x", value: 30 }],
      { bypassLease: true },
    );
    expect(humanBypass).toEqual({ ok: true, applied: 1, conflicts: [], notifiedHolders: ["agent-1"] });
    expect(doc.get("a")?.bounds.x).toBe(30);

    // Stale expected check rejects the entire transaction atomically before writing any op.
    const stale = hub.transact("agent-1", [
      { op: "set", id: "b", field: "y", value: 99 },
      { op: "set", id: "a", field: "x", value: 50, expected: 10 },
    ]);
    expect(stale).toEqual({
      ok: false,
      applied: 0,
      conflicts: [{ id: "a", holder: "stale", field: "x", reason: "stale" }],
    });
    expect(doc.get("b")?.bounds.y).toBe(20);

    hub.releaseLease("agent-1", ["a"]);
    hub.transact("agent-1", [
      { op: "set", id: "a", field: "x", value: 200, expected: 30 },
      { op: "set", id: "a", field: "colour", value: "#ff0000" },
    ]);
    // Human subsequently edits x after the agent batch.
    hub.transact("human-1", [{ op: "set", id: "a", field: "x", value: 500 }]);

    const selective = hub.selectiveUndo("agent-1");
    expect(selective).toEqual({
      ok: true,
      reverted: 1,
      skipped: [{ id: "a", field: "x" }],
    });
    expect(doc.get("a")?.bounds.x).toBe(500);
    expect(doc.get("a")?.colour).toBe("#111111");
  });
});
