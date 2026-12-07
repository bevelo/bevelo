// The host-facing helper modules: useAsyncOptions loads options as a query
// changes and keeps only the latest answer; createHistory journals what the
// agent changes on the page; useShortcut and registerShortcut bind keys while
// mounted; elementOf resolves an observed ref back to its element.

import { act, useEffect } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act as agentAct } from "../src/agent";
import { useAsyncOptions } from "../src/async-options";
import { createHistory, describeEntry, stageChanges, type HistoryEntry } from "../src/history";
import { elementOf } from "../src/observe";
import { registerShortcut, useShortcut, useShortcutHint } from "../src/shortcuts";

let unmount: (() => void) | undefined;

function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  unmount = () => act(() => root.unmount());
  return { container, rerender: (next: ReactNode) => act(() => root.render(next)) };
}

afterEach(() => {
  unmount?.();
  unmount = undefined;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

type Loaded = ReturnType<typeof useAsyncOptions<string>>;

function Probe(props: { readonly load: Parameters<typeof useAsyncOptions<string>>[0]; readonly options?: Parameters<typeof useAsyncOptions<string>>[1]; readonly out: { current?: Loaded } }) {
  const result = useAsyncOptions(props.load, props.options);
  useEffect(() => {
    props.out.current = result;
  });
  props.out.current = result;
  return <p data-status={result.status}>{result.items.join(",")}</p>;
}

const flush = () => act(async () => {});

describe("useAsyncOptions", () => {
  it("loads immediately and reports ready items", async () => {
    const out: { current?: Loaded } = {};
    const load = vi.fn(async (query: string) => [`${query}a`, `${query}b`]);
    const view = render(<Probe load={load} options={{ immediate: true }} out={out} />);
    expect(out.current?.status).toBe("loading");
    await flush();
    expect(load).toHaveBeenCalledWith("", expect.objectContaining({ page: 0 }));
    expect(view.container.textContent).toBe("a,b");
    expect(out.current?.status).toBe("ready");
    expect(out.current?.hasMore).toBe(false);
  });

  it("debounces queries and keeps only the latest response", async () => {
    vi.useFakeTimers();
    const out: { current?: Loaded } = {};
    const load = vi.fn(async (query: string) => ({ items: [query], hasMore: true }));
    render(<Probe load={load} options={{ debounceMs: 100 }} out={out} />);
    expect(out.current?.status).toBe("idle");
    act(() => out.current?.setQuery("r"));
    act(() => out.current?.setQuery("re"));
    expect(out.current?.query).toBe("");
    expect(load).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith("re", expect.anything());
    expect(out.current?.items).toEqual(["re"]);
    expect(out.current?.hasMore).toBe(true);
    expect(out.current?.query).toBe("re");
  });

  it("appends each next page and restarts paging on reload", async () => {
    const out: { current?: Loaded } = {};
    const load = vi.fn(async (query: string, context: { page: number }) => ({ items: [`${query}${context.page}`] }));
    render(<Probe load={load} options={{ debounce: 0, query: "x" }} out={out} />);
    act(() => out.current?.setQuery("q"));
    await flush();
    expect(out.current?.items).toEqual(["q0"]);
    act(() => {
      out.current?.loadMore();
    });
    await flush();
    expect(out.current?.items).toEqual(["q0", "q1"]);
    act(() => {
      out.current?.loadMore();
    });
    await flush();
    expect(out.current?.items).toEqual(["q0", "q1", "q2"]);
    act(() => out.current?.reload());
    await flush();
    expect(out.current?.items).toEqual(["q0"]);
    act(() => {
      out.current?.loadMore();
    });
    await flush();
    expect(out.current?.items).toEqual(["q0", "q1"]);
  });

  it("reports an error and drops a stale answer", async () => {
    const out: { current?: Loaded } = {};
    const pending: Array<{ resolve: (items: string[]) => void; reject: (error: unknown) => void }> = [];
    const load = vi.fn(
      () =>
        new Promise<string[]>((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    );
    render(<Probe load={load} options={{ debounceMs: 0 }} out={out} />);
    act(() => out.current?.setQuery("a"));
    act(() => out.current?.setQuery("ab"));
    await act(async () => {
      pending[0]?.resolve(["stale"]);
    });
    expect(out.current?.items).toEqual([]);
    const failure = new Error("offline");
    await act(async () => {
      pending[1]?.reject(failure);
    });
    expect(out.current?.status).toBe("error");
    expect(out.current?.error).toBe(failure);
  });

  it("aborts the request in flight on unmount", async () => {
    let signal: AbortSignal | undefined;
    const load = vi.fn((_query: string, context: { signal: AbortSignal }) => {
      signal = context.signal;
      return new Promise<string[]>(() => {});
    });
    render(<Probe load={load} options={{ immediate: true }} out={{}} />);
    await flush();
    expect(signal?.aborted).toBe(false);
    unmount?.();
    unmount = undefined;
    // The abort waits a microtask, so a StrictMode remount keeps the load.
    await flush();
    expect(signal?.aborted).toBe(true);
  });
});

describe("createHistory", () => {
  it("journals an agent change, describes it, undoes it and clears", async () => {
    document.body.innerHTML = '<input aria-label="Title" value="before">';
    const history = createHistory({ within: () => document.body });
    const listener = vi.fn();
    const stop = history.subscribe(listener);
    await agentAct({ kind: "type", target: "Title", text: "after" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(history.entries).toHaveLength(1);
    const entry = history.entries[0] as HistoryEntry;
    expect(entry.source).toBe("programmatic");
    expect(entry.value).toBe("after");
    expect(entry.previous).toBe("before");
    expect(describeEntry(entry)).toBe(`You set ${entry.label} to after`);
    expect((await history.undo()).ok).toBe(true);
    expect((document.querySelector("input") as HTMLInputElement).value).toBe("before");
    history.clear();
    expect(history.entries).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    history.dispose();
  });

  it("describes user, list and redacted entries", () => {
    const base = { id: "1", ref: "r", label: "Tags", key: "value", previous: undefined, reason: "type" };
    expect(describeEntry({ ...base, value: ["a", "b"], source: "user" })).toBe("You set Tags to a, b");
    expect(describeEntry({ ...base, value: [], source: "user" })).toBe("You set Tags to none");
    expect(describeEntry({ ...base, value: "secret", source: "agent", redacted: true })).toBe("Agent set Tags to [redacted]");
    expect(describeEntry({ ...base, value: undefined, source: "user" })).toBe("You set Tags to ");
  });

  it("stages the net change per field, skipping reverted entries", () => {
    const entry = (id: string, ref: string, value: unknown, previous: unknown, reverted = false): HistoryEntry => ({
      id,
      ref,
      label: ref,
      key: "value",
      value,
      previous,
      source: "user",
      reason: "type",
      reverted,
    });
    expect(
      stageChanges([entry("1", "a", 1, 0), entry("2", "a", 2, 1), entry("3", "b", "x", ""), entry("4", "b", "y", "x", true)]),
    ).toEqual([
      { ref: "a", label: "a", key: "value", value: 2, previous: 0 },
      { ref: "b", label: "b", key: "value", value: "x", previous: "" },
    ]);
  });
});

describe("shortcuts", () => {
  function Bound(props: { readonly keys: string | null; readonly onFire: () => void; readonly when?: () => boolean; readonly layer?: Element | null }) {
    useShortcut(props.keys, props.onFire, {
      ...(props.when === undefined ? {} : { when: props.when }),
      ...(props.layer === undefined ? {} : { layer: props.layer }),
    });
    const hint = useShortcutHint("mod+shift+s");
    return <span data-keys={hint.ariaKeyshortcuts}>{hint.text}</span>;
  }

  const fire = (key: string, init: KeyboardEventInit = {}) =>
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
    });

  it("runs the handler while mounted and stops after unmount", () => {
    const onFire = vi.fn();
    const view = render(<Bound keys="ctrl+k" onFire={onFire} />);
    fire("k", { ctrlKey: true });
    expect(onFire).toHaveBeenCalledTimes(1);
    expect(view.container.querySelector("span")?.getAttribute("data-keys")).toBe("Control+Shift+S");
    unmount?.();
    unmount = undefined;
    fire("k", { ctrlKey: true });
    expect(onFire).toHaveBeenCalledTimes(1);
  });

  it("skips the handler while its when guard is false and binds nothing without keys", () => {
    const onFire = vi.fn();
    const view = render(<Bound keys="ctrl+j" onFire={onFire} when={() => false} />);
    fire("j", { ctrlKey: true });
    expect(onFire).not.toHaveBeenCalled();
    view.rerender(<Bound keys={null} onFire={onFire} />);
    fire("j", { ctrlKey: true });
    expect(onFire).not.toHaveBeenCalled();
  });

  it("registers and releases a global shortcut", () => {
    const handler = vi.fn();
    const release = registerShortcut("ctrl+shift+u", handler);
    fire("u", { ctrlKey: true, shiftKey: true });
    expect(handler).toHaveBeenCalledTimes(1);
    release();
    fire("u", { ctrlKey: true, shiftKey: true });
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe("elementOf", () => {
  it("resolves a ref string, passes an element through and handles nothing", () => {
    document.body.innerHTML = '<button data-agent-ref="b1">Go</button>';
    const button = document.querySelector("button") as HTMLButtonElement;
    expect(elementOf("b1")).toBe(button);
    expect(elementOf(button)).toBe(button);
    expect(elementOf("missing")).toBeNull();
    expect(elementOf(null)).toBeNull();
    expect(elementOf(undefined)).toBeNull();
    expect(elementOf("b1", null)).toBeNull();
  });
});
