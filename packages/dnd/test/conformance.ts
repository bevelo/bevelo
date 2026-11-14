// Conformance suite for @ui-kit/dnd.
//
// docs/LIBRARY-PARITY.md §3.2: any implementation — this package, or an adapter over
// dnd-kit — is "swappable" when it passes these tests. Each test pins a documented
// contract line; none reads an internal helper or tuning constant.
import { describe, expect, it } from "vite-plus/test";
import type {
  Clock, Collision, CollisionInput, DragItem, DragPhase, DragSession, DragSessionOptions, Edge,
  PointerSensorEvent, PointerSensorState, Point, Rect, SensorReducer,
} from "../src/index";
type StrategyFn = (input: CollisionInput) => Collision | undefined;
// The members this suite uses, named structurally, so an adapter can satisfy it.
interface DragApi {
  readonly center: (rect: Rect) => Point;
  readonly intersection: (a: Rect, b: Rect) => Rect | undefined;
  readonly intersectionArea: (a: Rect, b: Rect) => number;
  readonly rectContains: (rect: Rect, point: Point) => boolean;
  readonly translateRect: (rect: Rect, delta: Point) => Rect;
  readonly clampPoint: (point: Point, rect: Rect) => Point;
  readonly distanceBetween: (a: Rect, b: Rect) => number;
  readonly closestCenter: StrategyFn;
  readonly closestCorners: StrategyFn;
  readonly rectIntersection: StrategyFn;
  readonly pointerWithin: (point: Point) => StrategyFn;
  readonly closestEdge: (options?: { readonly inset?: number }) => StrategyFn;
  readonly composeStrategies: (...strategies: readonly StrategyFn[]) => StrategyFn;
  readonly sortableStrategy: (orientation: "vertical" | "horizontal" | "grid") => StrategyFn;
  readonly nearestEdge: (rect: Rect, point: Point, inset?: number) => Edge;
  readonly applySort: (items: readonly DragItem[], activeId: string, overId: string) => string[];
  readonly createPointerSensor: (options: { readonly activationDistance?: number; readonly delayMs?: number; readonly clock: Clock }) => SensorReducer<PointerSensorState, PointerSensorEvent>;
  readonly createDragSession: <SensorState, Event>(options: DragSessionOptions<SensorState, Event>) => DragSession<Event>;
}
const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const item = (id: string, y: number): DragItem => ({ id, rect: rect(0, y, 100, 40) });
const items: readonly DragItem[] = [item("a", 0), item("b", 50), item("c", 100), item("d", 150)];
const ids = items.map((entry) => entry.id);
const candidates = [
  { id: "left", rect: rect(0, 0, 40, 40) },
  { id: "right", rect: rect(100, 0, 40, 40) },
  { id: "below", rect: rect(0, 100, 40, 40) },
];
const input: CollisionInput = { active: { id: "active", rect: rect(45, 45, 30, 30) }, candidates };
const twin = (id: string) => ({ id, rect: rect(0, 0, 50, 50) });
function session(api: DragApi, activationDistance: number): DragSession<PointerSensorEvent> {
  const clock: Clock = { now: () => 0 };
  return api.createDragSession<PointerSensorState, PointerSensorEvent>({
    sensor: api.createPointerSensor({ activationDistance, clock }),
    collision: api.closestCenter,
    items,
  });
}
export function runDndConformance(api: DragApi): void {
  describe("dnd: geometry identities", () => {
    // Geometry is the shared vocabulary: these identities are what strategies and
    // previews rely on, so they are contract rather than implementation detail.
    it("holds the identities strategies depend on", () => {
      const box = rect(10, 20, 100, 40);
      const other = rect(50, 10, 100, 80);
      expect([api.center(box), api.center(api.translateRect(box, { x: 5, y: -5 }))]).toEqual([{ x: 60, y: 40 }, { x: 65, y: 35 }]);
      expect(api.intersection(box, other)).toEqual(api.intersection(other, box));
      expect([api.intersectionArea(box, box), api.intersectionArea(box, rect(500, 500, 10, 10))]).toEqual([box.width * box.height, 0]);
      expect(api.intersectionArea(box, other)).toBe(api.intersectionArea(other, box));
      expect(api.intersection(box, rect(110, 20, 10, 10))).toBeUndefined();
      expect([api.rectContains(box, { x: 10, y: 20 }), api.rectContains(box, api.clampPoint({ x: -50, y: 500 }, box))]).toEqual([true, true]);
      expect(api.distanceBetween(box, other)).toBe(api.distanceBetween(other, box));
    });
  });
  describe("dnd: collision strategies", () => {
    // "Every collision strategy returns an existing candidate or undefined" — never
    // a fabricated id, and never a crash on a broken (NaN) measurement.
    it("returns an existing candidate or undefined", () => {
      const ids = new Set(candidates.map((candidate) => candidate.id));
      const strategies: readonly StrategyFn[] = [
        api.closestCenter, api.closestCorners, api.rectIntersection, api.pointerWithin({ x: 110, y: 10 }),
        api.closestEdge(), api.composeStrategies(api.rectIntersection, api.closestCenter),
        api.sortableStrategy("vertical"), api.sortableStrategy("grid"),
      ];
      for (const strategy of strategies) {
        const hit = strategy(input);
        expect(hit === undefined || ids.has(hit.id)).toBe(true);
        expect(strategy({ active: input.active, candidates: [] })).toBeUndefined();
        const broken = strategy({ active: input.active, candidates: [{ id: "broken", rect: rect(Number.NaN, 0, 10, 10) }] });
        expect(broken === undefined || broken.id === "broken").toBe(true);
      }
      expect([api.rectIntersection(input), api.pointerWithin({ x: 500, y: 500 })(input)]).toEqual([undefined, undefined]);
      expect(api.pointerWithin({ x: 110, y: 10 })(input)?.id).toBe("right");
    });
    // "Ties are broken by the candidate's index in the input order", deterministically;
    // nearestEdge resolves an exact tie in the documented top/right/bottom/left order.
    it("breaks ties deterministically", () => {
      const tieInput: CollisionInput = { active: { id: "active", rect: rect(10, 10, 20, 20) }, candidates: [twin("first"), twin("second")] };
      for (const strategy of [api.closestCenter, api.closestCorners, api.rectIntersection, api.closestEdge()]) {
        expect([strategy(tieInput)?.id, strategy(tieInput)?.id]).toEqual(["first", "first"]);
      }
      const box = rect(0, 0, 100, 50);
      expect([api.nearestEdge(box, { x: 50, y: 25 }), api.nearestEdge(box, { x: 100, y: 25 }), api.nearestEdge(box, { x: 0, y: 25 })]).toEqual(["top", "right", "left"]);
    });
  });
  describe("dnd: sorting", () => {
    // "Stable and pure: items that are not the active one keep their relative order,
    // and the input array is never touched"; the result is a permutation of the ids.
    it("applySort is a stable permutation moving the active item to the over slot", () => {
      for (const activeId of ids) {
        for (const overId of ids) {
          const order = api.applySort(items, activeId, overId);
          expect([...order].sort()).toEqual([...ids].sort());
          expect(order.filter((id) => id !== activeId)).toEqual(ids.filter((id) => id !== activeId));
          expect(order.indexOf(activeId)).toBe(ids.indexOf(overId));
        }
      }
      expect(api.applySort(items, "a", "c")).toEqual(["b", "c", "a", "d"]);
      expect(api.applySort(items, "a", "missing")).toEqual(ids);
      expect(items.map((entry) => entry.id)).toEqual(ids);
    });
  });
  describe("dnd: pointer activation", () => {
    // A drag exists only after the activation distance; a release below it is a click.
    it("reaches dragging only after the activation distance", () => {
      const drag = session(api, 6);
      const phases: DragPhase[] = [];
      drag.subscribe((state) => phases.push(state.phase));
      drag.dispatch({ type: "pointerdown", id: "a", pointerId: 1, at: { x: 0, y: 0 } });
      expect(drag.state.phase).toBe("pending");
      drag.dispatch({ type: "pointermove", pointerId: 1, at: { x: 5, y: 0 } });
      expect(drag.state.phase).toBe("pending");
      drag.dispatch({ type: "pointermove", pointerId: 1, at: { x: 6, y: 0 } });
      expect(drag.state.phase).toBe("dragging");
      expect(phases).toEqual(["pending", "dragging"]);
      drag.dispatch({ type: "pointermove", pointerId: 1, at: { x: 6, y: 60 } });
      // "The active item is never a candidate for itself."
      expect(drag.state.context.overId).not.toBe("a");
      expect(ids).toContain(drag.state.context.overId);
      drag.dispatch({ type: "pointerup", pointerId: 1, at: { x: 6, y: 60 } });
      expect(drag.state.phase).toBe("settling");
      drag.settle();
      expect(drag.state.phase).toBe("idle");
    });
    // A press released below the threshold returns to idle with no dragging phase.
    it("a press released below the threshold never becomes a drag", () => {
      const drag = session(api, 6);
      const phases: DragPhase[] = [];
      drag.subscribe((state) => phases.push(state.phase));
      drag.dispatch({ type: "pointerdown", id: "a", pointerId: 1, at: { x: 0, y: 0 } });
      drag.dispatch({ type: "pointermove", pointerId: 1, at: { x: 3, y: 2 } });
      drag.dispatch({ type: "pointerup", pointerId: 1, at: { x: 3, y: 2 } });
      expect(phases).not.toContain("dragging");
      expect(drag.state.phase).toBe("idle");
      expect(drag.state.context.order).toEqual(ids);
    });
  });
}