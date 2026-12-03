// The ./presence primitives in a real Solid tree. A hand-driven runner stands in for CSS
// transitions: each phase waits until the test finishes it, so the assertions read the DOM
// between "entering" and "open", and between "exiting" and unmounted.

import { For, Show, createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createPresenceGroupSignal, createPresenceSignal } from "../src/presence";
import type { PresenceRunner } from "../src/presence";

interface Phase {
  readonly el: Element;
  readonly phase: "entering" | "exiting";
  finish(): void;
}

/** A runner that resolves each phase only when the test calls `finish`. */
function manualRunner(): { runner: PresenceRunner; running: Phase[] } {
  const running: Phase[] = [];
  const runner: PresenceRunner = (el, phase, signal) =>
    new Promise<void>((resolve) => {
      const entry = { el, phase, finish: resolve };
      running.push(entry);
      signal.addEventListener("abort", () => running.splice(running.indexOf(entry), 1), { once: true });
    });
  return { runner, running };
}

/** Finishes every running phase and lets the settles land. */
async function finishAll(running: Phase[]): Promise<void> {
  for (const phase of running.splice(0)) phase.finish();
  await new Promise((done) => setTimeout(done, 0));
}

let dispose: (() => void) | undefined;
const host = (): HTMLDivElement => document.body.appendChild(document.createElement("div"));

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

describe("Solid createPresenceSignal", () => {
  it("enters, exits after its phase finishes, and reopens mid-exit on the same element", async () => {
    const { runner, running } = manualRunner();
    const [open, setOpen] = createSignal(false);
    const root = host();
    dispose = render(() => {
      const presence = createPresenceSignal(open, () => ({ runner }));
      return (
        <Show when={presence.mounted()}>
          <div ref={presence.ref} id="panel" />
        </Show>
      );
    }, root);
    const panel = (): HTMLElement | null => root.querySelector("#panel");
    expect(panel()).toBeNull();

    setOpen(true);
    expect(panel()?.dataset.state).toBe("entering");
    expect(running.map((r) => r.phase)).toEqual(["entering"]);
    await finishAll(running);
    expect(panel()?.dataset.state).toBe("open");

    setOpen(false);
    const exiting = panel();
    expect(exiting?.dataset.state).toBe("exiting");
    setOpen(true);
    expect(panel()).toBe(exiting);
    expect(panel()?.dataset.state).toBe("entering");
    await finishAll(running);
    expect(panel()?.dataset.state).toBe("open");

    setOpen(false);
    await finishAll(running);
    expect(panel()).toBeNull();
  });
});

describe("Solid createPresenceGroupSignal", () => {
  it("keeps an exiting member in its place, then drops it; rows keep their nodes", async () => {
    const { runner, running } = manualRunner();
    const [values, setValues] = createSignal(["a", "b", "c"]);
    const root = host();
    dispose = render(() => {
      const items = createPresenceGroupSignal(values, (v) => v, () => ({ runner, initial: false }));
      return (
        <ul>
          <For each={items()}>{(item) => <li ref={item.ref} data-key={item.key} />}</For>
        </ul>
      );
    }, root);
    const rows = (): string[] => [...root.querySelectorAll("li")].map((li) => `${(li as HTMLElement).dataset.key}:${(li as HTMLElement).dataset.state}`);
    expect(rows()).toEqual(["a:open", "b:open", "c:open"]);
    const c = root.querySelector('[data-key="c"]');

    setValues(["d", "a", "c"]);
    expect(rows()).toEqual(["d:entering", "a:open", "b:exiting", "c:open"]);
    expect(root.querySelector('[data-key="c"]')).toBe(c);

    await finishAll(running);
    expect(rows()).toEqual(["d:open", "a:open", "c:open"]);
  });
});
