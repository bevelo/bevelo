/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop, createRectCache } from "@bevelo/runtime";
import type { ManualFrameLoop } from "@bevelo/runtime";
import { createScene } from "../src/live/scene";
import type { Scene, SceneMode, SceneOptions } from "../src/live/scene";

// jsdom has no layout and no compositor, which is exactly the seam this module needs: the
// box is stubbed per element, and the transform is read back off the inline style the
// writer assigned. The frame loop is the runtime's real manual loop.

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const ORIGINAL_COMPUTED_STYLE = Object.getOwnPropertyDescriptor(window, "getComputedStyle");

/** jsdom computes no transform; this is the one style property the measurement reads. */
function stubComputedStyle(transform: string, origin = "0px 0px"): void {
  Object.defineProperty(window, "getComputedStyle", {
    configurable: true,
    writable: true,
    value: () => ({ transform, transformOrigin: origin }) as unknown as CSSStyleDeclaration,
  });
}

/** The box each element reports, so a test can move an element by moving its box. */
const boxes = new WeakMap<Element, Box>();

function createElement(parent?: Element): HTMLElement {
  const element = document.createElement("div");
  (parent ?? document.body).append(element);
  return element;
}

/** Places an element: the stub is the measurement, and calling it again is a layout change. */
function place(element: HTMLElement, box: Box): void {
  if (!boxes.has(element)) {
    element.getBoundingClientRect = () => {
      const current = boxes.get(element);
      // A stub read for an element the test never placed is a test bug, not a measurement.
      if (current === undefined) throw new Error("no box was placed for this element");
      return {
        x: current.x,
        y: current.y,
        width: current.width,
        height: current.height,
        top: current.y,
        left: current.x,
        right: current.x + current.width,
        bottom: current.y + current.height,
        toJSON: () => current,
      } as DOMRect;
    };
  }
  boxes.set(element, box);
}

/** The inline transform the writer produced, as numbers. Absent channels read as identity. */
function translateOf(element: HTMLElement): { x: number; y: number } {
  const match = /translate3d\(([^,]+), ([^,]+), ([^)]+)\)/.exec(element.style.transform);
  if (match === null) return { x: 0, y: 0 };
  return { x: Number.parseFloat(match[1] ?? "0"), y: Number.parseFloat(match[2] ?? "0") };
}

function scaleOf(element: HTMLElement): { x: number; y: number } {
  const transform = element.style.transform;
  const pair = /scale\(([^,]+), ([^)]+)\)/.exec(transform);
  if (pair !== null) {
    return { x: Number.parseFloat(pair[1] ?? "1"), y: Number.parseFloat(pair[2] ?? "1") };
  }
  const single = /scale\(([^)]+)\)/.exec(transform);
  if (single !== null) {
    const value = Number.parseFloat(single[1] ?? "1");
    return { x: value, y: value };
  }
  return { x: 1, y: 1 };
}

/** The scene under test, with the pieces every test wants. */
interface Rig {
  readonly loop: ManualFrameLoop;
  readonly scene: Scene;
}

function createRig(options: Partial<SceneOptions> = {}): Rig {
  const loop = createManualFrameLoop();
  const scene = createScene({
    frame: loop,
    reducedMotion: () => false,
    // A linear tween makes every assertion an arithmetic fact rather than a spring trace.
    policy: { type: "tween", durationMs: 100, ease: "linear" },
    ...options,
  });
  return { loop, scene };
}

/** The layout box a moving element ends up with, in the shape the stubs take. */
const CARD: Box = { x: 0, y: 0, width: 100, height: 50 };

beforeEach(() => {
  stubComputedStyle("none");
});

