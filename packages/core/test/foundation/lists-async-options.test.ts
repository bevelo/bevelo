import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_DEBOUNCE,
  asyncOptionsStep,
  canLoadMore,
  initialAsyncOptions,
} from "../../src/foundation/lists/async-options";
import type { AsyncOptionsState } from "../../src/foundation/lists/async-options";

const started = () => initialAsyncOptions<string>();

/** The moment a scheduled load is due, for driving a tick. */
const dueOf = (state: AsyncOptionsState<string>): number => state.dueAt ?? 0;

/** A text typed, its debounce run out, and the request the machine asks for. */
function asked(state: AsyncOptionsState<string>, query: string, at: number) {
  const queried = asyncOptionsStep(state, { kind: "query", query, at });
  const fired = asyncOptionsStep(queried.state, { kind: "tick", at: dueOf(queried.state) });
  return { queried, fired };
}

describe("initialAsyncOptions", () => {
  it("starts idle, on no text, with nothing to load more of", () => {
    expect(started()).toEqual({
      query: "",
      answered: "",
      items: [],
      status: "idle",
      error: undefined,
      pagination: "page",
      page: 0,
      cursor: null,
      startCursor: null,
      hasMore: false,
      dueAt: null,
      mode: "replace",
      generation: 0,
      debounce: DEFAULT_DEBOUNCE,
    });
    expect(canLoadMore(started())).toBe(false);
  });

  it("reads the start cursor, the mode and an immediate first load", () => {
    const state = initialAsyncOptions<string>({
      query: "a",
      pagination: "cursor",
      cursor: "c0",
      immediate: true,
      debounce: 50,
    });
    expect(state).toMatchObject({
      query: "a",
      pagination: "cursor",
      cursor: "c0",
      startCursor: "c0",
      status: "loading",
      dueAt: 0,
      debounce: 50,
    });
    // The immediate load still waits for a tick, so a debounce of zero takes one path.
    expect(asyncOptionsStep(state, { kind: "tick", at: 0 }).request).toEqual({
      id: 0,
      query: "a",
      page: 0,
      cursor: "c0",
      mode: "replace",
    });
  });

  it("takes the default debounce for one it cannot read", () => {
    expect(initialAsyncOptions({ debounce: Number.NaN }).debounce).toBe(DEFAULT_DEBOUNCE);
    expect(initialAsyncOptions({ debounce: -40 }).debounce).toBe(DEFAULT_DEBOUNCE);
    expect(initialAsyncOptions({ debounce: Number.POSITIVE_INFINITY }).debounce).toBe(
      DEFAULT_DEBOUNCE,
    );
    expect(initialAsyncOptions({ debounce: 0 }).debounce).toBe(0);
  });
});

describe("typing", () => {
  it("schedules a load for the debounce and asks for nothing yet", () => {
    const step = asyncOptionsStep(started(), { kind: "query", query: "ab", at: 1000 });
    expect(step.request).toBeNull();
    expect(step.abort).toBeNull();
    expect(step.state).toMatchObject({
      query: "ab",
      status: "loading",
      dueAt: 1000 + DEFAULT_DEBOUNCE,
      mode: "replace",
      generation: 1,
    });
    expect(step.state.items).toEqual([]);
  });

  it("deduplicates the text it is already loading", () => {
    const step = asyncOptionsStep(started(), { kind: "query", query: "ab", at: 1000 });
    const again = asyncOptionsStep(step.state, { kind: "query", query: "ab", at: 1010 });
    expect(again.state).toBe(step.state);
  });

  it("deduplicates the text the items already answer", () => {
    const { fired } = asked(started(), "ab", 1000);
    const loaded = asyncOptionsStep(fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a", "b"] },
    }).state;
    expect(loaded.status).toBe("loaded");
    expect(asyncOptionsStep(loaded, { kind: "query", query: "ab", at: 2000 }).state).toBe(loaded);
  });

  it("deduplicates a failed text, so retyping is not a retry per keystroke", () => {
    const { fired } = asked(started(), "ab", 1000);
    const failed = asyncOptionsStep(fired.state, { kind: "failed", request: 1, error: "boom" }).state;
    expect(asyncOptionsStep(failed, { kind: "query", query: "ab", at: 2000 }).state).toBe(failed);
  });

  it("loads a text that differs from the one on screen", () => {
    const { fired } = asked(started(), "ab", 1000);
    const loaded = asyncOptionsStep(fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a", "b"] },
    }).state;
    const next = asyncOptionsStep(loaded, { kind: "query", query: "abc", at: 2000 });
    expect(next.state.generation).toBe(2);
    expect(next.state.status).toBe("loading");
    // The previous options stay while the next text loads.
    expect(next.state.items).toEqual(["a", "b"]);
    expect(next.state.answered).toBe("ab");
  });

  it("abandons the request in flight when the text moves on", () => {
    const { fired } = asked(started(), "ab", 1000);
    const next = asyncOptionsStep(fired.state, { kind: "query", query: "abc", at: 1100 });
    expect(next.abort).toBe(1);
    expect(next.request).toBeNull();
  });

  it("abandons nothing while the debounce has not run out", () => {
    const step = asyncOptionsStep(started(), { kind: "query", query: "ab", at: 1000 });
    const next = asyncOptionsStep(step.state, { kind: "query", query: "abc", at: 1010 });
    expect(next.abort).toBeNull();
  });
});

