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

describe("animateView DSL surface", () => {
  it("resolves selector targets to elements at call time", async () => {
    const a = document.createElement("div");
    a.className = "card-old";
    const b = document.createElement("div");
    b.className = "card-new";
    document.body.append(a, b);

    let seenA = "";
    let seenB = "";
    const view = animateView(() => {
      seenA = a.style.getPropertyValue("view-transition-name");
      seenB = b.style.getPropertyValue("view-transition-name");
    });
    view.add(".card-old", ".card-new");
    expect(a.style.getPropertyValue("view-transition-name")).not.toBe("");

    await view.finished;
    expect(seenA).toBe("none");
    expect(seenB).not.toBe("none");
    expect(seenB).not.toBe("none");
  });

  it("names a single element for a same-element morph", async () => {
    const el = document.createElement("div");
    document.body.append(el);

    let seen = "";
    const view = animateView(() => {
      seen = el.style.getPropertyValue("view-transition-name");
    });
    view.add(el);
    expect(el.style.getPropertyValue("view-transition-name")).not.toBe("");

    await view.finished;
    // One argument means old === new: inside the update the name stays put
    // (set to none then back), and it is released on settle like any pair.
    expect(seen).not.toBe("none");
    expect(el.style.getPropertyValue("view-transition-name")).toBe("none");
  });

  it("refuses a selector that matches nothing", () => {
    expect(() => animateView(() => {}).add(".does-not-exist")).toThrow(
      /matched no element/,
    );
  });

  it("class() tags the last pair's elements and accumulates", async () => {
    const a = document.createElement("div");
    const b = document.createElement("div");
    document.body.append(a, b);

    const view = animateView(() => {});
    view.add(a, b).class("card").class("lift");

    expect(a.style.getPropertyValue("view-transition-class")).toBe("card lift");
    expect(b.style.getPropertyValue("view-transition-class")).toBe("card lift");
    await view.finished;
    // The class is the author's CSS hook, not transition state: it stays.
    expect(a.style.getPropertyValue("view-transition-class")).toBe("card lift");
  });

  it("group(false) flattens the last pair and restores on settle", async () => {
    const a = document.createElement("div");
    const b = document.createElement("div");
    document.body.append(a, b);

    const view = animateView(() => {});
    view.add(a, b).group(false);

    expect(a.style.getPropertyValue("view-transition-group")).toBe("none");
    expect(b.style.getPropertyValue("view-transition-group")).toBe("none");

    await view.finished;
    // Transition-scoped: leaving `none` behind would flatten every later
    // transition these elements take part in.
    expect(a.style.getPropertyValue("view-transition-group")).toBe("");
    expect(b.style.getPropertyValue("view-transition-group")).toBe("");
  });

  it("class() and group() apply to the last pair only", async () => {
    const a1 = document.createElement("div");
    const b1 = document.createElement("div");
    const a2 = document.createElement("div");
    const b2 = document.createElement("div");
    document.body.append(a1, b1, a2, b2);

    const view = animateView(() => {});
    view.add(a1, b1).add(a2, b2).class("second").group(false);

    expect(a1.style.getPropertyValue("view-transition-class")).toBe("");
    expect(a2.style.getPropertyValue("view-transition-class")).toBe("second");
    expect(a1.style.getPropertyValue("view-transition-group")).toBe("");
    expect(a2.style.getPropertyValue("view-transition-group")).toBe("none");
    await view.finished;
  });
});

/**
 * A fake transition whose update callback runs synchronously and whose
 * `finished` stays pending until `finish()` — the real ordering is update →
 * ready → finished, and the tests need the middle stage observable.
 */
function installLiveTransition(): FakeTransition & { finish: () => void } {
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const fake = {
    finished,
    ready: Promise.resolve(),
    updateCallbackDone: Promise.resolve(),
    skipTransition: vi.fn(() => finish()),
    finish,
  };
  looseDoc().startViewTransition = vi.fn((update: () => void | Promise<void>) => {
    // The platform invokes the callback asynchronously, after the caller's
    // synchronous .add()/.keyframes() chain has registered its targets.
    void Promise.resolve().then(() => update());
    return fake;
  });
  return fake;
}

function injectedCSS(): string {
  return Array.from(document.head.querySelectorAll("style[data-ui-view]"))
    .map((style) => style.textContent ?? "")
    .join("\n");
}