afterEach(() => {
  if (ORIGINAL_COMPUTED_STYLE) Object.defineProperty(window, "getComputedStyle", ORIGINAL_COMPUTED_STYLE);
  else Reflect.deleteProperty(window, "getComputedStyle");
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("a position move", () => {
  it("translates from the old box to the new one and lands exactly on identity", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });

    // The inversion is written synchronously: the old box is what the browser paints next.
    // The element is laid out at y=100, so displaying it at y=0 is a -100px translate.
    expect(card.style.transform).toBe("translate3d(0px, -100px, 0px)");
    expect(scene.projecting).toBe(true);

    loop.advance(16);
    expect(translateOf(card).y).toBeCloseTo(-84, 6);

    loop.advance(34);
    expect(translateOf(card).y).toBeCloseTo(-50, 6);

    loop.advance(60);
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
    expect(scene.projecting).toBe(false);
    await expect(done).resolves.toBeUndefined();
  });
});

describe("a size change", () => {
  it("scales the element and counter-scales a position child about its ancestor's origin", async () => {
    const { loop, scene } = createRig();
    const panel = createElement();
    const icon = createElement(panel);
    place(panel, { x: 0, y: 0, width: 100, height: 100 });
    place(icon, { x: 10, y: 20, width: 20, height: 20 });
    scene.register("panel", panel, { mode: "size" });
    scene.register("icon", icon, { mode: "position" });

    scene.commit(() => {
      // The panel doubles; the icon keeps its size and its flow position doubles with it.
      place(panel, { x: 0, y: 0, width: 200, height: 200 });
      place(icon, { x: 20, y: 40, width: 20, height: 20 });
    });

    expect(panel.style.transform).toBe("scale(0.5, 0.5)");
    expect(panel.style.transformOrigin).toBe("0px 0px");
    // Counter-scale 2 (the inverse of the panel's start scale), its own delta divided by the
    // ancestor's scale because the translate is applied inside the ancestor's scaled space,
    // and the origin at the panel's top-left so the child does not drift either.
    expect(icon.style.transform).toBe("translate3d(-20px, -40px, 0px) scale(2, 2)");
    expect(icon.style.transformOrigin).toBe("-20px -40px");

    loop.advance(50);
    // Halfway: the panel is at 0.75 and the icon is exactly its inverse, so text and borders
    // are never stretched no matter where in the flight a frame lands.
    expect(scaleOf(panel).x).toBeCloseTo(0.75, 6);
    expect(scaleOf(icon).x).toBeCloseTo(1 / scaleOf(panel).x, 6);
    expect(scaleOf(icon).y).toBeCloseTo(1 / scaleOf(panel).y, 6);

    loop.advance(100);
    expect(panel.style.transform).toBe("scale(1, 1)");
    expect(icon.style.transform).toBe("translate3d(0px, 0px, 0px) scale(1, 1)");
    expect(scene.projecting).toBe(false);
  });
});

describe("an element that does not move", () => {
  it("gets no transform written at all", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    const still = createElement();
    place(card, CARD);
    place(still, { x: 200, y: 0, width: 60, height: 60 });
    scene.register("card", card, { mode: "position" });
    scene.register("still", still, { mode: "position" });

    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(200);
    await done;

    // Not "identity": no write at all. An element the scene never needed to move keeps the
    // style it had, which is what lets a scene sit on markup another subsystem styles.
    expect(still.getAttribute("style")).toBeNull();
    expect(still.style.transform).toBe("");
  });
});

describe("interruption", () => {
  it("starts the second motion from the displayed box, not the layout box", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    const first = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);

    // What the browser would report mid-flight: the layout box plus the travel still written
    // on the element. This is the painted measurement the scene reads for the "before" box.
    const shown = translateOf(card).y;
    expect(shown).toBeCloseTo(-50, 6);
    place(card, { ...CARD, y: 100 + shown });

    const second = scene.commit(() => {
      place(card, { ...CARD, y: 200 });
    });

    // Continuity: the displayed box is still at 50 (200 - 150), and this is not the
    // layout-only answer (-200), which would jump the element back to the top.
    expect(translateOf(card).y).toBeCloseTo(-150, 6);
    expect(translateOf(card).y).not.toBeCloseTo(-200, 6);

    loop.advance(200);
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
    await Promise.all([first, second]);
  });
});

