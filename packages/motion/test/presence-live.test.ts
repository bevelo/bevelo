/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createManualFrameLoop } from "@bevelo/runtime";
import { resetProcessFrameLoop } from "../src/live/frame";
import { createPresence, createPresenceGroup, cssRunner } from "../src/live/presence";
import type { PresenceRunner } from "../src/live/presence";
import { springRunner } from "../src/live/spring-value";

interface Call {
  readonly el: Element;
  readonly phase: "entering" | "exiting";
  readonly signal: AbortSignal;
  finish(): void;
}

/** A runner whose runs end only when the test says so. */
function manualRunner(): { readonly runner: PresenceRunner; readonly calls: Call[] } {
  const calls: Call[] = [];
  const runner: PresenceRunner = (el, phase, signal) =>
    new Promise<void>((resolve) => {
      calls.push({ el, phase, signal, finish: resolve });
    });
  return { runner, calls };
}

const flush = async (): Promise<void> => {
  for (let index = 0; index < 5; index += 1) await Promise.resolve();
};

function element(): HTMLElement {
  const el = document.createElement("div");
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  resetProcessFrameLoop();
});

describe("createPresence", () => {
  it("enters on attach, opens when the enter settles, and closes when the exit settles", async () => {
    const { runner, calls } = manualRunner();
    const entered = vi.fn();
    const exited = vi.fn();
    const presence = createPresence(false, { runner, onEnterComplete: entered, onExitComplete: exited });
    const el = element();
    presence.setOpen(true);
    expect(presence.get()).toEqual({ mounted: true, state: "entering" });
    expect(calls).toHaveLength(0);
    presence.attach(el);
    expect(el.getAttribute("data-state")).toBe("entering");
    expect(calls.map((call) => call.phase)).toEqual(["entering"]);
    calls[0]!.finish();
    await flush();
    expect(presence.get().state).toBe("open");
    expect(el.getAttribute("data-state")).toBe("open");
    expect(entered).toHaveBeenCalledTimes(1);

    presence.setOpen(false);
    expect(presence.get()).toEqual({ mounted: true, state: "exiting" });
    calls[1]!.finish();
    await flush();
    expect(presence.get()).toEqual({ mounted: false, state: "closed" });
    expect(exited).toHaveBeenCalledTimes(1);
  });

  it("reopening during an exit aborts the exit, and its late settle is a no-op", async () => {
    const { runner, calls } = manualRunner();
    const presence = createPresence(true, { runner, initial: false });
    presence.attach(element());
    expect(presence.get().state).toBe("open");
    presence.setOpen(false);
    const exit = calls[0]!;
    presence.setOpen(true);
    expect(exit.signal.aborted).toBe(true);
    expect(presence.get().state).toBe("entering");
    exit.finish();
    await flush();
    expect(presence.get().state).toBe("entering");
    calls[1]!.finish();
    await flush();
    expect(presence.get().state).toBe("open");
  });

  it("an aborted exit cannot close a later exit early", async () => {
    const { runner, calls } = manualRunner();
    const presence = createPresence(true, { runner, initial: false });
    presence.attach(element());
    presence.setOpen(false);
    presence.setOpen(true);
    presence.setOpen(false);
    calls[0]!.finish();
    await flush();
    expect(presence.get().state).toBe("exiting");
    calls[2]!.finish();
    await flush();
    expect(presence.get().state).toBe("closed");
  });

  it("is idempotent and notifies only on change", () => {
    const presence = createPresence(false, { runner: manualRunner().runner });
    const listener = vi.fn();
    presence.subscribe(listener);
    const before = presence.get();
    presence.setOpen(false);
    expect(presence.get()).toBe(before);
    presence.setOpen(true);
    presence.setOpen(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("closes at once when it exits with no element", () => {
    const presence = createPresence(true, { runner: manualRunner().runner, initial: false });
    presence.setOpen(false);
    expect(presence.get().state).toBe("closed");
  });

  it("restarts the phase on re-attach instead of settling on detach", async () => {
    const { runner, calls } = manualRunner();
    const presence = createPresence(true, { runner, initial: false });
    const el = element();
    const detach = presence.attach(el);
    presence.setOpen(false);
    detach();
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(presence.get().state).toBe("exiting");
    presence.attach(el);
    expect(calls.map((call) => call.phase)).toEqual(["exiting", "exiting"]);
    calls[1]!.finish();
    await flush();
    expect(presence.get().state).toBe("closed");
  });

  it("settles when a runner rejects", async () => {
    const presence = createPresence(true, { runner: () => Promise.reject(new Error("broken")) });
    presence.attach(element());
    await flush();
    expect(presence.get().state).toBe("open");
  });

  it("stops responding after dispose", () => {
    const { runner, calls } = manualRunner();
    const presence = createPresence(true, { runner });
    presence.attach(element());
    presence.dispose();
    expect(calls[0]!.signal.aborted).toBe(true);
    presence.setOpen(false);
    expect(presence.get().state).toBe("entering");
  });
});

describe("cssRunner", () => {
  it("writes data-state, waits a frame, then waits for every animation in the subtree", async () => {
    const el = element();
    let finish: () => void = () => {};
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const getAnimations = vi.fn(() => [{ finished }, { finished: Promise.reject(new Error("cancelled")) }]);
    (el as unknown as { getAnimations: unknown }).getAnimations = getAnimations;
    let done = false;
    void cssRunner(el, "exiting", new AbortController().signal).then(() => (done = true));
    expect(el.getAttribute("data-state")).toBe("exiting");
    expect(getAnimations).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(getAnimations).toHaveBeenCalledWith({ subtree: true }));
    await flush();
    expect(done).toBe(false);
    finish();
    await flush();
    expect(done).toBe(true);
  });

  it("reads the document's animations once for every element settling in a frame, each waiting on its own subtree", async () => {
    const els = [element(), element(), element()];
    const child = els[1]!.appendChild(document.createElement("span"));
    let finish: () => void = () => {};
    const pending = new Promise<void>((resolve) => (finish = resolve));
    const getAnimations = vi.fn(() => [{ effect: { target: child }, finished: pending }]);
    (document as unknown as { getAnimations: unknown }).getAnimations = getAnimations;
    try {
      const done = els.map(() => false);
      els.forEach((el, i) => void cssRunner(el, "exiting", new AbortController().signal).then(() => (done[i] = true)));
      await vi.waitFor(() => expect(done[0] && done[2]).toBe(true));
      expect(getAnimations).toHaveBeenCalledTimes(1);
      expect(done[1]).toBe(false);
      finish();
      await vi.waitFor(() => expect(done[1]).toBe(true));
    } finally {
      delete (document as unknown as { getAnimations?: unknown }).getAnimations;
    }
  });

  it("does not wait for a loop that never ends or an animation that is paused", async () => {
    const el = element();
    const finished = new Promise<void>(() => {});
    (el as unknown as { getAnimations: unknown }).getAnimations = () => [
      { playState: "running", effect: { getComputedTiming: () => ({ endTime: Infinity }) }, finished },
      { playState: "paused", effect: { getComputedTiming: () => ({ endTime: 200 }) }, finished },
    ];
    const presence = createPresence(true, { initial: false });
    presence.attach(el);
    presence.setOpen(false);
    await vi.waitFor(() => expect(presence.get().mounted).toBe(false));
  });

  it("resolves after the frame when the element has no animations", async () => {
    const el = element();
    (el as unknown as { getAnimations: unknown }).getAnimations = () => [];
    await expect(cssRunner(el, "entering", new AbortController().signal)).resolves.toBeUndefined();
  });

  it("aborts on reopen: the presence moves on without waiting for the animations", async () => {
    const el = element();
    const pending = new Promise<void>(() => {});
    (el as unknown as { getAnimations: unknown }).getAnimations = () => [{ finished: pending }];
    const presence = createPresence(true, { initial: false });
    presence.attach(el);
    presence.setOpen(false);
    await vi.waitFor(() => expect(el.getAttribute("data-state")).toBe("exiting"));
    presence.setOpen(true);
    expect(el.getAttribute("data-state")).toBe("entering");
    const controller = new AbortController();
    const run = cssRunner(el, "exiting", controller.signal);
    controller.abort();
    await expect(run).resolves.toBeUndefined();
  });
});

describe("createPresenceGroup", () => {
  const keyOf = (value: { readonly id: string }): string => value.id;

  it("lists mounted entries with their latest values and keeps an exiting entry's last value", async () => {
    const { runner, calls } = manualRunner();
    const group = createPresenceGroup<{ readonly id: string; readonly n: number }>({ runner });
    group.sync([{ id: "a", n: 1 }, { id: "b", n: 1 }], keyOf);
    expect(group.get().map((entry) => `${entry.key}:${entry.state}:${entry.value.n}`)).toEqual(["a:entering:1", "b:entering:1"]);
    group.attach("a", element());
    group.attach("b", element());
    for (const call of calls) call.finish();
    await flush();
    group.sync([{ id: "b", n: 2 }], keyOf);
    expect(group.get().map((entry) => `${entry.key}:${entry.state}:${entry.value.n}`)).toEqual(["a:exiting:1", "b:open:2"]);
    calls[2]!.finish();
    await flush();
    expect(group.get().map((entry) => entry.key)).toEqual(["b"]);
  });

  it("keeps the snapshot identity when a sync changes nothing", () => {
    const group = createPresenceGroup<string>({ runner: manualRunner().runner });
    group.sync(["a"], (value) => value);
    const before = group.get();
    group.sync(["a"], (value) => value);
    expect(group.get()).toBe(before);
  });

  it("wait mode mounts a new key only after the exit settles", async () => {
    const { runner, calls } = manualRunner();
    const group = createPresenceGroup<string>({ runner, mode: "wait", initial: false });
    group.sync(["a"], (value) => value);
    group.attach("a", element());
    group.sync(["b"], (value) => value);
    expect(group.get().map((entry) => `${entry.key}:${entry.state}`)).toEqual(["a:exiting"]);
    calls[0]!.finish();
    await flush();
    expect(group.get().map((entry) => `${entry.key}:${entry.state}`)).toEqual(["b:entering"]);
  });

  it("initial false opens the first keys and enters later ones", () => {
    const group = createPresenceGroup<string>({ runner: manualRunner().runner, initial: false });
    group.sync(["a"], (value) => value);
    group.sync(["a", "b"], (value) => value);
    expect(group.get().map((entry) => `${entry.key}:${entry.state}`)).toEqual(["a:open", "b:entering"]);
  });

  it("popLayout takes an exiting element out of flow at its offset box and restores it on reopen", () => {
    const group = createPresenceGroup<string>({ runner: manualRunner().runner, mode: "popLayout", initial: false });
    group.sync(["a", "b"], (value) => value);
    const el = element();
    el.style.marginTop = "4px";
    Object.defineProperties(el, {
      offsetTop: { value: 40 },
      offsetLeft: { value: 10 },
      offsetWidth: { value: 120 },
      offsetHeight: { value: 30 },
    });
    group.attach("a", el);
    group.sync(["b"], (value) => value);
    expect(el.style.position).toBe("absolute");
    expect([el.style.top, el.style.left, el.style.width, el.style.height]).toEqual(["36px", "10px", "120px", "30px"]);
    group.sync(["a", "b"], (value) => value);
    expect(el.style.position).toBe("");
    expect(el.style.top).toBe("");
  });

  it("measures all simultaneously exiting popLayout members before writing position absolute", () => {
    const group = createPresenceGroup<string>({ runner: manualRunner().runner, initial: false, mode: "popLayout" });
    group.sync(["a", "b"], (value) => value);
    const elA = element();
    const elB = element();
    const events: string[] = [];
    Object.defineProperties(elA, {
      offsetTop: {
        get() {
          events.push(`read:a:bPos=${elB.style.position}`);
          return 10;
        },
      },
      offsetLeft: { value: 0 },
      offsetWidth: { value: 100 },
      offsetHeight: { value: 20 },
    });
    Object.defineProperties(elB, {
      offsetTop: {
        get() {
          events.push(`read:b:aPos=${elA.style.position}`);
          return 30;
        },
      },
      offsetLeft: { value: 0 },
      offsetWidth: { value: 100 },
      offsetHeight: { value: 20 },
    });
    group.attach("a", elA);
    group.attach("b", elB);
    group.sync([], (value) => value);
    expect(events).toEqual(["read:a:bPos=", "read:b:aPos="]);
    expect(elA.style.top).toBe("10px");
    expect(elB.style.top).toBe("30px");
  });

  it("sync mode leaves an exiting element in flow", () => {
    const group = createPresenceGroup<string>({ runner: manualRunner().runner, initial: false });
    group.sync(["a"], (value) => value);
    const el = element();
    group.attach("a", el);
    group.sync([], (value) => value);
    expect(el.style.position).toBe("");
  });

  it("drops an exiting key with no element at once", () => {
    const exited = vi.fn();
    const group = createPresenceGroup<string>({ runner: manualRunner().runner, initial: false, onExitComplete: exited });
    group.sync(["a"], (value) => value);
    group.sync([], (value) => value);
    expect(group.get()).toEqual([]);
    expect(exited).toHaveBeenCalledTimes(1);
  });
});

describe("springRunner", () => {
  it("drives progress 0 -> 1 on enter and 1 -> 0 on exit in write passes", async () => {
    const frame = createManualFrameLoop();
    const writes: number[] = [];
    const runner = springRunner({ frame, write: (_el, progress) => writes.push(progress) });
    const el = element();
    let entered = false;
    void runner(el, "entering", new AbortController().signal).then(() => (entered = true));
    frame.advance(16);
    expect(writes[0]).toBe(0);
    frame.advance(3000);
    await flush();
    expect(entered).toBe(true);
    expect(writes.at(-1)).toBe(1);
    void runner(el, "exiting", new AbortController().signal);
    frame.advance(3000);
    expect(writes.at(-1)).toBe(0);
  });

  it("reduced motion jumps to the end of the phase", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    resetProcessFrameLoop();
    const frame = createManualFrameLoop();
    const writes: number[] = [];
    const runner = springRunner({ frame, write: (_el, progress) => writes.push(progress) });
    await expect(runner(element(), "entering", new AbortController().signal)).resolves.toBeUndefined();
    frame.advance(16);
    expect(writes).toEqual([1]);
  });

  it("a reopen mid-exit reverses the same spring without a jump", () => {
    const frame = createManualFrameLoop();
    const writes: number[] = [];
    const runner = springRunner({ frame, write: (_el, progress) => writes.push(progress) });
    const el = element();
    void runner(el, "entering", new AbortController().signal);
    frame.advance(3000);
    const exit = new AbortController();
    void runner(el, "exiting", exit.signal);
    frame.advance(80);
    const mid = writes.at(-1)!;
    exit.abort();
    void runner(el, "entering", new AbortController().signal);
    frame.advance(16);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    // Still moving down on the next frame: the exit's velocity carried into the reversed run.
    expect(writes.at(-1)!).toBeLessThan(mid);
    expect(mid - writes.at(-1)!).toBeLessThan(0.1);
    frame.advance(3000);
    expect(writes.at(-1)).toBe(1);
  });
});
