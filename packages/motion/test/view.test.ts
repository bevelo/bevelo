/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { animateView } from "../src/live/view";

// jsdom has no startViewTransition, so the fallback path is the default here;
// the native path is exercised by installing a stub on document, the same way
// gesture.test.ts shims PointerEvent fields jsdom lacks. The document casts go
// through a loose shape because the platform types describe the real API, not
// the fakes.

type FakeTransition = {
  finished: Promise<void>;
  ready: Promise<void>;
  updateCallbackDone: Promise<void>;
  skipTransition: ReturnType<typeof vi.fn>;
};

type LooseDoc = {
  startViewTransition?: (update: () => void | Promise<void>) => FakeTransition;
  getAnimations?: () => unknown[];
};

function looseDoc(): LooseDoc {
  return document as unknown as LooseDoc;
}

function installTransition(overrides: Partial<FakeTransition> = {}): FakeTransition {
  const fake: FakeTransition = {
    finished: Promise.resolve(),
    ready: Promise.resolve(),
    updateCallbackDone: Promise.resolve(),
    skipTransition: vi.fn(),
    ...overrides,
  };
  looseDoc().startViewTransition = vi.fn((_update: () => void | Promise<void>) => fake);
  return fake;
}

afterEach(() => {
  document.body.replaceChildren();
  const doc = looseDoc();
  delete doc.startViewTransition;
  delete doc.getAnimations;
});

describe("animateView fallback (no platform support)", () => {
  it("still runs the update and resolves every stage", async () => {
    const ran = vi.fn();
    const view = animateView(ran);

    await view.finished;
    await view.ready;
    await view.updateCallbackDone;
    expect(ran).toHaveBeenCalledTimes(1);
  });

  it("moves the pair's name old -> new inside the update, then releases it", async () => {
    const a = document.createElement("div");
    const b = document.createElement("div");
    document.body.append(a, b);

    // The update callback runs after the name has moved but before cleanup, so
    // it is the one place both halves of the contract are observable.
    let seenA = "";
    let seenB = "";
    const view = animateView(() => {
      seenA = a.style.getPropertyValue("view-transition-name");
      seenB = b.style.getPropertyValue("view-transition-name");
    });
    // The old element carries the name into its snapshot immediately…
    view.add(a, b);
    expect(a.style.getPropertyValue("view-transition-name")).not.toBe("");

    await view.finished;
    // …the update moved it, so the two never collide in one snapshot…
    expect(seenA).toBe("none");
    expect(seenB).not.toBe("");
    expect(seenB).not.toBe("none");
    // …and once the transition settles both are released back to none.
    expect(a.style.getPropertyValue("view-transition-name")).toBe("none");
    expect(b.style.getPropertyValue("view-transition-name")).toBe("none");
  });
});

describe("animateView native path", () => {
  it("hands a wrapped update to startViewTransition and exposes its promises", () => {
    const fake = installTransition();
    const update = vi.fn();
    const view = animateView(update, { duration: 500 });

    const start = looseDoc().startViewTransition as ReturnType<typeof vi.fn>;
    expect(start).toHaveBeenCalledTimes(1);
    // The platform gets a wrapper: invoking it must run the caller's update.
    const wrapped = start.mock.calls[0]?.[0] as () => void;
    wrapped();
    expect(update).toHaveBeenCalledTimes(1);
    expect(view.finished).toBe(fake.finished);
    expect(view.ready).toBe(fake.ready);
    expect(view.updateCallbackDone).toBe(fake.updateCallbackDone);
  });

  it("skipAnimation delegates to the platform's skipTransition", () => {
    const fake = installTransition();
    animateView(() => {}).skipAnimation();
    expect(fake.skipTransition).toHaveBeenCalledTimes(1);
  });

  it("retimes only the pseudo-element animations once ready", async () => {
    installTransition();
    const pseudo = { effect: { pseudoElement: "::view-transition-old(root)", updateTiming: vi.fn() } };
    const group = { effect: { pseudoElement: null, updateTiming: vi.fn() } };
    looseDoc().getAnimations = () => [pseudo, group];

    animateView(() => {}, { duration: 900, easing: "linear" });
    // ready is already resolved; the retime runs on a microtask.
    await Promise.resolve();
    await Promise.resolve();

    expect(pseudo.effect.updateTiming).toHaveBeenCalledWith({ duration: 900, easing: "linear" });
    expect(group.effect.updateTiming).not.toHaveBeenCalled();
  });

  it("leaves platform timing alone when no options are given", async () => {
    installTransition();
    const pseudo = { effect: { pseudoElement: "::view-transition-new(root)", updateTiming: vi.fn() } };
    looseDoc().getAnimations = () => [pseudo];

    animateView(() => {});
    await Promise.resolve();
    await Promise.resolve();
    expect(pseudo.effect.updateTiming).not.toHaveBeenCalled();
  });
});