describe("the clock", () => {
  it("dispatches at the due time and not a millisecond before", () => {
    const step = asyncOptionsStep(started(), { kind: "query", query: "ab", at: 1000 });
    const early = asyncOptionsStep(step.state, { kind: "tick", at: dueOf(step.state) - 1 });
    expect(early.state).toBe(step.state);
    const fired = asyncOptionsStep(step.state, { kind: "tick", at: dueOf(step.state) });
    expect(fired.request).toEqual({
      id: 1,
      query: "ab",
      page: 0,
      cursor: null,
      mode: "replace",
    });
    expect(fired.state).toMatchObject({ status: "loading", dueAt: null });
    const twice = asyncOptionsStep(fired.state, { kind: "tick", at: 9000 });
    expect(twice.state).toBe(fired.state);
    expect(twice.request).toBeNull();
  });

  it("ignores a tick when nothing is scheduled", () => {
    const start = started();
    const step = asyncOptionsStep(start, { kind: "tick", at: 10 });
    expect(step.state).toBe(start);
    expect(step.request).toBeNull();
  });

  it("reads a broken timestamp as the epoch rather than wedging the debounce", () => {
    const step = asyncOptionsStep(started(), { kind: "query", query: "ab", at: Number.NaN });
    expect(step.state.dueAt).toBe(DEFAULT_DEBOUNCE);
    expect(asyncOptionsStep(step.state, { kind: "tick", at: DEFAULT_DEBOUNCE - 1 }).request).toBeNull();
    expect(
      asyncOptionsStep(step.state, { kind: "tick", at: DEFAULT_DEBOUNCE }).request,
    ).not.toBeNull();
  });
});

describe("answers", () => {
  it("replaces the items and remembers which text they answer", () => {
    const { fired } = asked(started(), "ab", 1000);
    const step = asyncOptionsStep(fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a", "b"], hasMore: true },
    });
    expect(step.state).toMatchObject({
      items: ["a", "b"],
      answered: "ab",
      status: "loaded",
      hasMore: true,
      page: 0,
      dueAt: null,
    });
    expect(canLoadMore(step.state)).toBe(true);
  });

  it("drops a second answer to the same request", () => {
    const { fired } = asked(started(), "ab", 1000);
    const loaded = asyncOptionsStep(fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a"] },
    }).state;
    const late = asyncOptionsStep(loaded, {
      kind: "settled",
      request: 1,
      result: { items: ["later"] },
    });
    expect(late.state).toBe(loaded);
  });

  it("drops a stale answer so a slow first query cannot overwrite a fast second one", () => {
    const first = asked(started(), "ab", 1000).fired;
    const moved = asyncOptionsStep(first.state, { kind: "query", query: "abc", at: 1200 });
    const second = asyncOptionsStep(moved.state, { kind: "tick", at: dueOf(moved.state) });
    expect(second.request?.id).toBe(2);
    const stale = asyncOptionsStep(second.state, {
      kind: "settled",
      request: 1,
      result: { items: ["stale"] },
    });
    expect(stale.state).toBe(second.state);
    const fresh = asyncOptionsStep(second.state, {
      kind: "settled",
      request: 2,
      result: { items: ["fresh"] },
    });
    expect(fresh.state.items).toEqual(["fresh"]);
    expect(fresh.state.answered).toBe("abc");
  });

  it("keeps the options on screen when a load fails", () => {
    const loaded = asyncOptionsStep(asked(started(), "ab", 1000).fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a"] },
    }).state;
    const { fired } = asked(loaded, "abc", 2000);
    const failed = asyncOptionsStep(fired.state, { kind: "failed", request: 2, error: "boom" });
    expect(failed.state).toMatchObject({ status: "failed", error: "boom", items: ["a"], answered: "ab" });
  });

  it("drops a failure from a request that is no longer current", () => {
    const { fired } = asked(started(), "ab", 1000);
    const moved = asyncOptionsStep(fired.state, { kind: "query", query: "abc", at: 1200 });
    const late = asyncOptionsStep(moved.state, { kind: "failed", request: 1, error: "boom" });
    expect(late.state).toBe(moved.state);
    expect(late.state.error).toBeUndefined();
  });
});

