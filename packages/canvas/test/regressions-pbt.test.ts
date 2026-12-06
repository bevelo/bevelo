// Deterministic property-based regression tests covering historical canvas fixes.

import { describe, expect, it, vi } from "vite-plus/test";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { connectorBounds, connectorRoute, deriveConnectors, memoryDocument, orderAfter, orderBefore, orderBetween, compareOrder, createDraftDocument, createTextEditor, TEXT_FONT_SIZE } from "../src";
import type { CanvasConnectorFields, MemoryElement, Rect } from "../src";
import { orthogonalRoute, polylineCrosses } from "../src/connector-avoid";
import type { Heading, RoutePort } from "../src/connector-avoid";
import { stubFor } from "../src/connector-avoid";

const ORDER_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

type TestConnector = MemoryElement & CanvasConnectorFields;

const isTestConnector = (el: MemoryElement): el is TestConnector => el["kind"] === "connector";

const validOrderKey = gen.map(
  gen.record({
    prefix: gen.string(ORDER_ALPHABET, 0, 5),
    last: gen.string("123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", 1, 1),
  }),
  ({ prefix, last }) => prefix + last,
);

const finiteBox = gen.record({
  x: gen.int(-500, 500),
  y: gen.int(-500, 500),
  width: gen.int(10, 200),
  height: gen.int(10, 200),
});

