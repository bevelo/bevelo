import { describe, expect, it } from "vite-plus/test";
import { applyListDrop } from "../src/pure/apply";
import { dropIndexAt } from "../src/pure/reorder";
import { spatialMove, type SpatialCandidate } from "../src/pure/spatial";
import { dragReducer, hitTest, idle, noModifiers } from "../src/pure/state";
import { createWriter } from "../src/live/writer";
import { forall, gen } from "../../../scripts/lib/verify-kit";
import { layoutOf, listZone, ROW, rowCentre } from "./drag-fixtures";

describe("dnd historical fix regressions (PBT)", () => {
  it("hysteresis dead-band suppresses gap oscillation within +/- (hysteresis - 1) px of midpoint", () => {
    const keys = ["a", "b", "c", "d", "e"];
    const layout = layoutOf(listZone("z", keys));
    // Item "b" spans y = 20..40, so the midpoint separating gap 1 and gap 2 is y = 30.
    const midpoint = ROW + ROW / 2;
    const prev = hitTest(layout, { x: 50, y: 21 }, null, 8);
    expect(prev?.gap).toBe(1);

    forall(gen.int(1, 7), (pastMid) => {
      const probed = hitTest(layout, { x: 50, y: midpoint + pastMid }, prev, 8);
      expect(probed?.gap).toBe(1);
    });
    expect(hitTest(layout, { x: 50, y: midpoint + 9 }, prev, 8)?.gap).toBe(2);
  });

  it("dropIndexAt is monotonically non-decreasing with pointer position along axis", () => {
    forall(
      gen.record({
        heights: gen.array(gen.int(10, 60), 1, 10),
        y1: gen.int(-20, 400),
        y2: gen.int(-20, 400),
      }),
      ({ heights, y1, y2 }) => {
        let y = 0;
        const rects = heights.map((h) => {
          const r = { x: 0, y, width: 100, height: h };
          y += h;
          return r;
        });
        const lo = Math.min(y1, y2);
        const hi = Math.max(y1, y2);
        expect(dropIndexAt(rects, { x: 50, y: lo }, "vertical")).toBeLessThanOrEqual(
          dropIndexAt(rects, { x: 50, y: hi }, "vertical"),
        );
      },
    );
  });

  it("swap operation in applyListDrop is an exact involution", () => {
    const base = ["k0", "k1", "k2", "k3", "k4"].map((id) => ({ id }));
    forall(gen.record({ a: gen.int(0, 4), b: gen.int(0, 4) }), ({ a, b }) => {
      if (a === b) return;
      const drop = {
        operation: "swap" as const,
        zone: "z",
        ids: [base[a]!.id] as const,
        from: [{ parentId: "z", before: null }] as const,
        with: base[b]!.id,
        withFrom: { parentId: "z", before: null },
      };
      const once = applyListDrop(base, drop, { key: (x) => x.id });
      const twice = applyListDrop(once, drop, { key: (x) => x.id });
      expect(twice).toEqual(base);
    });
  });

  it("grab offset keeps pointer relative position invariant on start and refuses duplicate start while dragging", () => {
    const layout = layoutOf(listZone("z", ["a", "b", "c"]));
    const reduce = dragReducer({});
    forall(gen.record({ dx: gen.int(-40, 40), dy: gen.int(-8, 8), row: gen.int(0, 2) }), ({ dx, dy, row }) => {
      const origin = rowCentre(row);
      const pointer = { x: origin.x + dx, y: origin.y + dy };
      const s = reduce(idle, {
        type: "start",
        ids: [`${"abc"[row]}`],
        primary: `${"abc"[row]}`,
        input: "pointer",
        pointer,
        layout,
        modifiers: noModifiers,
      });
      expect(s.phase).toBe("dragging");
      if (s.phase === "dragging") {
        expect(s.pointer).toEqual(pointer);
        expect(reduce(s, { ...s, type: "start", ids: ["a"], primary: "a", input: "pointer", pointer, layout, modifiers: noModifiers })).toBe(s);
      }
    });
  });

  it("spatialMove mirrors ArrowLeft and ArrowRight cleanly under RTL", () => {
    const rowItems: SpatialCandidate[] = [
      { id: "c0", rect: { x: 0, y: 0, width: 40, height: 20 } },
      { id: "c1", rect: { x: 50, y: 0, width: 40, height: 20 } },
      { id: "c2", rect: { x: 100, y: 0, width: 40, height: 20 } },
    ];
    forall(gen.pick(["c0", "c1", "c2"] as const), (current) => {
      expect(spatialMove(rowItems, current, "ArrowRight", { rtl: false })).toBe(
        spatialMove(rowItems, current, "ArrowLeft", { rtl: true }),
      );
      expect(spatialMove(rowItems, current, "ArrowLeft", { rtl: false })).toBe(
        spatialMove(rowItems, current, "ArrowRight", { rtl: true }),
      );
    });
  });
});

describe("historical fix regressions (property-based)", () => {
  it("6766e6c6: a row's layout rect is read minus the offset it is painted at while a transition runs", () => {
    forall(
      gen.record({
        x: gen.int(-200, 200),
        y: gen.int(-200, 200),
        paintX: gen.int(-40, 40),
        paintY: gen.int(-40, 40),
        animating: gen.bool(),
      }),
      (cfg) => {
        const painted = cfg.animating ? { x: cfg.paintX, y: cfg.paintY } : undefined;
        const writer = createWriter({
          move() {},
          hide() {},
          painted: () => painted,
          reset() {},
        });
        const el = {
          getBoundingClientRect: () => ({ x: cfg.x, y: cfg.y, width: 12, height: 8 }),
        } as unknown as Element;
        const rect = writer.rect(el);
        expect(rect.x).toBe(cfg.x - (painted?.x ?? 0));
        expect(rect.y).toBe(cfg.y - (painted?.y ?? 0));
        expect(rect.width).toBe(12);
        expect(rect.height).toBe(8);
        writer.reset();
      },
      { runs: 120 },
    );
  });
});