describe("shared", () => {
  it("starts the arrival on the leaving box and crossfades it in, leaving the outgoing element alone", async () => {
    const { loop, scene } = createRig();
    const leaving = createElement();
    const arriving = createElement();
    place(leaving, { x: 0, y: 100, width: 100, height: 100 });
    place(arriving, { x: 300, y: 0, width: 200, height: 200 });
    scene.register("old", leaving, { mode: "shared", sharedId: "card" });
    scene.register("new", arriving, { mode: "shared", sharedId: "card" });

    const done = scene.commit(() => {
      leaving.remove();
    });

    // The arrival takes the leaving box: translated onto it and scaled to its size.
    expect(arriving.style.transform).toBe("translate3d(-300px, 100px, 0px) scale(0.5, 0.5)");
    expect(arriving.style.opacity).toBe("0");
    expect(leaving.getAttribute("style")).toBeNull();

    loop.advance(150);
    // circOut over the first half reaches the 0.95 knee exactly at the halfway point.
    expect(Number.parseFloat(arriving.style.opacity)).toBeCloseTo(0.95, 6);
    loop.advance(150);
    expect(arriving.style.opacity).toBe("1");
    loop.advance(100);
    expect(arriving.style.transform).toBe("translate3d(0px, 0px, 0px) scale(1, 1)");
    await done;

    // Unregistering the outgoing element afterwards is the host's job and writes nothing:
    // it is already out of the document, and "left alone" means exactly that.
    scene.unregister("old");
    expect(leaving.getAttribute("style")).toBeNull();
  });

  it("pairs an arrival registered inside the commit with the element leaving in it", async () => {
    const { loop, scene } = createRig();
    const leaving = createElement();
    place(leaving, { x: 0, y: 100, width: 100, height: 100 });
    scene.register("old", leaving, { mode: "shared", sharedId: "card" });

    const arriving = createElement();
    place(arriving, { x: 300, y: 0, width: 200, height: 200 });
    const done = scene.commit(() => {
      leaving.remove();
      // A host that mounts and registers the arrival in the same synchronous change: the
      // arrival has no box of its own to invert from, so the leaving element supplies it.
      scene.register("new", arriving, { mode: "shared", sharedId: "card" });
    });

    expect(arriving.style.transform).toBe("translate3d(-300px, 100px, 0px) scale(0.5, 0.5)");
    expect(arriving.style.opacity).toBe("0");
    loop.advance(400);
    expect(arriving.style.opacity).toBe("1");
    await done;
  });
});

describe("an element whose layout box cannot be derived", () => {
  it("is skipped and the commit still resolves", async () => {
    // A rotated element: the runtime reports canMeasureLayout false, and there is no box to
    // invert. The honest answer is to count it settled rather than to guess a box.
    stubComputedStyle("matrix(0.866, 0.5, -0.5, 0.866, 0, 0)");
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });

    await expect(done).resolves.toBeUndefined();
    expect(scene.projecting).toBe(false);
    expect(card.getAttribute("style")).toBeNull();
    // Pay the frame creating the scene asked for; after that the loop is asleep.
    loop.advance(16);
    const frames = loop.stats.frames;
    loop.advance(300);
    expect(loop.stats.frames).toBe(frames);
  });
});

describe("reduced motion", () => {
  it("runs the DOM change, writes no transform, and resolves at once", async () => {
    const { loop, scene } = createRig({ reducedMotion: () => true });
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    let mutated = false;
    const done = scene.commit(() => {
      mutated = true;
      place(card, { ...CARD, y: 100 });
    });

    expect(mutated).toBe(true);
    await expect(done).resolves.toBeUndefined();
    expect(card.getAttribute("style")).toBeNull();
    // The layout change is real, it just does not travel.
    expect(card.getBoundingClientRect().y).toBe(100);

    // Nothing animates afterwards: the loop is asleep once the creation frame is paid.
    loop.advance(32);
    const frames = loop.stats.frames;
    loop.advance(300);
    expect(loop.stats.frames).toBe(frames);
  });

  it("lands a projection already in flight instead of freezing it mid-offset", async () => {
    let reduced = false;
    const { loop, scene } = createRig({ reducedMotion: () => reduced });
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    expect(translateOf(card).y).not.toBe(0);

    reduced = true;
    const done = scene.commit(() => {
      place(card, { ...CARD, y: 200 });
    });

    // Reduced motion removes the travel, not the arrival: a stale offset would be worse than
    // the write the preference was supposed to prevent.
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
    await done;
    expect(card.getBoundingClientRect().y).toBe(200);
  });
});