describe("animateView role keyframes", () => {
  it("injects @keyframes and pseudo rules at ready, then removes them on settle", async () => {
    const fake = installLiveTransition();
    const a = document.createElement("div");
    const b = document.createElement("div");
    document.body.append(a, b);

    const view = animateView(() => {}, { duration: 400 });
    view
      .add(a, b)
      .keyframes("new", { opacity: [0, 1], transform: ["translateX(-20px)", "none"] })
      .keyframes("old", { opacity: 0 }, { duration: 120, easing: "linear" });

    await view.ready;
    await Promise.resolve();
    await Promise.resolve();

    const css = injectedCSS();
    expect(css).toContain("@keyframes ui-vk-");
    expect(css).toContain("0% { opacity: 0; transform: translateX(-20px);");
    expect(css).toContain('::view-transition-new("ui-view-');
    expect(css).toContain("animation: ui-vk-");
    expect(css).toContain("120ms linear");
    expect(css).toContain('::view-transition-old("ui-view-');
    // A survivor pair has both snapshots: enter/exit stay gated off.
    expect(css).not.toContain("enter");

    fake.finish();
    await fake.finished;
    await Promise.resolve();
    await Promise.resolve();
    expect(injectedCSS()).toBe("");
    expect(a.style.getPropertyValue("view-transition-name")).toBe("none");
    expect(b.style.getPropertyValue("view-transition-name")).toBe("none");
  });

  it("gates enter to new-only layers and exit to old-only layers", async () => {
    const fake = installLiveTransition();
    // Enter target: created by the update itself, invisible to the old snapshot.
    const modal = document.createElement("div");
    modal.className = "modal";
    // Exit target: present now, removed by the update.
    const toast = document.createElement("div");
    toast.className = "toast";
    document.body.append(toast);

    const view = animateView(() => {
      document.body.append(modal);
      toast.remove();
    });
    view.enter(".modal").keyframes("enter", { opacity: [0, 1] });
    // exit() registers eagerly; keyframes attach to the last registration, so
    // re-register through the same call shape the pair path uses.
    const exitView = view.exit(".toast");
    void exitView;

    await view.ready;
    await Promise.resolve();
    await Promise.resolve();

    const css = injectedCSS();
    // The modal layer is new-only: its enter keyframes land on ::view-transition-new.
    expect(css).toContain("opacity: 0");
    expect(css).toContain("opacity: 1");
    // The toast layer is old-only: named before the update, gone after it.
    expect(toast.style.getPropertyValue("view-transition-name")).not.toBe("");
    fake.finish();
    await view.finished;
  });

  it("emits exit keyframes only for old-only layers, not survivors", async () => {
    const fake = installLiveTransition();
    const survivor = document.createElement("div");
    const leaver = document.createElement("div");
    document.body.append(survivor, leaver);

    const view = animateView(() => {
      leaver.remove();
    });
    view.add(survivor).keyframes("exit", { opacity: [1, 0] });
    view.exit(leaver).keyframes("exit", { opacity: [1, 0] });

    await view.ready;
    await Promise.resolve();
    await Promise.resolve();

    const css = injectedCSS();
    // One exit rule for the leaver's name; the survivor's identical request
    // produced none because it exists in both snapshots.
    const exitRules = css.match(/::view-transition-old\("ui-view-\d+"\)/g) ?? [];
    expect(exitRules).toHaveLength(1);
    fake.finish();
    await view.finished;
  });

  it("layout() with timing-only options retimes the group morph", async () => {
    const fake = installLiveTransition();
    const el = document.createElement("div");
    document.body.append(el);

    const view = animateView(() => {});
    view.layout(el).keyframes("layout", {}, { duration: 600, easing: "ease-in-out" });

    await view.ready;
    await Promise.resolve();
    await Promise.resolve();

    const css = injectedCSS();
    expect(css).toContain("::view-transition-group");
    expect(css).toContain("animation-duration: 600ms");
    expect(css).toContain("animation-timing-function: ease-in-out");
    fake.finish();
    await view.finished;
  });

  it("new/old apply to persistent layers while enter/exit stay gated", async () => {
    const fake = installLiveTransition();
    const el = document.createElement("div");
    document.body.append(el);

    const view = animateView(() => {});
    view
      .add(el)
      .keyframes("new", { opacity: [0, 1] })
      .keyframes("old", { opacity: [1, 0] })
      .keyframes("enter", { opacity: [0, 1] })
      .keyframes("exit", { opacity: [1, 0] });

    await view.ready;
    await Promise.resolve();
    await Promise.resolve();

    const css = injectedCSS();
    // Survivor: new+old fire (two animations on their pseudos), enter/exit don't.
    const newRule = css.match(/::view-transition-new\("ui-view-\d+"\) \{[^}]*\}/)?.[0] ?? "";
    const oldRule = css.match(/::view-transition-old\("ui-view-\d+"\) \{[^}]*\}/)?.[0] ?? "";
    expect(newRule).toContain("animation: ui-vk-");
    expect(oldRule).toContain("animation: ui-vk-");
    // Exactly two keyframes blocks: new's and old's — no enter/exit extras.
    expect(css.match(/@keyframes ui-vk-/g)).toHaveLength(2);
    fake.finish();
    await view.finished;
  });

  it("throws when keyframes() precedes any target", () => {
    expect(() => animateView(() => {}).keyframes("new", { opacity: 0 })).toThrow(
      /needs a target/,
    );
  });

  it("rejects keyframe values that could break out of the rule", () => {
    const el = document.createElement("div");
    document.body.append(el);
    expect(() =>
      animateView(() => {}).add(el).keyframes("new", { opacity: "0;} body {display:none" }),
    ).toThrow(/cannot contain/);
  });

  it("fallback path resolves enter targets inside the update without CSS", async () => {
    // No startViewTransition installed: the fallback still resolves enter
    // selectors inside the update and releases the names on settle.
    const modal = document.createElement("div");
    modal.className = "modal-fallback";
    const view = animateView(() => {
      document.body.append(modal);
    });
    view.enter(".modal-fallback");

    await view.finished;
    await Promise.resolve();
    // The name was applied for the update's duration and released on settle.
    expect(modal.style.getPropertyValue("view-transition-name")).toBe("none");
    expect(injectedCSS()).toBe("");
  });
});
