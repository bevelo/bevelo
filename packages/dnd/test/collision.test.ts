import { describe, expect, it } from "vite-plus/test";
import {
  closestCenter,
  closestCorners,
  closestEdge,
  composeStrategies,
  createSpatialIndex,
  nearestEdge,
  pointerWithin,
  rectIntersection,
  withHysteresis,
} from "../src/pure/collision";
import type { CollisionInput, CollisionCandidate } from "../src/pure/collision";
import type { Rect } from "../src/pure/geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});

const candidate = (id: string, box: Rect): CollisionCandidate => ({ id, rect: box });

const input = (active: Rect, candidates: readonly CollisionCandidate[]): CollisionInput => ({
  active: { id: "active", rect: active },
  candidates,
});

describe("closestCenter", () => {
  it("picks the nearest centre", () => {
    const hit = closestCenter(
      input(rect(100, 0, 10, 10), [
        candidate("far", rect(400, 0, 10, 10)),
        candidate("near", rect(120, 0, 10, 10)),
      ]),
    );
    expect(hit?.id).toBe("near");
    expect(hit?.score).toBe(20);
  });

  it("breaks a tie by input order", () => {
    const hit = closestCenter(
      input(rect(100, 0, 10, 10), [
        candidate("first", rect(50, 0, 10, 10)),
        candidate("second", rect(160, 0, 10, 10)),
      ]),
    );
    expect(hit?.id).toBe("first");
  });

  it("is undefined with no candidates", () => {
    expect(closestCenter(input(rect(0, 0, 10, 10), []))).toBeUndefined();
  });

  it("never picks a candidate with a broken measurement", () => {
    const hit = closestCenter(
      input(rect(0, 0, 10, 10), [
        candidate("broken", rect(Number.NaN, Number.NaN, 10, 10)),
        candidate("sound", rect(100, 0, 10, 10)),
      ]),
    );
    expect(hit?.id).toBe("sound");
    expect(Number.isFinite(hit?.score)).toBe(true);
  });
});

describe("closestCorners", () => {
  it("uses the nearest pair of corners, not the centres", () => {
    // The long, thin active rect is much closer to "wide" at its corner than
    // its centre is, so the corner measure must choose differently.
    const hit = closestCorners(
      input(rect(0, 0, 100, 4), [
        candidate("wide", rect(110, 0, 400, 4)),
        candidate("tall", rect(400, 0, 4, 400)),
      ]),
    );
    expect(hit?.id).toBe("wide");
  });

  it("is undefined with no candidates", () => {
    expect(closestCorners(input(rect(0, 0, 10, 10), []))).toBeUndefined();
  });
});

describe("rectIntersection", () => {
  it("picks the largest overlap, scored so lower is better", () => {
    const hit = rectIntersection(
      input(rect(0, 0, 100, 100), [
        candidate("sliver", rect(90, 0, 100, 20)),
        candidate("half", rect(50, 0, 100, 100)),
      ]),
    );
    expect(hit?.id).toBe("half");
    expect(hit?.score).toBe(-5000);
  });

  it("is undefined when nothing overlaps", () => {
    expect(rectIntersection(input(rect(0, 0, 10, 10), [candidate("away", rect(20, 20, 10, 10))]))).toBeUndefined();
  });
});

describe("pointerWithin", () => {
  const strategy = pointerWithin({ x: 30, y: 30 });

  it("picks the candidate under the point", () => {
    const hit = strategy(
      input(rect(0, 0, 10, 10), [candidate("away", rect(60, 60, 20, 20)), candidate("under", rect(0, 0, 50, 50))]),
    );
    expect(hit?.id).toBe("under");
  });

  it("picks the smallest box when targets are nested", () => {
    const hit = strategy(
      input(rect(0, 0, 10, 10), [candidate("outer", rect(0, 0, 100, 100)), candidate("inner", rect(20, 20, 20, 20))]),
    );
    expect(hit?.id).toBe("inner");
  });

  it("is undefined when the point is outside every candidate", () => {
    expect(strategy(input(rect(0, 0, 10, 10), [candidate("away", rect(60, 60, 20, 20))]))).toBeUndefined();
  });
});

describe("nearestEdge", () => {
  const box = rect(0, 0, 100, 100);

  it("names the edge nearest the point", () => {
    expect(nearestEdge(box, { x: 50, y: 5 })).toBe("top");
    expect(nearestEdge(box, { x: 97, y: 50 })).toBe("right");
    expect(nearestEdge(box, { x: 50, y: 97 })).toBe("bottom");
    expect(nearestEdge(box, { x: 3, y: 50 })).toBe("left");
  });

  it("treats the inset as a ring inside the rect", () => {
    expect(nearestEdge(box, { x: 50, y: 15 }, 20)).toBe("top");
  });
});

describe("closestEdge", () => {
  const above = rect(0, 100, 100, 20);
  const active = rect(40, 70, 20, 20); // centre (50, 80), above the candidate

  it("scores a candidate before the active rect as negative", () => {
    const hit = closestEdge()(input(active, [candidate("row", above)]));
    expect(hit?.id).toBe("row");
    expect(hit?.score).toBe(-20);
  });

  it("scores a candidate after the active rect as positive", () => {
    // The active centre is below the candidate, so its nearest edge is the
    // candidate's bottom edge: a positive score means "insert after".
    const below = rect(0, 130, 100, 20);
    const hit = closestEdge()(input(rect(40, 170, 20, 20), [candidate("row", below)]));
    expect(hit?.score).toBe(30);
  });

  it("prefers the closest edge overall and breaks ties by input order", () => {
    const hit = closestEdge()(
      input(rect(40, 70, 20, 20), [
        candidate("same", rect(0, 100, 100, 20)),
        candidate("same-again", rect(100, 100, 100, 20)),
      ]),
    );
    expect(hit?.id).toBe("same");
  });

  it("is undefined with no candidates", () => {
    expect(closestEdge()(input(active, []))).toBeUndefined();
  });
});

