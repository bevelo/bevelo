// Twelfth composition proof: a remote people picker built from an input, a
// listbox and a button — no combobox primitive. createAsyncOptions owns time,
// request generations and abortion; roving owns the keys after the host renders;
// the host owns markup and rendering.

import { createAsyncOptions, createRovingFocus } from "@bevelo/core";
import type { AsyncOptionsBinding, AsyncOptionsBehaviorOptions } from "@bevelo/core";
import type { AsyncOptionsInit, AsyncOptionsRequest, AsyncOptionsState } from "@bevelo/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

interface Call {
  readonly request: AsyncOptionsRequest;
  readonly signal: AbortSignal;
  readonly deferred: Deferred<{ readonly items: readonly string[]; readonly hasMore?: boolean; readonly cursor?: string | null }>;
}

function controlledLoader() {
  const calls: Call[] = [];
  const load: AsyncOptionsBehaviorOptions<string>["load"] = (request, signal) => {
    const pending = deferred<{ readonly items: readonly string[]; readonly hasMore?: boolean; readonly cursor?: string | null }>();
    calls.push({ request: { ...request }, signal, deferred: pending });
    return pending.promise;
  };
  return { calls, load };
}

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function key(target: Element, keyName: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
}

function renderPicker(init: AsyncOptionsInit = {}) {
  const loader = controlledLoader();
  const input = document.createElement("input");
  input.setAttribute("aria-label", "Search people");
  const list = document.createElement("div");
  list.setAttribute("role", "listbox");
  const more = document.createElement("button");
  more.textContent = "Load more";
  document.body.append(input, list, more);

  let behavior!: AsyncOptionsBinding<string>;
  const roving = createRovingFocus(list, { itemSelector: '[role="option"]', orientation: "vertical" });
  const render = (state: AsyncOptionsState<string>): void => {
    list.innerHTML = "";
    for (const item of state.items) {
      const row = document.createElement("div");
      row.setAttribute("role", "option");
      row.dataset["value"] = item;
      row.textContent = item;
      list.append(row);
    }
    list.dataset["status"] = state.status;
    list.dataset["answered"] = state.answered;
    more.disabled = behavior === undefined || !behavior.canLoadMore();
    roving.refresh();
  };

  behavior = createAsyncOptions<string>({
    load: loader.load,
    init: { debounce: 50, ...init },
    onChange: render,
  });
  behavior.bindInput(input);
  more.addEventListener("click", () => behavior.loadMore());
  render(behavior.state());

  return {
    input,
    list,
    more,
    behavior,
    loader,
    rows: () => [...list.querySelectorAll<HTMLElement>('[role="option"]')],
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("async-options composition", () => {
  it("creation is inert even when immediate, until start() opens the client-side session", () => {
    const picker = renderPicker({ immediate: true });
    vi.advanceTimersByTime(1000);
    expect(picker.loader.calls).toHaveLength(0);

    picker.behavior.start();
    expect(picker.loader.calls).toHaveLength(1);
    expect(picker.loader.calls[0]?.request).toMatchObject({ query: "", page: 0, mode: "replace" });
  });

  it("typing debounces one load and renders its answer through the host", async () => {
    const picker = renderPicker();
    type(picker.input, "ada");
    vi.advanceTimersByTime(49);
    expect(picker.loader.calls).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expect(picker.loader.calls).toHaveLength(1);
    expect(picker.loader.calls[0]?.request).toMatchObject({ query: "ada", page: 0, mode: "replace" });
    expect(picker.list.dataset["status"]).toBe("loading");

    picker.loader.calls[0]?.deferred.resolve({ items: ["Ada Lovelace"], hasMore: false });
    await flush();
    expect(picker.behavior.state().status).toBe("loaded");
    expect(picker.rows().map((row) => row.textContent)).toEqual(["Ada Lovelace"]);
  });

  it("a newer query aborts the old request and its late answer cannot land", async () => {
    const picker = renderPicker();
    type(picker.input, "a");
    vi.advanceTimersByTime(50);
    type(picker.input, "ad");
    expect(picker.loader.calls[0]?.signal.aborted).toBe(true);
    vi.advanceTimersByTime(50);
    expect(picker.loader.calls).toHaveLength(2);

    picker.loader.calls[0]?.deferred.resolve({ items: ["stale"] });
    await flush();
    expect(picker.behavior.state().items).toEqual([]);
    expect(picker.behavior.state().status).toBe("loading");

    picker.loader.calls[1]?.deferred.resolve({ items: ["fresh"] });
    await flush();
    expect(picker.behavior.state().items).toEqual(["fresh"]);
  });

  it("the previous answer stays on screen while a newer query loads", async () => {
    const picker = renderPicker();
    type(picker.input, "ada");
    vi.advanceTimersByTime(50);
    picker.loader.calls[0]?.deferred.resolve({ items: ["Ada Lovelace"] });
    await flush();

    type(picker.input, "grace");
    expect(picker.behavior.state().status).toBe("loading");
    expect(picker.behavior.state().answered).toBe("ada");
    expect(picker.rows().map((row) => row.textContent)).toEqual(["Ada Lovelace"]);
  });

  it("failure does not retype itself into a retry loop; retry() is the explicit door", async () => {
    const picker = renderPicker();
    type(picker.input, "ada");
    vi.advanceTimersByTime(50);
    picker.loader.calls[0]?.deferred.reject(new Error("offline"));
    await flush();
    expect(picker.behavior.state().status).toBe("failed");

    type(picker.input, "ada");
    vi.advanceTimersByTime(500);
    expect(picker.loader.calls).toHaveLength(1);

    picker.behavior.retry();
    expect(picker.loader.calls).toHaveLength(2);
    picker.loader.calls[1]?.deferred.resolve({ items: ["Ada Lovelace"] });
    await flush();
    expect(picker.behavior.state().status).toBe("loaded");
  });

  it("page-mode loadMore appends the next page and then closes the pagination contract", async () => {
    const picker = renderPicker();
    type(picker.input, "a");
    vi.advanceTimersByTime(50);
    picker.loader.calls[0]?.deferred.resolve({ items: ["a0", "a1"], hasMore: true });
    await flush();
    expect(picker.more.disabled).toBe(false);

    picker.more.click();
    expect(picker.loader.calls[1]?.request).toMatchObject({ page: 1, mode: "append" });
    picker.loader.calls[1]?.deferred.resolve({ items: ["a2"], hasMore: false });
    await flush();

    expect(picker.behavior.state().items).toEqual(["a0", "a1", "a2"]);
    expect(picker.behavior.canLoadMore()).toBe(false);
    picker.more.click();
    expect(picker.loader.calls).toHaveLength(2);
  });

  it("cursor-mode passes the server token rather than inventing a page number", async () => {
    const picker = renderPicker({ pagination: "cursor" });
    type(picker.input, "a");
    vi.advanceTimersByTime(50);
    expect(picker.loader.calls[0]?.request.cursor).toBeNull();
    picker.loader.calls[0]?.deferred.resolve({ items: ["a0"], cursor: "next" });
    await flush();

    picker.behavior.loadMore();
    expect(picker.loader.calls[1]?.request).toMatchObject({ cursor: "next", mode: "append" });
    picker.loader.calls[1]?.deferred.resolve({ items: ["a1"], cursor: null });
    await flush();
    expect(picker.behavior.canLoadMore()).toBe(false);
  });

  it("cancel aborts running work, returns to idle, and a late answer stays out", async () => {
    const picker = renderPicker();
    type(picker.input, "ada");
    vi.advanceTimersByTime(50);
    picker.behavior.cancel();

    expect(picker.loader.calls[0]?.signal.aborted).toBe(true);
    expect(picker.behavior.state().status).toBe("idle");
    picker.loader.calls[0]?.deferred.resolve({ items: ["late"] });
    await flush();
    expect(picker.behavior.state().items).toEqual([]);
  });

  it("an imperative query syncs the bound input, while an initial input value is honored", () => {
    const picker = renderPicker();
    picker.behavior.query("grace");
    expect(picker.input.value).toBe("grace");

    const second = renderPicker();
    second.input.value = "seed";
    second.input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(second.behavior.state().query).toBe("seed");
  });

  it("rows produced by the async behavior compose with roving focus after host render", async () => {
    const picker = renderPicker();
    type(picker.input, "a");
    vi.advanceTimersByTime(50);
    picker.loader.calls[0]?.deferred.resolve({ items: ["alpha", "beta"] });
    await flush();

    const first = picker.rows()[0];
    const second = picker.rows()[1];
    if (first === undefined || second === undefined) throw new Error("missing rows");
    first.focus();
    key(first, "ArrowDown");
    expect(document.activeElement).toBe(second);
  });
});
