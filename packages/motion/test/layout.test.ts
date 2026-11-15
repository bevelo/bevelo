import { describe, expect, it, vi } from "vite-plus/test";
import { linear } from "../src/easing";
import {
  applyTransform,
  flipTransform,
  layoutAnimation,
  measure,
  type LayoutElement,
  type LayoutRect,
  type LayoutSnapshot,
} from "../src/layout";
import { createTestDriver } from "./driver";

// A fake element: a mutable rect and an inline style, the two things the binding
// really touches. Structural typing means no casts and no jsdom, which keeps the
// module testable in a plain Node process like every other file in this package.
// The rect a test mutates inside `run`; LayoutRect is read-only because a
// snapshot must not change, but the fake element's own layout does.
interface MutableRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Surface {
  readonly element: LayoutElement;
  readonly style: { transform: string; transformOrigin: string };
  readonly rect: MutableRect;
}

function createSurface(
  initial: Partial<LayoutRect> = {},
  log?: string[],
  name = "a",
): Surface {
  const rect: MutableRect = { x: 0, y: 0, width: 100, height: 100, ...initial };
  const style = { transform: "", transformOrigin: "50% 50%" };
  const element: LayoutElement = {
    style,
    getBoundingClientRect: () => {
      log?.push(`measure:${name}`);
      return { ...rect };
    },
  };
  return { element, style, rect };
}

function snapshot(rect: Partial<LayoutRect>): LayoutSnapshot {
  return { rect: { x: 0, y: 0, width: 100, height: 100, ...rect } };
}

describe("measure", () => {
  it("reads the bounding rect into a plain snapshot", () => {
    const surface = createSurface({ x: 10, y: 20, width: 30, height: 40 });
    expect(measure(surface.element)).toEqual({
      rect: { x: 10, y: 20, width: 30, height: 40 },
    });
  });

  it("copies the rect, so a later layout change cannot rewrite a past snapshot", () => {
    const surface = createSurface({ width: 30 });
    const before = measure(surface.element);
    surface.rect.width = 300;
    expect(before.rect.width).toBe(30);
    expect(measure(surface.element).rect.width).toBe(300);
  });
});