describe("composeStrategies", () => {
  it("keeps the first non-undefined answer", () => {
    const composed = composeStrategies(
      () => undefined,
      closestCenter,
      () => ({ id: "never", score: 0 }),
    );
    const hit = composed(input(rect(0, 0, 10, 10), [candidate("only", rect(30, 0, 10, 10))]));
    expect(hit?.id).toBe("only");
  });

  it("is undefined when every strategy passes", () => {
    expect(composeStrategies(() => undefined, () => undefined)(input(rect(0, 0, 10, 10), []))).toBeUndefined();
  });
});

describe("withHysteresis", () => {
  // Two 50px rows centred at y=100 and y=200: the raw boundary sits at y=150.
  const rows = [candidate("home", rect(0, 75, 100, 50)), candidate("rival", rect(0, 175, 100, 50))];
  const at = (activeId: string, centreY: number): CollisionInput => ({
    active: { id: activeId, rect: rect(0, centreY - 25, 100, 50) },
    candidates: rows,
  });

  it("holds the incumbent while the challenger's lead stays inside the band", () => {
    const strategy = withHysteresis(closestCenter, () => 10);
    // Home wins outright first, then the pointer crosses the boundary but the
    // rival's lead (10) does not exceed the band, so home keeps it.
    expect(strategy(at("a", 140))?.id).toBe("home");
    expect(strategy(at("a", 155))?.id).toBe("home");
    // Past the band the challenger takes over; on the way back the dead zone
    // straddles the boundary, so home needs a lead over 10 to reclaim it.
    expect(strategy(at("a", 165))?.id).toBe("rival");
    expect(strategy(at("a", 155))?.id).toBe("rival");
    expect(strategy(at("a", 145))?.id).toBe("rival");
    expect(strategy(at("a", 140))?.id).toBe("home");
  });

  it("starts each drag on the raw argmin", () => {
    const strategy = withHysteresis(closestCenter, () => 10);
    strategy(at("a", 140));
    // A different active id has no incumbent: the same geometry answers raw.
    expect(strategy(at("b", 155))?.id).toBe("rival");
  });

  it("passes undefined through and clears the incumbent", () => {
    let answering = true;
    const gated = withHysteresis(
      (value) => (answering ? closestCenter(value) : undefined),
      () => 10,
    );
    expect(gated(at("a", 140))?.id).toBe("home");
    answering = false;
    expect(gated(at("a", 165))).toBeUndefined();
    answering = true;
    // The pass broke the streak, so this is a fresh argmin, not a held answer.
    expect(gated(at("a", 155))?.id).toBe("rival");
  });

  it("applies deadband magnitude properly for signed closestEdge strategies", () => {
    const strategy = withHysteresis(closestEdge(), () => 12);
    // Home: top edge at y=75, bottom at y=125. Rival: top at y=175, bottom at y=225.
    // Active rect centre at y=130 -> distance to home bottom is 5 (score +5), to rival top is 45 (score -45).
    expect(strategy(at("a", 130))?.id).toBe("home");
    // Centre at y=155 -> distance to home bottom is 30, to rival top is 20 -> lead is 10 <= band 12 -> holds home.
    expect(strategy(at("a", 155))?.id).toBe("home");
    // Centre at y=160 -> distance to home bottom is 35, to rival top is 15 -> lead is 20 > 12 -> switches to rival.
    expect(strategy(at("a", 160))?.id).toBe("rival");
  });
});

describe("spatial index and dual-mode pointerWithin", () => {
  it("matches linear rectIntersection and pointerWithin across 200+ candidates", () => {
    const many: CollisionCandidate[] = [];
    for (let row = 0; row < 20; row += 1) {
      for (let col = 0; col < 12; col += 1) {
        const id = `cell-${row}-${col}`;
        many.push(candidate(id, rect(col * 80, row * 60, 70, 50)));
      }
    }
    const broken = candidate("broken", rect(Number.NaN, 0, 50, 50));
    const all = [broken, ...many];
    const spatialIndex = createSpatialIndex(all);
    expect(spatialIndex.size).toBe(all.length);

    const probes: readonly Rect[] = [
      rect(100, 100, 90, 70),
      rect(620, 480, 60, 45),
      rect(2000, 2000, 40, 40),
    ];
    for (const active of probes) {
      const linear = rectIntersection({ active: { id: "active", rect: active }, candidates: all });
      const indexed = rectIntersection({
        active: { id: "active", rect: active },
        candidates: all,
        spatialIndex,
      });
      expect(indexed).toEqual(linear);
    }

    const pt = { x: 185, y: 145 };
    expect(pointerWithin(pt)({ active: { id: "active", rect: rect(0, 0, 10, 10) }, candidates: all, spatialIndex })).toEqual(
      pointerWithin(pt)({ active: { id: "active", rect: rect(0, 0, 10, 10) }, candidates: all }),
    );
  });

  it("supports direct CollisionInput calls using input.pointer or active center fallback", () => {
    const targets = [
      candidate("outer", rect(0, 0, 200, 200)),
      candidate("inner", rect(50, 50, 40, 40)),
    ];
    expect(
      pointerWithin({
        active: { id: "drag", rect: rect(0, 0, 20, 20) },
        candidates: targets,
        pointer: { x: 60, y: 60 },
      })?.id,
    ).toBe("inner");
    expect(
      pointerWithin({
        active: { id: "drag", rect: rect(60, 60, 20, 20) },
        candidates: targets,
      })?.id,
    ).toBe("inner");
  });
});
