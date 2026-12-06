import { describe, expect, it } from "vite-plus/test";
import { getClientRect, canMeasureLayout } from "../src/measure";
import { createStore } from "../src/pure/store";
import { forall, gen } from "../../../scripts/lib/verify-kit";

function mockTransformedElement(
  layoutRect: { x: number; y: number; width: number; height: number },
  scaleX: number,
  scaleY: number,
  tx: number,
  ty: number,
  originPctX: number,
  originPctY: number,
): Element {
  const ox = (originPctX / 100) * layoutRect.width;
  const oy = (originPctY / 100) * layoutRect.height;
  const painted = {
    x: layoutRect.x + ox * (1 - scaleX) + tx,
    y: layoutRect.y + oy * (1 - scaleY) + ty,
    width: layoutRect.width * scaleX,
    height: layoutRect.height * scaleY,
  };
  const matrix = `matrix(${scaleX}, 0, 0, ${scaleY}, ${tx}, ${ty})`;
  const style = {
    transform: matrix,
    transformOrigin: `${originPctX}% ${originPctY}%`,
  } as CSSStyleDeclaration;
  return {
    getBoundingClientRect: () => ({ ...painted, top: painted.y, left: painted.x, right: painted.x + painted.width, bottom: painted.y + painted.height, toJSON: () => painted }),
    ownerDocument: {
      defaultView: {
        getComputedStyle: () => style,
      },
    },
  } as unknown as Element;
}

describe("runtime historical fix regressions (PBT)", () => {
  it("getClientRect recovers exact layout box across arbitrary scale, translation, and transform-origin", () => {
    forall(
      gen.record({
        x: gen.int(-200, 500),
        y: gen.int(-200, 500),
        width: gen.int(10, 400),
        height: gen.int(10, 400),
        scaleX: gen.pick([0.5, 0.75, 1, 1.25, 2]),
        scaleY: gen.pick([0.5, 0.75, 1, 1.5, 2]),
        tx: gen.int(-80, 80),
        ty: gen.int(-80, 80),
        ox: gen.pick([0, 25, 50, 100]),
        oy: gen.pick([0, 25, 50, 100]),
      }),
      ({ x, y, width, height, scaleX, scaleY, tx, ty, ox, oy }) => {
        const el = mockTransformedElement({ x, y, width, height }, scaleX, scaleY, tx, ty, ox, oy);
        expect(canMeasureLayout(el)).toBe(true);
        const recovered = getClientRect(el, { ignoreTransform: true });
        expect(recovered.x).toBeCloseTo(x, 6);
        expect(recovered.y).toBeCloseTo(y, 6);
        expect(recovered.width).toBeCloseTo(width, 6);
        expect(recovered.height).toBeCloseTo(height, 6);
      },
    );
  });

  it("createStore snapshot notification delivers events to remaining listeners when another listener unsubscribes mid-dispatch", () => {
    forall(gen.int(2, 8), (count) => {
      const store = createStore((s: number, delta: number) => s + delta, 0);
      const heard: number[] = [];
      let unsubFirst: (() => void) | undefined;
      unsubFirst = store.subscribe(() => {
        heard.push(0);
        unsubFirst?.();
      });
      for (let i = 1; i < count; i += 1) {
        store.subscribe(() => {
          heard.push(i);
        });
      }
      store.dispatch(1);
      expect(heard).toEqual(Array.from({ length: count }, (_, i) => i));
      heard.length = 0;
      store.dispatch(1);
      expect(heard).toEqual(Array.from({ length: count - 1 }, (_, i) => i + 1));
    });
  });
});