describe("flipTransform", () => {
  it("reports no difference for identical snapshots", () => {
    const same = snapshot({ x: 12, y: 34, width: 56, height: 78 });
    expect(flipTransform(same, same)).toEqual({
      translateX: 0,
      translateY: 0,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it("reports the move as a translation and leaves the size alone", () => {
    const transform = flipTransform(
      snapshot({ x: 10, y: 20 }),
      snapshot({ x: 70, y: 5 }),
    );
    expect(transform).toEqual({
      translateX: 60,
      translateY: -15,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it("reports a size change as scale factors", () => {
    const transform = flipTransform(
      snapshot({ width: 100, height: 50 }),
      snapshot({ width: 250, height: 25 }),
    );
    expect(transform.scaleX).toBe(2.5);
    expect(transform.scaleY).toBe(0.5);
    expect(transform.translateX).toBe(0);
    expect(transform.translateY).toBe(0);
  });

  it("keeps scale at 1 on the axis whose size did not change", () => {
    const transform = flipTransform(
      snapshot({ width: 100, height: 100 }),
      snapshot({ width: 300, height: 100 }),
    );
    expect(transform.scaleX).toBe(3);
    expect(transform.scaleY).toBe(1);
  });

  it("cannot scale a zero-size source, so it reports scale 1", () => {
    const transform = flipTransform(
      snapshot({ width: 0, height: 0 }),
      snapshot({ width: 50, height: 80 }),
    );
    expect(transform.scaleX).toBe(1);
    expect(transform.scaleY).toBe(1);
  });

  it("shrinks to nothing when the target has no size", () => {
    const transform = flipTransform(
      snapshot({ width: 50, height: 80 }),
      snapshot({ width: 0, height: 0 }),
    );
    expect(transform.scaleX).toBe(0);
    expect(transform.scaleY).toBe(0);
  });

  it("rejects non-finite snapshots instead of writing a NaN transform", () => {
    expect(() => flipTransform(snapshot({ x: Number.NaN }), snapshot({}))).toThrow(RangeError);
    expect(() =>
      flipTransform(snapshot({}), snapshot({ height: Number.POSITIVE_INFINITY })),
    ).toThrow(RangeError);
  });
});

describe("applyTransform", () => {
  it("writes the inverse transform synchronously, with the top-left origin", () => {
    const surface = createSurface();
    applyTransform(
      surface.element,
      snapshot({ x: 0, y: 0 }),
      snapshot({ x: 40, y: -20 }),
      { driver: createTestDriver(), durationMs: 100, easing: linear },
    );

    // It now sits at (40, -20); undoing the move means translating back.
    expect(surface.style.transform).toBe("translate(-40px, 20px) scale(1, 1)");
    expect(surface.style.transformOrigin).toBe("0 0");
  });

  it("animates on the scheduler and clears the transform when the motion ends", () => {
    const driver = createTestDriver();
    const surface = createSurface();
    applyTransform(
      surface.element,
      snapshot({ x: 0, y: 0 }),
      snapshot({ x: 40, y: -20 }),
      { driver, durationMs: 100, easing: linear },
    );

    driver.scheduler.advance(50);
    expect(surface.style.transform).toBe("translate(-20px, 10px) scale(1, 1)");

    driver.scheduler.advance(50);
    expect(surface.style.transform).toBe("");
    // The origin the host set inline is restored, not leaked as "0 0".
    expect(surface.style.transformOrigin).toBe("50% 50%");
  });

  it("does nothing when the element did not move", () => {
    const driver = createTestDriver();
    const surface = createSurface();
    const same = snapshot({ x: 5, y: 5 });
    applyTransform(surface.element, same, same, { driver, durationMs: 100 });
    expect(surface.style.transform).toBe("");
    expect(surface.style.transformOrigin).toBe("50% 50%");
    driver.scheduler.advance(200);
    expect(surface.style.transform).toBe("");
  });

  it("does nothing under reduced motion", () => {
    const driver = createTestDriver(true);
    const surface = createSurface();
    applyTransform(surface.element, snapshot({}), snapshot({ x: 80 }), {
      driver,
      durationMs: 100,
    });
    expect(surface.style.transform).toBe("");
    driver.scheduler.advance(200);
    expect(surface.style.transform).toBe("");
  });

  it("jumps without a transform when the duration is zero", () => {
    const driver = createTestDriver();
    const surface = createSurface();
    applyTransform(surface.element, snapshot({}), snapshot({ x: 80 }), {
      driver,
      durationMs: 0,
    });
    expect(surface.style.transform).toBe("");
    driver.scheduler.advance(100);
    expect(surface.style.transform).toBe("");
  });

  it("supersedes a running flip instead of letting both write the element", () => {
    const driver = createTestDriver();
    const surface = createSurface();
    applyTransform(surface.element, snapshot({}), snapshot({ x: 50 }), {
      driver,
      durationMs: 100,
      easing: linear,
    });
    driver.scheduler.advance(50);
    expect(surface.style.transform).toBe("translate(-25px, 0px) scale(1, 1)");

    // A second flip starts from the element's current layout (already at x=50).
    applyTransform(surface.element, snapshot({ x: 50 }), snapshot({ x: 50, width: 150 }), {
      driver,
      durationMs: 200,
      easing: linear,
    });
    expect(surface.style.transform).toBe("translate(0px, 0px) scale(0.66667, 1)");

    // The first flip would have ended at t=100; it must not clear the second one.
    driver.scheduler.advance(60);
    expect(surface.style.transform).not.toBe("");

    driver.scheduler.advance(140);
    expect(surface.style.transform).toBe("");
  });

  it("works without an injected driver", () => {
    // No Node test environment has matchMedia, so the default driver falls back to
    // "no reduced motion" and a real scheduler; a zero duration keeps this case
    // deterministic while still exercising that default.
    const surface = createSurface();
    expect(() =>
      applyTransform(surface.element, snapshot({}), snapshot({ x: 10 }), {
        durationMs: 0,
      }),
    ).not.toThrow();
    expect(surface.style.transform).toBe("");
    expect(surface.style.transformOrigin).toBe("50% 50%");
  });

  it("rejects a negative duration", () => {
    const surface = createSurface();
    expect(() =>
      applyTransform(surface.element, snapshot({}), snapshot({ x: 10 }), {
        driver: createTestDriver(),
        durationMs: -1,
      }),
    ).toThrow(RangeError);
  });
});

describe("layoutAnimation", () => {
  it("runs the callback between the two measurements", async () => {
    const driver = createTestDriver();
    const log: string[] = [];
    const surface = createSurface({}, log);
    const done = layoutAnimation(
      [surface.element],
      () => {
        log.push("run");
        surface.rect.x = 30;
      },
      { driver, durationMs: 0, easing: linear },
    );
    await done;
    expect(log).toEqual(["measure:a", "run", "measure:a"]);
  });

  it("measures every element before writing any transform", async () => {
    const driver = createTestDriver();
    const log: string[] = [];
    const first = createSurface({}, log, "first");
    const second = createSurface({}, log, "second");
    const done = layoutAnimation(
      [first.element, second.element],
      () => log.push("run"),
      { driver, durationMs: 0, easing: linear },
    );
    await done;
    expect(log).toEqual(["measure:first", "measure:second", "run", "measure:first", "measure:second"]);
  });

  it("applies the flip and resolves when the motion ends", async () => {
    const driver = createTestDriver();
    const surface = createSurface({ x: 0, y: 0 });
    const done = layoutAnimation(
      [surface.element],
      () => {
        surface.rect.x = 30;
      },
      { driver, durationMs: 100, easing: linear },
    );

    expect(surface.style.transform).toBe("translate(-30px, 0px) scale(1, 1)");
    driver.scheduler.advance(100);
    await done;
    expect(surface.style.transform).toBe("");
  });

  it("uses the scheduler for the frame boundary", async () => {
    const driver = createTestDriver();
    const request = vi.spyOn(driver.scheduler, "request");
    const surface = createSurface();
    const done = layoutAnimation(
      [surface.element],
      () => {
        surface.rect.x = 30;
      },
      { driver, durationMs: 100, easing: linear },
    );

    // One frame is pending; nothing moves until the clock hands it over.
    expect(request).toHaveBeenCalledTimes(1);
    const inverted = surface.style.transform;
    expect(inverted).toBe("translate(-30px, 0px) scale(1, 1)");

    driver.scheduler.advance(16);
    expect(surface.style.transform).not.toBe(inverted);
    expect(request).toHaveBeenCalled();

    driver.scheduler.advance(100);
    await done;
    expect(surface.style.transform).toBe("");
  });

  it("respects reduced motion: the layout changes, nothing animates, it resolves at once", async () => {
    const driver = createTestDriver(true);
    const surface = createSurface();
    let ran = 0;
    const done = layoutAnimation(
      [surface.element],
      () => {
        ran += 1;
        surface.rect.x = 60;
      },
      { driver, durationMs: 500 },
    );

    // No frame was needed and no measurement was taken.
    await done;
    expect(ran).toBe(1);
    expect(surface.rect.x).toBe(60);
    expect(surface.style.transform).toBe("");
    expect(driver.scheduler.now()).toBe(0);
  });

  it("handles two elements independently", async () => {
    const driver = createTestDriver();
    const mover = createSurface({ x: 0, y: 0 });
    const grower = createSurface({ x: 100, y: 0, width: 100, height: 100 });
    const done = layoutAnimation(
      [mover.element, grower.element],
      () => {
        mover.rect.x = 30;
        grower.rect.width = 200;
      },
      { driver, durationMs: 100, easing: linear },
    );

    expect(mover.style.transform).toBe("translate(-30px, 0px) scale(1, 1)");
    // Only the width changed, so only the x axis is scaled.
    expect(grower.style.transform).toBe("translate(0px, 0px) scale(0.5, 1)");

    driver.scheduler.advance(100);
    await done;
    expect(mover.style.transform).toBe("");
    expect(grower.style.transform).toBe("");
  });

  it("cancels a flip still running before measuring the new layout", async () => {
    const driver = createTestDriver();
    const surface = createSurface({ x: 0 });
    const first = layoutAnimation(
      [surface.element],
      () => {
        surface.rect.x = 100;
      },
      { driver, durationMs: 100, easing: linear },
    );
    driver.scheduler.advance(50);
    expect(surface.style.transform).toBe("translate(-50px, 0px) scale(1, 1)");

    // The second layout change owns the element from here: the first flip must
    // neither be measured nor clear the transform the second one writes.
    const second = layoutAnimation(
      [surface.element],
      () => {
        surface.rect.x = 200;
      },
      { driver, durationMs: 100, easing: linear },
    );
    await first;
    expect(surface.style.transform).toBe("translate(-100px, 0px) scale(1, 1)");

    // t=100: exactly when the first flip would have ended.
    driver.scheduler.advance(50);
    expect(surface.style.transform).not.toBe("");

    driver.scheduler.advance(50);
    await second;
    expect(surface.style.transform).toBe("");
  });

  it("resolves without a transform when the layout did not change", async () => {
    const driver = createTestDriver();
    const surface = createSurface();
    const done = layoutAnimation([surface.element], () => {}, { driver, durationMs: 200 });
    await done;
    expect(surface.style.transform).toBe("");
    expect(driver.scheduler.now()).toBe(0);
  });

  it("runs the callback and resolves when there are no elements", async () => {
    const driver = createTestDriver();
    let ran = 0;
    const done = layoutAnimation([], () => {
      ran += 1;
    }, { driver });
    await done;
    expect(ran).toBe(1);
  });

  it("rejects a bad duration before changing the layout", () => {
    const driver = createTestDriver();
    const surface = createSurface();
    let ran = 0;
    expect(() =>
      layoutAnimation(
        [surface.element],
        () => {
          ran += 1;
        },
        { driver, durationMs: Number.NaN },
      ),
    ).toThrow(RangeError);
    expect(ran).toBe(0);
    expect(surface.style.transform).toBe("");
  });
});
