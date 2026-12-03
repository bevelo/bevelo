// usePresence and usePresenceGroup in a real React tree, with a runner the test settles by
// hand: an element stays mounted through its exit, a reopen mid-exit reverses into an
// enter and the aborted exit's settle is ignored, and a group keeps an exiting entry where
// it was among its siblings.

import { StrictMode, act } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { usePresence, usePresenceGroup } from "../src/presence";
import type { PresenceRunner } from "../src/presence";

interface Run {
  readonly el: Element;
  readonly phase: "entering" | "exiting";
  readonly signal: AbortSignal;
  readonly settle: () => void;
}

let runs: Run[] = [];
const runner: PresenceRunner = (el, phase, signal) =>
  new Promise<void>((resolve) => {
    runs.push({ el, phase, signal, settle: resolve });
  });

/** Settles the newest live run of `phase` and lets the settle reach React. */
async function settle(phase: "entering" | "exiting", el?: Element): Promise<void> {
  const run = [...runs].reverse().find((r) => r.phase === phase && !r.signal.aborted && (el === undefined || r.el === el));
  if (run === undefined) throw new Error("no live " + phase + " run");
  await act(async () => {
    run.settle();
    await Promise.resolve();
  });
}

let root: Root | null = null;
let container: HTMLElement;

function render(element: JSX.Element): void {
  if (root === null) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  act(() => root!.render(<StrictMode>{element}</StrictMode>));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  runs = [];
  document.body.replaceChildren();
});

function Sheet({ open }: { open: boolean }): JSX.Element | null {
  const presence = usePresence(open, { runner });
  return presence.mounted ? <div ref={presence.ref} data-sheet={presence.state} /> : null;
}

const sheet = (): HTMLElement | null => container.querySelector("[data-sheet]");

describe("usePresence", () => {
  it("enters, stays mounted through its exit, then unmounts", async () => {
    render(<Sheet open={false} />);
    expect(sheet()).toBeNull();
    render(<Sheet open />);
    expect(sheet()?.getAttribute("data-state")).toBe("entering");
    await settle("entering");
    expect(sheet()?.getAttribute("data-sheet")).toBe("open");
    render(<Sheet open={false} />);
    expect(sheet()?.getAttribute("data-sheet")).toBe("exiting");
    await settle("exiting");
    expect(sheet()).toBeNull();
  });

  it("reverses into an enter when reopened mid-exit, ignoring the aborted exit", async () => {
    render(<Sheet open />);
    await settle("entering");
    render(<Sheet open={false} />);
    const exit = runs.find((r) => r.phase === "exiting" && !r.signal.aborted)!;
    render(<Sheet open />);
    expect(exit.signal.aborted).toBe(true);
    expect(sheet()?.getAttribute("data-sheet")).toBe("entering");
    await act(async () => {
      exit.settle();
      await Promise.resolve();
    });
    expect(sheet()?.getAttribute("data-sheet")).toBe("entering");
    await settle("entering");
    expect(sheet()?.getAttribute("data-sheet")).toBe("open");
  });

  it("renders the open state on the server without a DOM write", () => {
    function Server(): JSX.Element | null {
      const presence = usePresence(true, { initial: false });
      return presence.mounted ? <div data-state={presence.state} /> : null;
    }
    expect(renderToString(<Server />)).toBe('<div data-state="open"></div>');
  });
});

interface Toast {
  readonly id: string;
  readonly text: string;
}

function Toasts({ list, mode }: { list: readonly Toast[]; mode?: "sync" | "wait" | "popLayout" }): JSX.Element {
  const entries = usePresenceGroup(list, (t) => t.id, { runner, initial: false, ...(mode === undefined ? {} : { mode }) });
  return (
    <ul>
      {entries.map((entry) => (
        <li key={entry.key} ref={entry.ref} data-toast={entry.key} data-entry={entry.state}>
          {entry.value.text}
        </li>
      ))}
    </ul>
  );
}

const toasts = (): string[] =>
  [...container.querySelectorAll("[data-toast]")].map((el) => el.getAttribute("data-toast") + ":" + el.getAttribute("data-entry"));
const t = (id: string, text = id): Toast => ({ id, text });

describe("usePresenceGroup", () => {
  it("keeps an exiting entry in place among its siblings, with its last value", async () => {
    render(<Toasts list={[t("a"), t("b", "bee"), t("c")]} />);
    expect(toasts()).toEqual(["a:open", "b:open", "c:open"]);
    render(<Toasts list={[t("a"), t("d"), t("c")]} />);
    expect(toasts()).toEqual(["a:open", "b:exiting", "d:entering", "c:open"]);
    expect(container.querySelector('[data-toast="b"]')!.textContent).toBe("bee");
    await settle("exiting", container.querySelector('[data-toast="b"]')!);
    expect(toasts()).toEqual(["a:open", "d:entering", "c:open"]);
    await settle("entering", container.querySelector('[data-toast="d"]')!);
    expect(toasts()).toEqual(["a:open", "d:open", "c:open"]);
  });

  it("holds a new entry back in wait mode until the exit settles", async () => {
    render(<Toasts list={[t("a")]} mode="wait" />);
    render(<Toasts list={[t("b")]} mode="wait" />);
    expect(toasts()).toEqual(["a:exiting"]);
    await settle("exiting", container.querySelector('[data-toast="a"]')!);
    expect(toasts()).toEqual(["b:entering"]);
  });

  it("gives each key the same ref across renders", () => {
    const seen: unknown[] = [];
    function Probe({ list }: { list: readonly Toast[] }): null {
      const entries = usePresenceGroup(list, (x) => x.id, { initial: false });
      seen.push(entries[0]?.ref);
      return null;
    }
    render(<Probe list={[t("a")]} />);
    render(<Probe list={[t("a", "again")]} />);
    expect(new Set(seen).size).toBe(1);
  });
});