describe("dispose mid-projection", () => {
  it("stops writing and leaves the elements as they are", () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });
    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    const written = card.style.transform;
    expect(written).not.toBe("");

    scene.dispose();
    loop.advance(500);

    expect(card.style.transform).toBe(written);
    expect(scene.projecting).toBe(false);
    // The writer takes back only the hint it added; the host may keep or unmount the element.
    expect(card.style.willChange).toBe("");
    expect(() => scene.commit(() => undefined)).toThrow(/after dispose/);
    expect(() => scene.register("other", createElement())).toThrow(/after dispose/);
  });
});

describe("the registration contract", () => {
  it("rejects a duplicate id, a second registration of one element, and a second scene", () => {
    const { scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card);

    expect(() => scene.register("card", createElement())).toThrow(/already registered/);
    expect(() => scene.register("other", card)).toThrow(/already registered as "card"/);

    // One scene per element, enforced across scenes: two scenes writing one transform is the
    // bug the whole "one writer" rule exists to make impossible.
    const other = createScene({ frame: createManualFrameLoop(), reducedMotion: () => false });
    expect(() => other.register("card", card)).toThrow(/belongs to scene/);
    other.dispose();
  });

  it("rejects a shared element without a sharedId, and a sharedId on another mode", () => {
    const { scene } = createRig();
    expect(() => scene.register("a", createElement(), { mode: "shared" })).toThrow(/needs a sharedId/);
    expect(() => scene.register("b", createElement(), { mode: "position", sharedId: "card" })).toThrow(
      /sharedId belongs to mode "shared"/,
    );
  });

  it("ignores an unknown unregister and lands a projecting element at its layout box", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });
    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);

    expect(() => scene.unregister("nothing")).not.toThrow();
    scene.unregister("card");

    // The host is taking the element back: it must not carry an inline offset into its next
    // home, so the channels the projection drove are landed at identity.
    expect(translateOf(card).y).toBe(0);
    expect(scene.projecting).toBe(false);
    await expect(done).resolves.toBeUndefined();

    // The other element was travelling in the same commit and is unaffected by the removal:
    // one unregistration must not settle a scene that still owes a frame.
    const other = createElement();
    place(other, { x: 0, y: 0, width: 60, height: 60 });
    scene.register("other", other, { mode: "position" });
    const second = scene.commit(() => {
      place(other, { x: 0, y: 60, width: 60, height: 60 });
    });
    loop.advance(50);
    scene.unregister("other");
    expect(translateOf(other).y).toBe(0);
    await second;
  });

  it("commits a run() that does not change the layout without writing anything", async () => {
    const { scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card);
    await expect(scene.commit(() => undefined)).resolves.toBeUndefined();
    expect(card.getAttribute("style")).toBeNull();
  });

  it("refuses a commit from inside a run() callback", () => {
    const { scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card);
    expect(() =>
      scene.commit(() => {
        scene.commit(() => undefined);
      }),
    ).toThrow(/not re-entrant/);
  });
});

describe("settled()", () => {
  it("resolves immediately when idle and after the flight otherwise", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });
    await expect(scene.settled()).resolves.toBeUndefined();

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    const settled = scene.settled();
    let answered = false;
    void settled.then(() => {
      answered = true;
    });
    loop.advance(50);
    await Promise.resolve();
    expect(answered).toBe(false);

    loop.advance(200);
    await expect(settled).resolves.toBeUndefined();
  });
});