describe("aborting", () => {
  it("stops without an error when the host reports it aborted", () => {
    const { fired } = asked(started(), "ab", 1000);
    const aborted = asyncOptionsStep(fired.state, { kind: "aborted", request: 1 });
    expect(aborted.state).toMatchObject({ status: "idle", error: undefined, dueAt: null });
    expect(aborted.state.generation).toBe(2);
    // The answer for the aborted request cannot land after the report.
    const late = asyncOptionsStep(aborted.state, {
      kind: "settled",
      request: 1,
      result: { items: ["late"] },
    });
    expect(late.state).toBe(aborted.state);
    expect(late.state.items).toEqual([]);
  });

  it("turns an aborted request's rejection into nothing rather than an error", () => {
    const { fired } = asked(started(), "ab", 1000);
    const aborted = asyncOptionsStep(fired.state, { kind: "aborted", request: 1 });
    const rejected = asyncOptionsStep(aborted.state, {
      kind: "failed",
      request: 1,
      error: new Error("AbortError"),
    });
    expect(rejected.state).toBe(aborted.state);
    expect(rejected.state.error).toBeUndefined();
  });

  it("ignores an abort report for a request a newer text replaced", () => {
    const { fired } = asked(started(), "ab", 1000);
    const moved = asyncOptionsStep(fired.state, { kind: "query", query: "abc", at: 1200 });
    const report = asyncOptionsStep(moved.state, { kind: "aborted", request: 1 });
    expect(report.state).toBe(moved.state);
  });

  it("cancels a scheduled load and a running one", () => {
    const scheduled = asyncOptionsStep(started(), { kind: "query", query: "ab", at: 1000 });
    const cancelled = asyncOptionsStep(scheduled.state, { kind: "cancel" });
    expect(cancelled.state).toMatchObject({ status: "idle", dueAt: null });
    expect(cancelled.abort).toBeNull();
    expect(asyncOptionsStep(cancelled.state, { kind: "tick", at: 5000 }).request).toBeNull();

    const { fired } = asked(started(), "ab", 1000);
    const running = asyncOptionsStep(fired.state, { kind: "cancel" });
    expect(running.abort).toBe(1);
    expect(running.state.status).toBe("idle");
    expect(
      asyncOptionsStep(running.state, { kind: "settled", request: 1, result: { items: ["late"] } })
        .state,
    ).toBe(running.state);
  });

  it("cancels nothing when nothing is loading", () => {
    const state = started();
    expect(asyncOptionsStep(state, { kind: "cancel" }).state).toBe(state);
  });
});

describe("retrying", () => {
  it("runs the failed text again from the first page", () => {
    const { fired } = asked(started(), "ab", 1000);
    const failed = asyncOptionsStep(fired.state, { kind: "failed", request: 1, error: "boom" }).state;
    const retried = asyncOptionsStep(failed, { kind: "retry", at: 5000 });
    expect(retried.request).toEqual({
      id: 2,
      query: "ab",
      page: 0,
      cursor: null,
      mode: "replace",
    });
    expect(retried.state).toMatchObject({ status: "loading", error: undefined, dueAt: null });
  });

  it("retries only a failure", () => {
    const loaded = asyncOptionsStep(asked(started(), "ab", 1000).fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a"] },
    }).state;
    expect(asyncOptionsStep(loaded, { kind: "retry", at: 5000 }).state).toBe(loaded);
    expect(asyncOptionsStep(started(), { kind: "retry", at: 5000 }).state).toEqual(started());
  });
});

