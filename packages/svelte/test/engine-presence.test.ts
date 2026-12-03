// usePresence and usePresenceGroup on Svelte, against a runner the test finishes by hand: an
// element stays mounted through its exit, a reopen mid-exit reverses it, and a group keeps an
// exiting entry where it was.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { PresenceMode, PresenceRunner } from "@bevelo/motion/presence";
import PresenceHarness from "./presence-harness.svelte";

let app: Record<string, unknown> | undefined;
afterEach(() => {
  if (app !== undefined) unmount(app);
  app = undefined;
  document.body.replaceChildren();
});

interface Run {
  readonly el: Element;
  readonly phase: "entering" | "exiting";
  readonly signal: AbortSignal;
  finish(): void;
}

/** A runner whose runs end only when the test calls `finish`. */
function manualRunner(): { runner: PresenceRunner; runs: Run[] } {
  const runs: Run[] = [];
  const runner: PresenceRunner = (el, phase, signal) =>
    new Promise<void>((resolve) => runs.push({ el, phase, signal, finish: resolve }));
  return { runner, runs };
}

const settle = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

function setup(props: { open?: boolean; values?: readonly string[]; mode?: PresenceMode }) {
  const { runner, runs } = manualRunner();
  let handle!: { setOpen(open: boolean): void; setValues(values: readonly string[]): void };
  const target = document.createElement("div");
  document.body.append(target);
  app = mount(PresenceHarness, { target, props: { ...props, runner, expose: (h: typeof handle) => (handle = h) } });
  flushSync();
  const sheet = (): HTMLElement | null => target.querySelector("[data-sheet]");
  const toasts = (): string[] =>
    [...target.querySelectorAll("[data-toast]")].map((el) => `${el.getAttribute("data-toast")}:${el.getAttribute("data-state")}`);
  const last = (key?: string): Run => runs.filter((run) => key === undefined || run.el.getAttribute("data-toast") === key).at(-1)!;
  return { ...handle, runs, sheet, toasts, last };
}

describe("usePresence on Svelte", () => {
  it("mounts on open, enters, and stays mounted until the exit settles", async () => {
    const { setOpen, sheet, last } = setup({});
    expect(sheet()).toBeNull();
    setOpen(true);
    flushSync();
    expect(sheet()?.getAttribute("data-state")).toBe("entering");
    expect(last().phase).toBe("entering");
    last().finish();
    await settle();
    expect(sheet()?.getAttribute("data-state")).toBe("open");
    setOpen(false);
    flushSync();
    expect(sheet()?.getAttribute("data-state")).toBe("exiting");
    last().finish();
    await settle();
    expect(sheet()).toBeNull();
  });

  it("reverses an exit when reopened, ignoring the aborted exit's late settle", async () => {
    const { setOpen, sheet, runs, last } = setup({ open: true });
    last().finish();
    await settle();
    setOpen(false);
    flushSync();
    const exit = last();
    expect(exit.phase).toBe("exiting");
    setOpen(true);
    flushSync();
    expect(exit.signal.aborted).toBe(true);
    expect(sheet()?.getAttribute("data-state")).toBe("entering");
    exit.finish();
    await settle();
    expect(sheet()?.getAttribute("data-state")).toBe("entering");
    expect(runs.at(-1)!.phase).toBe("entering");
    runs.at(-1)!.finish();
    await settle();
    expect(sheet()?.getAttribute("data-state")).toBe("open");
  });
});

describe("usePresenceGroup on Svelte", () => {
  it("keeps an exiting entry in its place and drops it once its exit settles", async () => {
    const { setValues, toasts, last } = setup({ values: ["a", "b", "c"] });
    expect(toasts()).toEqual(["a:entering", "b:entering", "c:entering"]);
    for (const key of ["a", "b", "c"]) last(key).finish();
    await settle();
    expect(toasts()).toEqual(["a:open", "b:open", "c:open"]);
    setValues(["a", "c", "d"]);
    flushSync();
    expect(toasts()).toEqual(["a:open", "b:exiting", "c:open", "d:entering"]);
    last("b").finish();
    await settle();
    expect(toasts()).toEqual(["a:open", "c:open", "d:entering"]);
  });

  it("holds a new entry back in wait mode until the exit settles", async () => {
    const { setValues, toasts, last } = setup({ values: ["a"], mode: "wait" });
    last("a").finish();
    await settle();
    setValues(["b"]);
    flushSync();
    expect(toasts()).toEqual(["a:exiting"]);
    last("a").finish();
    await settle();
    expect(toasts()).toEqual(["b:entering"]);
  });
});