describe("a shared element with no partner", () => {
  it("behaves like a size change and does not touch opacity", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, { x: 0, y: 0, width: 100, height: 100 });
    scene.register("card", card, { mode: "shared", sharedId: "card" });

    // Neither element leaves, so there is nothing to crossfade to: the element changed its
    // own box, which is a size projection. Shared is a matching rule, not a second motion.
    const done = scene.commit(() => {
      place(card, { x: 100, y: 0, width: 200, height: 100 });
    });
    expect(card.style.transform).toBe("translate3d(-100px, 0px, 0px) scale(0.5, 1)");
    expect(card.style.opacity).toBe("");

    loop.advance(200);
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px) scale(1, 1)");
    await done;
  });
});

describe("an element that appears", () => {
  it("is not animated in from nowhere when it is registered inside the commit", async () => {
    const { scene } = createRig();
    const card = createElement();
    place(card, CARD);

    const done = scene.commit(() => {
      // A non-shared arrival has no "before" box, and inventing one would animate it in from
      // somewhere it never was: it simply appears at its layout position.
      scene.register("new", card, { mode: "position" });
    });

    await expect(done).resolves.toBeUndefined();
    expect(card.getAttribute("style")).toBeNull();
  });
});

describe("an element that was not rendered before the commit", () => {
  it("is not animated in from the top-left corner", async () => {
    const { scene } = createRig();
    const card = createElement();
    // display:none measures as a zero box at the origin; inverting that would fly the card
    // in diagonally from the corner, which is a worse artifact than appearing where it is.
    place(card, { x: 0, y: 0, width: 0, height: 0 });
    scene.register("card", card, { mode: "position" });

    const done = scene.commit(() => {
      place(card, { x: 40, y: 40, width: 100, height: 50 });
    });

    await expect(done).resolves.toBeUndefined();
    expect(card.getAttribute("style")).toBeNull();
  });
});

describe("a size ancestor that does not resize", () => {
  it("does not counter-scale its position child", async () => {
    const { loop, scene } = createRig();
    const panel = createElement();
    const icon = createElement(panel);
    place(panel, { x: 0, y: 0, width: 100, height: 100 });
    place(icon, { x: 10, y: 10, width: 20, height: 20 });
    scene.register("panel", panel, { mode: "size" });
    scene.register("icon", icon, { mode: "position" });

    scene.commit(() => {
      place(panel, { x: 50, y: 0, width: 100, height: 100 });
      place(icon, { x: 60, y: 10, width: 20, height: 20 });
    });

    // The panel translates -50px in CSS; the child's viewport delta matches its ancestor's,
    // so subtracting the ancestor delta leaves no duplicate transform on the child.
    expect(panel.style.transform).toBe("translate3d(-50px, 0px, 0px)");
    expect(icon.style.transform).toBe("");
    expect(icon.style.transformOrigin).toBe("");
    loop.advance(200);
  });
});

describe("construction", () => {
  it("rejects a negative crossfade and an unknown mode", () => {
    expect(() => createScene({ frame: createManualFrameLoop(), crossfadeMs: -1 })).toThrow(RangeError);
    const { scene } = createRig();
    // Reachable from JavaScript, where the union is not enforced: failing at registration
    // names the typo instead of silently defaulting the element to "position".
    expect(() =>
      scene.register("bad", createElement(), { mode: "scale" as unknown as SceneMode }),
    ).toThrow(/unknown mode/);
  });

  it("reads the runtime environment when no reduced-motion answer is given", async () => {
    const loop = createManualFrameLoop();
    // No reducedMotion option: the scene reads the one runtime environment, which in jsdom
    // answers the media query like a browser with no preference set.
    const scene = createScene({
      frame: loop,
      policy: { type: "tween", durationMs: 100, ease: "linear" },
    });
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(200);
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
    expect(scene.projecting).toBe(false);
    scene.dispose();
  });

  it("dispose is idempotent and settled() answers after it", async () => {
    const { scene } = createRig();
    scene.dispose();
    expect(() => scene.dispose()).not.toThrow();
    await expect(scene.settled()).resolves.toBeUndefined();
  });
});