describe("pagination by page number", () => {
  const loaded = () =>
    asyncOptionsStep(asked(started(), "ab", 1000).fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a"], hasMore: true },
    }).state;

  it("asks for the next page and keeps the rows already loaded", () => {
    const more = asyncOptionsStep(loaded(), { kind: "more", at: 2000 });
    expect(more.request).toEqual({
      id: 2,
      query: "ab",
      page: 1,
      cursor: null,
      mode: "append",
    });
    expect(more.state).toMatchObject({ status: "loading", mode: "append", items: ["a"] });
    expect(more.state.hasMore).toBe(true);
  });

  it("appends the page and moves the page number on", () => {
    const more = asyncOptionsStep(loaded(), { kind: "more", at: 2000 });
    const appended = asyncOptionsStep(more.state, {
      kind: "settled",
      request: 2,
      result: { items: ["b"] },
    });
    expect(appended.state.items).toEqual(["a", "b"]);
    expect(appended.state).toMatchObject({ page: 1, hasMore: false, status: "loaded" });
    expect(canLoadMore(appended.state)).toBe(false);
  });

  it("does not ask for a page while one is loading or when there is none", () => {
    const more = asyncOptionsStep(loaded(), { kind: "more", at: 2000 });
    expect(asyncOptionsStep(more.state, { kind: "more", at: 2100 }).state).toBe(more.state);
    const append = asyncOptionsStep(more.state, {
      kind: "settled",
      request: 2,
      result: { items: ["b"] },
    }).state;
    expect(asyncOptionsStep(append, { kind: "more", at: 3000 }).state).toBe(append);
  });

  it("retries a failed page as a page, not as a fresh text", () => {
    const more = asyncOptionsStep(loaded(), { kind: "more", at: 2000 });
    const failed = asyncOptionsStep(more.state, { kind: "failed", request: 2, error: "boom" }).state;
    expect(failed.items).toEqual(["a"]);
    const retried = asyncOptionsStep(failed, { kind: "retry", at: 3000 });
    expect(retried.request).toMatchObject({ id: 3, query: "ab", page: 1, mode: "append" });
  });

  it("starts a new text at page zero again", () => {
    const more = asyncOptionsStep(loaded(), { kind: "more", at: 2000 });
    const appended = asyncOptionsStep(more.state, {
      kind: "settled",
      request: 2,
      result: { items: ["b"], hasMore: true },
    }).state;
    const { fired } = asked(appended, "cd", 3000);
    expect(fired.request).toMatchObject({ page: 0, mode: "replace" });
  });
});

describe("pagination by cursor", () => {
  const init = () => initialAsyncOptions<string>({ pagination: "cursor", cursor: "c0" });

  const loaded = () => {
    const { fired } = asked(init(), "ab", 1000);
    return asyncOptionsStep(fired.state, {
      kind: "settled",
      request: 1,
      result: { items: ["a"], cursor: "c1" },
    }).state;
  };

  it("asks the first page from the start cursor, then from the answer's cursor", () => {
    const { fired } = asked(init(), "ab", 1000);
    expect(fired.request).toMatchObject({ cursor: "c0", page: 0, mode: "replace" });
    const state = loaded();
    expect(state).toMatchObject({ cursor: "c1", hasMore: true, page: 0 });
    const more = asyncOptionsStep(state, { kind: "more", at: 2000 });
    expect(more.request).toMatchObject({ id: 2, query: "ab", cursor: "c1", mode: "append" });
  });

  it("ends when the answer carries no cursor", () => {
    const more = asyncOptionsStep(loaded(), { kind: "more", at: 2000 });
    const appended = asyncOptionsStep(more.state, {
      kind: "settled",
      request: 2,
      result: { items: ["b"] },
    });
    expect(appended.state).toMatchObject({ cursor: null, hasMore: false, items: ["a", "b"] });
    expect(asyncOptionsStep(appended.state, { kind: "more", at: 3000 }).state).toBe(appended.state);
  });

  it("lets the loader end a cursor list even when it hands back a cursor", () => {
    const more = asyncOptionsStep(loaded(), { kind: "more", at: 2000 });
    const appended = asyncOptionsStep(more.state, {
      kind: "settled",
      request: 2,
      result: { items: ["b"], cursor: "c2", hasMore: false },
    });
    expect(appended.state).toMatchObject({ hasMore: false, cursor: "c2" });
  });

  it("starts a new text from the start cursor", () => {
    const { fired } = asked(loaded(), "cd", 3000);
    expect(fired.request).toMatchObject({ cursor: "c0", mode: "replace" });
  });
});