describe("canvas: historical fix regressions (PBT)", () => {
  it("draftDocument: field-level writes read immediately, commit only changed fields, and discard writes nothing", () => {
    const fieldOp = gen.oneOf(
      gen.record({ kind: gen.constant("draft" as const), field: gen.pick(["x", "y", "width", "height"] as const), value: gen.int(-200, 400) }),
      gen.record({ kind: gen.constant("draft" as const), field: gen.constant("colour" as const), value: gen.pick(["red", "blue", "green"] as const) }),
      gen.record({ kind: gen.constant("host" as const), field: gen.pick(["width", "height"] as const), value: gen.int(20, 300) }),
    );

    forall(
      gen.record({
        initial: finiteBox,
        ops: gen.array(fieldOp, 1, 16),
        commit: gen.bool(),
      }),
      ({ initial, ops, commit }) => {
        const startEl: MemoryElement = { id: "a", order: "1", bounds: initial, colour: "red" };
        const host = memoryDocument<MemoryElement>({ elements: [startEl] });
        const setSpy = vi.spyOn(host, "set");
        const draft = createDraftDocument({ document: host });

        const expectedDraft: Record<string, unknown> = {
          x: initial.x,
          y: initial.y,
          width: initial.width,
          height: initial.height,
          colour: "red",
        };
        const expectedHost: Record<string, unknown> = { ...expectedDraft };
        const touchedByDraft = new Set<string>();
        let expectedHostCalls = 0;

        draft.begin();
        expect(draft.active()).toBe(true);

        for (const op of ops) {
          if (op.kind === "draft") {
            draft.document.set("a", op.field, op.value);
            expectedDraft[op.field] = op.value;
            touchedByDraft.add(op.field);
            expect(setSpy.mock.calls.length).toBe(expectedHostCalls);
          } else {
            host.set("a", op.field, op.value);
            expectedHostCalls += 1;
            expectedHost[op.field] = op.value;
            if (!touchedByDraft.has(op.field)) {
              expectedDraft[op.field] = op.value;
            }
          }
          const read = draft.document.get("a");
          expect(read).toBeDefined();
          expect(read!.bounds).toEqual({
            x: expectedDraft["x"] as number,
            y: expectedDraft["y"] as number,
            width: expectedDraft["width"] as number,
            height: expectedDraft["height"] as number,
          });
          expect(read!["colour"]).toBe(expectedDraft["colour"]);
        }

        const callsBeforeEnd = setSpy.mock.calls.length;
        if (commit) {
          draft.commit();
          expect(draft.active()).toBe(false);
          const commitCalls = setSpy.mock.calls.slice(callsBeforeEnd);
          const writtenFields = commitCalls.map(([, field]) => field);
          // At most one write per changed field.
          expect(new Set(writtenFields).size).toBe(writtenFields.length);
          for (const field of writtenFields) {
            expect(touchedByDraft.has(field)).toBe(true);
            expect(Object.is(expectedDraft[field], expectedHost[field])).toBe(false);
          }
          const finalEl = host.get("a")!;
          expect(finalEl.bounds).toEqual({
            x: expectedDraft["x"] as number,
            y: expectedDraft["y"] as number,
            width: expectedDraft["width"] as number,
            height: expectedDraft["height"] as number,
          });
          expect(finalEl["colour"]).toBe(expectedDraft["colour"]);
        } else {
          draft.discard();
          expect(draft.active()).toBe(false);
          expect(setSpy.mock.calls.length).toBe(callsBeforeEnd);
          const finalRead = draft.document.get("a")!;
          expect(finalRead.bounds).toEqual({
            x: expectedHost["x"] as number,
            y: expectedHost["y"] as number,
            width: expectedHost["width"] as number,
            height: expectedHost["height"] as number,
          });
          expect(finalRead["colour"]).toBe(expectedHost["colour"]);
        }

        draft.destroy();
      },
      { runs: 150, seed: 0x202601 },
    );
  });

  it("deriveConnectors: derived bounds enclose endpoints, write nothing, and survive endpoint deletion", () => {
    forall(
      gen.record({
        from: gen.record({ x: gen.int(-200, 0), y: gen.int(-200, 200), width: gen.int(20, 80), height: gen.int(20, 80) }),
        to: gen.record({ x: gen.int(120, 400), y: gen.int(-200, 200), width: gen.int(20, 80), height: gen.int(20, 80) }),
        dx: gen.int(10, 120),
        dy: gen.int(-80, 80),
        routing: gen.pick(["straight", "elbow", "curved", "elbow-avoid"] as const),
        strokeWidth: gen.int(1, 8),
      }),
      ({ from, to, dx, dy, routing, strokeWidth }) => {
        const cEl: TestConnector = {
          id: "c1",
          order: "3",
          bounds: { x: 0, y: 0, width: 1, height: 1 },
          kind: "connector",
          fromId: "a",
          toId: "b",
          routing,
          arrow: "end",
          strokeWidth,
        };
        const aEl: MemoryElement = { id: "a", order: "1", bounds: from, kind: "rect" };
        const bEl: MemoryElement = { id: "b", order: "2", bounds: to, kind: "rect" };
        const host = memoryDocument<MemoryElement>({ elements: [aEl, bEl, cEl] });
        const setSpy = vi.spyOn(host, "set");
        const derived = deriveConnectors({ document: host, isConnector: isTestConnector });

        // Geometry reads derive bounds without writing to host.
        const viewConn = derived.document.get("c1")!;
        expect(setSpy).not.toHaveBeenCalled();

        const route = connectorRoute(routing, from, to);
        expect(route).toBeDefined();
        const expectedBox = connectorBounds(route!, strokeWidth);
        for (const pt of route!) {
          expect(pt.x).toBeGreaterThanOrEqual(viewConn.bounds.x);
          expect(pt.x).toBeLessThanOrEqual(viewConn.bounds.x + viewConn.bounds.width);
          expect(pt.y).toBeGreaterThanOrEqual(viewConn.bounds.y);
          expect(pt.y).toBeLessThanOrEqual(viewConn.bounds.y + viewConn.bounds.height);
        }
        if (routing !== "curved") {
          expect(viewConn.bounds).toEqual(expectedBox);
        }

        // Moving endpoint updates derived bounds on read with zero writes to connector.
        derived.document.set("b", "x", to.x + dx);
        derived.document.set("b", "y", to.y + dy);
        expect(setSpy.mock.calls.every(([id]) => id === "b")).toBe(true);
        const movedTo: Rect = { ...to, x: to.x + dx, y: to.y + dy };
        const movedRoute = connectorRoute(routing, from, movedTo)!;
        const movedConn = derived.document.get("c1")!;
        for (const pt of movedRoute) {
          expect(pt.x).toBeGreaterThanOrEqual(movedConn.bounds.x);
          expect(pt.x).toBeLessThanOrEqual(movedConn.bounds.x + movedConn.bounds.width);
          expect(pt.y).toBeGreaterThanOrEqual(movedConn.bounds.y);
          expect(pt.y).toBeLessThanOrEqual(movedConn.bounds.y + movedConn.bounds.height);
        }

        // Connector survives endpoint deletion and recovers when re-inserted.
        derived.document.delete("b");
        expect(derived.document.has("c1")).toBe(true);
        expect(derived.geometry("c1")).toBeUndefined();
        derived.document.insert({ ...bEl, bounds: movedTo });
        expect(derived.geometry("c1")).toBeDefined();

        derived.destroy();
      },
      { runs: 120, seed: 0x202602 },
    );
  });

  it("orthogonalRoute: routes stay inside area, avoid obstacle interiors, and keep axis-parallel segments", () => {
    const inside = (pt: { x: number; y: number }, area: Rect) =>
      pt.x >= area.x && pt.x <= area.x + area.width && pt.y >= area.y && pt.y <= area.y + area.height;

    forall(
      gen.record({
        gapX: gen.int(80, 260),
        startY: gen.int(40, 200),
        endY: gen.int(40, 200),
        wallY: gen.int(10, 180),
        wallH: gen.int(30, 100),
        bendCost: gen.int(0, 80),
      }),
      ({ gapX, startY, endY, wallY, wallH, bendCost }) => {
        const area: Rect = { x: 0, y: 0, width: 500, height: 400 };
        const fromBox: Rect = { x: 20, y: startY, width: 40, height: 40 };
        const toBox: Rect = { x: 20 + 40 + gapX + 60, y: endY, width: 40, height: 40 };
        const wall: Rect = { x: 20 + 40 + Math.floor(gapX / 2), y: wallY, width: 30, height: wallH };
        const blocked = [fromBox, toBox, wall];

        const makePorts = (box: Rect, own: number): RoutePort[] => {
          const headings: readonly Heading[] = ["e", "s", "w", "n"];
          return headings.map((heading) => {
            const point =
              heading === "e"
                ? { x: box.x + box.width, y: box.y + box.height / 2 }
                : heading === "w"
                  ? { x: box.x, y: box.y + box.height / 2 }
                  : heading === "n"
                    ? { x: box.x + box.width / 2, y: box.y }
                    : { x: box.x + box.width / 2, y: box.y + box.height };
            return { point, heading, stub: stubFor(box, point, heading, 10), own };
          });
        };

        const starts = makePorts(fromBox, 0);
        const ends = makePorts(toBox, 1);
        const route = orthogonalRoute({ area, blocked, starts, ends, bendCost, maxExpansions: 5000 });
        if (route === undefined) return true;

        expect(route.length).toBeGreaterThanOrEqual(2);
        expect(starts.some((s) => s.point.x === route[0]!.x && s.point.y === route[0]!.y)).toBe(true);
        const lastPt = route[route.length - 1]!;
        expect(ends.some((e) => e.point.x === lastPt.x && e.point.y === lastPt.y)).toBe(true);

        for (let i = 0; i < route.length; i += 1) {
          expect(inside(route[i]!, area)).toBe(true);
          if (i + 1 < route.length) {
            const a = route[i]!;
            const b = route[i + 1]!;
            expect(a.x === b.x || a.y === b.y).toBe(true);
          }
        }
        for (const box of blocked) {
          expect(polylineCrosses(route, box)).toBe(false);
        }
        return true;
      },
      { runs: 150, seed: 0x202603 },
    );
  });

  it("orderAfter / orderBefore / orderBetween / compareOrder: strict total order and no trailing zero", () => {
    forall(
      gen.record({
        k1: validOrderKey,
        k2: validOrderKey,
        steps: gen.int(1, 10),
      }),
      ({ k1, k2, steps }) => {
        let cur = k1;
        for (let i = 0; i < steps; i += 1) {
          const next = orderAfter(cur);
          expect(cur < next).toBe(true);
          expect(next.endsWith("0")).toBe(false);
          cur = next;
        }
        const before = orderBefore(k1);
        expect(before < k1).toBe(true);
        expect(before.endsWith("0")).toBe(false);

        if (k1 !== k2) {
          const low = k1 < k2 ? k1 : k2;
          const high = k1 < k2 ? k2 : k1;
          const mid = orderBetween(low, high);
          expect(low < mid && mid < high).toBe(true);
          expect(mid.endsWith("0")).toBe(false);
        }

        // Permutation-invariant sorting via compareOrder.
        const items: MemoryElement[] = [
          { id: "id-c", order: k1, bounds: { x: 0, y: 0, width: 10, height: 10 } },
          { id: "id-a", order: k1, bounds: { x: 0, y: 0, width: 10, height: 10 } },
          { id: "id-b", order: k2, bounds: { x: 0, y: 0, width: 10, height: 10 } },
        ];
        const forward = [...items].sort(compareOrder).map((el) => el.id);
        const reversed = [...items].reverse().sort(compareOrder).map((el) => el.id);
        expect(reversed).toEqual(forward);
      },
      { runs: 250, seed: 0x202604 },
    );
  });

  it("createTextEditor: textarea geometry and wrapping styles align with painted bounds", () => {
    forall(
      gen.record({
        bounds: finiteBox,
        scale: gen.float(0.25, 4),
        ox: gen.int(-200, 200),
        oy: gen.int(-200, 200),
      }),
      ({ bounds, scale, ox, oy }) => {
        const doc = memoryDocument<MemoryElement>({
          elements: [{ id: "t1", order: "1", bounds, text: "hello world" }],
        });
        const textarea = window.document.createElement("textarea");
        const editor = createTextEditor({
          document: doc,
          textarea,
          onEnd: () => {},
        });
        expect(editor.begin("t1", { scale, offset: { x: ox, y: oy } })).toBe(true);
        expect(textarea.style.left).toBe(`${bounds.x * scale + ox}px`);
        expect(textarea.style.top).toBe(`${bounds.y * scale + oy}px`);
        expect(textarea.style.width).toBe(`${bounds.width * scale}px`);
        expect(textarea.style.fontSize).toBe(`${TEXT_FONT_SIZE * scale}px`);
        expect(textarea.style.boxSizing).toBe("border-box");
        expect(textarea.style.overflow).toBe("hidden");
        expect(textarea.style.whiteSpace).toBe("pre-wrap");
        expect(textarea.style.overflowWrap).toBe("normal");
        expect(textarea.style.wordBreak).toBe("normal");
        expect(textarea.style.padding).toMatch(/^0(px)?$/);
        expect(textarea.style.margin).toMatch(/^0(px)?$/);
        editor.destroy();
      },
      { runs: 100, seed: 0x202605 },
    );
  });
});