describe("a sized ancestor that disappears mid-flight", () => {
  it("lands the counter-scale at identity instead of freezing it", () => {
    const { loop, scene } = createRig();
    const panel = createElement();
    const icon = createElement(panel);
    place(panel, { x: 0, y: 0, width: 100, height: 100 });
    place(icon, { x: 10, y: 10, width: 20, height: 20 });
    scene.register("panel", panel, { mode: "size" });
    scene.register("icon", icon, { mode: "position" });

    scene.commit(() => {
      place(panel, { x: 0, y: 0, width: 200, height: 200 });
    });
    loop.advance(50);
    expect(scaleOf(icon).x).toBeCloseTo(1 / scaleOf(panel).x, 6);

    // The host removes the ancestor the icon was counter-scaling; the icon's own projection
    // has nothing left to invert, so it lands rather than staying at 1/0.75 for good.
    scene.unregister("panel");
    loop.advance(32);
    expect(scaleOf(icon).x).toBe(1);
    expect(scene.projecting).toBe(false);
  });
});

describe("the cache", () => {
  it("measures through the one the host already owns and does not dispose it", async () => {
    const cache = createRectCache();
    const { loop, scene } = createRig({ cache });
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });
    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });

    // Two invalidations and two measurements per commit: the scene never measures a rect the
    // cache already answered for this pass.
    expect(cache.version).toBeGreaterThan(0);
    loop.advance(200);
    await done;
    scene.dispose();
    // The cache outlives the scene because the scene did not create it.
    expect(() => cache.read(card)).not.toThrow();
    cache.dispose();
  });

  it("names the scene in its errors when it was given a name", () => {
    const named = createScene({
      frame: createManualFrameLoop(),
      reducedMotion: () => false,
      name: "cards",
    });
    named.register("one", createElement());
    expect(() => named.register("one", createElement())).toThrow(/scene:cards/);
    named.dispose();
  });
});

describe("cancel", () => {
  it("lands every element at its identity transform by default", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    const panel = createElement();
    place(card, CARD);
    place(panel, { x: 0, y: 0, width: 100, height: 100 });
    scene.register("card", card, { mode: "position" });
    scene.register("panel", panel, { mode: "size" });

    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
      place(panel, { x: 0, y: 0, width: 200, height: 200 });
    });
    loop.advance(50);
    expect(translateOf(card).y).toBeCloseTo(-50, 6);
    expect(scaleOf(panel).x).toBeCloseTo(0.75, 6);

    scene.cancel();

    // Written synchronously, and identity — not the value the cancel frame had reached.
    // The host's next statement already sees both elements on their layout boxes.
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
    expect(panel.style.transform).toBe("scale(1, 1)");
    expect(scene.projecting).toBe(false);
    await expect(done).resolves.toBeUndefined();
  });

  it("freezes the offset when land is false, and writes nothing afterwards", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    const offset = translateOf(card).y;
    expect(offset).toBeCloseTo(-50, 6);

    scene.cancel({ land: false });

    // The picture is held: the offset the last frame wrote is still there, no write came
    // from the cancel, and the scene is idle while the element is not on its layout box.
    const held = card.style.transform;
    expect(translateOf(card).y).toBe(offset);
    expect(scene.projecting).toBe(false);
    // The compositor hint is part of the picture too: a freeze does not retire it, because
    // the transform it describes is still being held. Rejected alternative: the quiet flush
    // a landing uses, which unpromotes the layer the host asked to keep.
    expect(card.style.willChange).toBe("transform");
    await expect(done).resolves.toBeUndefined();

    // Pay the frame the flight owed, then prove the loop is quiet and nothing is rewritten.
    loop.advance(16);
    const frames = loop.stats.frames;
    loop.advance(320);
    expect(loop.stats.frames).toBe(frames);
    expect(card.style.transform).toBe(held);

    // A second cancel has nothing projecting to stop, so it cannot undo the freeze: the
    // hold ends at the next commit, at unregister(), or at dispose().
    scene.cancel();
    expect(card.style.transform).toBe(held);
  });

  it("resolves a commit whose flight it stopped", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);

    scene.cancel();
    // No rejection and no further frame: an awaiting host is released by the cancel itself.
    await expect(done).resolves.toBeUndefined();
  });

  it("answers settled() when it cancels", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });
    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });

    const settled = scene.settled();
    let answered = false;
    void settled.then(() => {
      answered = true;
    });
    loop.advance(50);
    await Promise.resolve();
    expect(answered).toBe(false);

    scene.cancel();
    await expect(settled).resolves.toBeUndefined();
    await Promise.resolve();
    expect(answered).toBe(true);
  });

  it("does nothing when nothing is projecting, however often it is called", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card);

    // A scene that never moved: there is no projection to stop and no style to touch.
    scene.cancel();
    scene.cancel({ land: false });
    expect(card.getAttribute("style")).toBeNull();

    // A scene that has landed: the same no-op, on a scene that is already idle.
    const done = scene.commit(() => {
      place(card, { ...CARD, y: 60 });
    });
    loop.advance(200);
    await done;
    const landed = card.style.transform;
    expect(landed).toBe("translate3d(0px, 0px, 0px)");

    scene.cancel();
    scene.cancel();
    expect(card.style.transform).toBe(landed);
    expect(scene.projecting).toBe(false);
  });

  it("starts the next commit from the clean layout box after a landing cancel", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    expect(translateOf(card).y).toBeCloseTo(-50, 6);

    scene.cancel();
    const done = scene.commit(() => {
      place(card, { ...CARD, y: 200 });
    });

    // The offset is gone, so this pass measures the layout box: the row was laid out at
    // y=100 by the first commit, so the move to y=200 is -100. A flight left frozen would
    // start from the painted y=50 and write -150 instead.
    expect(translateOf(card).y).toBeCloseTo(-100, 6);
    expect(translateOf(card).y).not.toBeCloseTo(-150, 6);
    loop.advance(300);
    await done;
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
  });

  it("starts the next commit from the frozen offset after a freeze", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    scene.cancel({ land: false });

    // What a browser reports once the offset is held: laid out at y=100, painted at y=50,
    // and a computed transform of the frozen translate. The stub has to tell both stories,
    // or the measurement under test would be the one that cannot tell them apart.
    stubComputedStyle("matrix(1, 0, 0, 1, 0, -50)");
    place(card, { ...CARD, y: 50 });

    const done = scene.commit(() => {
      // The row is laid out at y=200, and the held offset still paints it at y=150.
      place(card, { x: 0, y: 150, width: 100, height: 50 });
    });

    // From the painted box to the real one: -150. Reading the layout box instead — what a
    // scene that had forgotten the freeze would do — gives -100, a 50px jump on frame one.
    expect(translateOf(card).y).toBeCloseTo(-150, 6);
    expect(translateOf(card).y).not.toBeCloseTo(-100, 6);
    loop.advance(300);
    await done;
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
  });

  it("stops both elements of a shared pair with nothing left at an offset", async () => {
    const { loop, scene } = createRig();
    const leaving = createElement();
    const arriving = createElement();
    place(leaving, { x: 0, y: 100, width: 100, height: 100 });
    place(arriving, { x: 300, y: 0, width: 200, height: 200 });
    scene.register("old", leaving, { mode: "shared", sharedId: "card" });
    scene.register("new", arriving, { mode: "shared", sharedId: "card" });

    const done = scene.commit(() => {
      leaving.remove();
    });
    loop.advance(50);
    expect(Number.parseFloat(arriving.style.opacity)).toBeGreaterThan(0);
    expect(arriving.style.transform).not.toBe("translate3d(0px, 0px, 0px) scale(1, 1)");

    scene.cancel();

    // The arrival is the half that travels; the departure was never written to. Both end at
    // identity, so neither is left carrying an offset for the next pass to inherit.
    expect(arriving.style.transform).toBe("translate3d(0px, 0px, 0px) scale(1, 1)");
    expect(arriving.style.opacity).toBe("1");
    expect(leaving.getAttribute("style")).toBeNull();
    expect(scene.projecting).toBe(false);
    await expect(done).resolves.toBeUndefined();
  });

  it("lands a counter-scaling child with its ancestor instead of orphaning it", () => {
    const { loop, scene } = createRig();
    const panel = createElement();
    const icon = createElement(panel);
    place(panel, { x: 0, y: 0, width: 100, height: 100 });
    place(icon, { x: 10, y: 10, width: 20, height: 20 });
    scene.register("panel", panel, { mode: "size" });
    scene.register("icon", icon, { mode: "position" });

    scene.commit(() => {
      place(panel, { x: 0, y: 0, width: 200, height: 200 });
      place(icon, { x: 20, y: 20, width: 20, height: 20 });
    });
    loop.advance(50);
    expect(scaleOf(icon).x).toBeCloseTo(1 / scaleOf(panel).x, 6);

    scene.cancel();

    // Both halves of the correction land at once: an ancestor at scale 1 with a child still
    // counter-scaling 1/0.75 would shrink the icon against a panel that is no longer scaled.
    expect(panel.style.transform).toBe("scale(1, 1)");
    expect(icon.style.transform).toBe("translate3d(0px, 0px, 0px) scale(1, 1)");
    expect(scene.projecting).toBe(false);
  });

  it("throws after dispose, the way commit does", () => {
    const { scene } = createRig();
    scene.dispose();
    // Inert would hide a use-after-free: the host believes it stopped a motion that had
    // already been torn down. dispose() is the method that leaves elements alone on purpose.
    expect(() => scene.cancel()).toThrow(/after dispose/);
    expect(() => scene.cancel({ land: false })).toThrow(/after dispose/);
  });
});

describe("frozen", () => {
  it("is false while a projection travels, and true after a freeze", () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });
    expect(scene.frozen).toBe(false);

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    expect(scene.projecting).toBe(true);
    expect(scene.frozen).toBe(false);

    scene.cancel({ land: false });
    // The state the review recorded: nothing is projecting, settled() has answered, and the
    // offset is still on the element. "At rest" is !projecting && !frozen; this is the flag
    // that makes the second half queryable instead of a rule every caller has to remember.
    expect(scene.projecting).toBe(false);
    expect(scene.frozen).toBe(true);
  });

  it("clears on the next commit, because the painted box is measured before the flag is dropped", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    scene.cancel({ land: false });
    expect(scene.frozen).toBe(true);

    // The commit reads the painted box (the scene's freeze measurement) and only then treats
    // the element as landable: the flag is cleared inside the pass, before the new offset is
    // written, so a caller that reads it after commit() sees an element with no held picture.
    const done = scene.commit(() => {
      place(card, { ...CARD, y: 200 });
    });
    expect(scene.frozen).toBe(false);
    loop.advance(300);
    await done;
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
    expect(scene.frozen).toBe(false);
  });

  it("clears when the frozen element is unregistered", () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    scene.cancel({ land: false });
    expect(scene.frozen).toBe(true);

    // unregister() lands the element on its layout box, so the picture is no longer held.
    scene.unregister("card");
    expect(scene.frozen).toBe(false);
    expect(card.style.transform).toBe("translate3d(0px, 0px, 0px)");
  });

  it("does not make settled() wait: a held picture is not a flight", async () => {
    const { loop, scene } = createRig();
    const card = createElement();
    place(card, CARD);
    scene.register("card", card, { mode: "position" });

    const done = scene.commit(() => {
      place(card, { ...CARD, y: 100 });
    });
    loop.advance(50);
    scene.cancel({ land: false });

    // Presence asks this question ("may I unmount yet?"), and a scene cancelled on purpose must
    // not leave it waiting forever for a motion that no longer exists — even though frozen is
    // true and the offset is still on screen.
    expect(scene.frozen).toBe(true);
    await expect(scene.settled()).resolves.toBeUndefined();
    await expect(done).resolves.toBeUndefined();
  });
});
