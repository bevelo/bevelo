// Remote options: the state machine behind a combobox whose list comes from a
// request. A text is typed, typing pauses, one request runs, a later text makes it
// stale, an answer lands — and only the answer to the newest text may land. The
// reference kit ships this as `createAsyncOptions`, a store that owns a
// `setTimeout`, an `AbortController` and a listener set; that version cannot be
// tested without fake timers, cannot live inside a framework's own store, and cannot
// be handed a clock by a test that wants to watch a debounce from the outside.
//
// So this is a reducer. The host supplies the loader, schedules the wake-up and owns
// the abort controller; the machine says what to request and what to abandon. Time
// arrives as a timestamp on the event and a due time in the state, so the machine has
// no clock, no promise and no fetch: a test drives a whole page of results by feeding
// events in order. Rejected alternative: a store with `subscribe`/`getState`, which
// is the shape every framework already has one of.
//
// Four decisions shape the transitions.
//
// Every change of text bumps a generation, and every answer carries the generation it
// was asked for. A stale answer — a slow first query arriving after a fast second one,
// a page whose text was retyped mid-flight — is dropped, not merged. Rejected
// alternative: cancelling alone, which cannot stop a response that is already on the
// wire from landing.
//
// An aborted request is a report, not a failure, and it closes the generation it
// belonged to. That is what makes "an aborted one must not set an error" structural
// rather than a promise from the host: the `failed` event for a request that was
// aborted arrives with a generation that has already moved on, so it cannot reach the
// state at all.
//
// The previous items stay while the next query loads, and `answered` says which text
// they are for. A popup that empties on every keystroke collapses and loses the
// reader's scroll position; one that keeps the last options under a spinner is the
// behaviour every search field has. Rejected alternative: clearing `items` on the
// query, which is what "loading with no results" looks like and reads as "nothing
// matches".
//
// Pagination is a mode, not a counter. A page number is a promise about the data set
// ("page 3 of 40"); a cursor is the server's own token and the absence of one *is* the
// end, so cursor mode needs no `hasMore` and a page mode loader has to say there is
// more, because a short page is not evidence of anything. Rejected alternative: one
// "offset" number for both, which cannot express a stable cursor and invites an
// off-by-one between the two.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** Milliseconds typing must pause before a load starts, when the host does not pass one. */
export const DEFAULT_DEBOUNCE = 200;

/**
 * Where the options stand. `idle` is "nothing loading, nothing failed" — the state
 * after a cancel, and the state before the first load. `loaded` is "the items answer
 * `answered`". `failed` is "the last attempt rejected and its options are still on
 * screen".
 * @experimental
 */
export type AsyncOptionsStatus = "idle" | "loading" | "loaded" | "failed";

/**
 * How the next page is asked for: by number, or by the server's cursor.
 * @experimental
 */
export type AsyncOptionsPagination = "cursor" | "page";

/**
 * What one load is: which text, which page of it, and whether the answer replaces the
 * items or appends to them. This is the only thing the host's loader is called with,
 * and its id is the generation an answer has to quote.
 * @experimental
 */
export interface AsyncOptionsRequest {
  /** The generation this request belongs to. Quote it on the settled or failed event. */
  readonly id: number;
  /** The text to load for. */
  readonly query: string;
  /** The page number in page mode: 0 for the first page, then 1, 2… */
  readonly page: number;
  /** The cursor to load from in cursor mode; `null` starts at the beginning. */
  readonly cursor: string | null;
  /** Whether the answer replaces `items` or appends a page to them. */
  readonly mode: "replace" | "append";
}

/**
 * What a load answered. `cursor` is the token for the page after this one; leaving it
 * out, or setting it to `null`, ends the list in cursor mode.
 * @experimental
 */
export interface AsyncOptionsPage<Item> {
  /** The items that landed. */
  readonly items: readonly Item[];
  /** Whether another page exists, in page mode. Ignored in cursor mode unless it is `false`. */
  readonly hasMore?: boolean;
  /** The cursor for the next page, in cursor mode; `null` ends the list. */
  readonly cursor?: string | null;
}

/**
 * Everything the options are: the text, the answer, the failure and the two clocks in
 * play (the debounce that has not fired, and the generation that may still land).
 * @experimental
 */
export interface AsyncOptionsState<Item> {
  /** The text the reader has typed, which is what the next load is for. */
  readonly query: string;
  /** The text `items` answer. Empty text, a loaded empty answer and "never loaded" are
   * told apart by `status`. */
  readonly answered: string;
  /** The options on screen: the answer to `answered`, kept while a newer text loads. */
  readonly items: readonly Item[];
  /** Where the options stand. */
  readonly status: AsyncOptionsStatus;
  /** What the last attempt rejected with, when `status` is `failed`. */
  readonly error: unknown;
  /** How the next page is asked for; fixed at the start. */
  readonly pagination: AsyncOptionsPagination;
  /** The page the items end at, in page mode: 0 after the first page. */
  readonly page: number;
  /** The cursor the next page starts from, in cursor mode. Reset to `startCursor` for a
   * new text or a reload. */
  readonly cursor: string | null;
  /** The cursor the first page of any text starts from; fixed at the start. */
  readonly startCursor: string | null;
  /** Whether another page can be asked for. */
  readonly hasMore: boolean;
  /** When the debounced load is due, on the caller's clock; `null` when none is scheduled. */
  readonly dueAt: number | null;
  /** What the request in flight, or the next one, will do when it lands. */
  readonly mode: "replace" | "append";
  /** The generation that may still land. Every answer with another id is stale. */
  readonly generation: number;
  /** Milliseconds of quiet before a load starts; fixed at the start. */
  readonly debounce: number;
}

/**
 * How to start: the first text, how pages are asked for and where the first one starts.
 * @experimental
 */
export interface AsyncOptionsInit {
  /** The text to load for first. Defaults to "". */
  readonly query?: string;
  /** How the next page is asked for. Defaults to `"page"`. */
  readonly pagination?: AsyncOptionsPagination;
  /** The cursor the first page of any text starts from, in cursor mode. Defaults to `null`. */
  readonly cursor?: string | null;
  /** Milliseconds of quiet before a load starts. Defaults to {@link DEFAULT_DEBOUNCE}; a
   * negative or non-finite value takes the default. */
  readonly debounce?: number;
  /** Whether the first text loads without waiting for the debounce. Defaults to `false`. */
  readonly immediate?: boolean;
}

/**
 * What the machine was told: a text, time passing, a page asked for, or what a load
 * did. Every answer quotes the request id it answers, which is how the machine knows
 * an answer is stale.
 * @experimental
 */
export type AsyncOptionsEvent<Item> =
  | { readonly kind: "query"; readonly query: string; readonly at: number }
  | { readonly kind: "tick"; readonly at: number }
  | { readonly kind: "more"; readonly at: number }
  | { readonly kind: "retry"; readonly at: number }
  | { readonly kind: "settled"; readonly request: number; readonly result: AsyncOptionsPage<Item> }
  | { readonly kind: "failed"; readonly request: number; readonly error: unknown }
  | { readonly kind: "aborted"; readonly request: number }
  | { readonly kind: "cancel" };

/**
 * What the host must do next: run `request` if there is one, abort `abort` if there is
 * one, and schedule a wake-up for `state.dueAt` when it is set. Both are `null` on a
 * step that changed nothing.
 * @experimental
 */
export interface AsyncOptionsStep<Item> {
  /** The state after the event. The same object as the one passed in when nothing changed. */
  readonly state: AsyncOptionsState<Item>;
  /** The load to run now, or `null`. */
  readonly request: AsyncOptionsRequest | null;
  /** The request to abort before running anything else, or `null`. */
  readonly abort: number | null;
}

/** A configured duration: a finite, non-negative number of milliseconds, or the default. */
function durationOf(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * A timestamp the caller's clock supplied. A broken one is read as 0 rather than kept
 * as NaN, because every comparison against NaN is false: a due time of NaN would never
 * fire and the options would silently stop loading, which is the one failure a reader
 * cannot even report.
 */
function timeOf(at: number): number {
  return Number.isFinite(at) ? at : 0;
}

/** A step that changed nothing, holding the state by reference so a renderer comparing
 * by identity sees no change. */
function unchanged<Item>(state: AsyncOptionsState<Item>): AsyncOptionsStep<Item> {
  return { state, request: null, abort: null };
}

/**
 * The state before anything has been asked for. With `immediate`, the first load is
 * already due at time 0: the machine still asks the host for a tick rather than
 * dispatching on its own, so a debounce of zero and a debounce of 200 take the same
 * path and a test can see the difference in `dueAt` alone.
 * @experimental
 */
export function initialAsyncOptions<Item = never>(
  init: AsyncOptionsInit = {},
): AsyncOptionsState<Item> {
  const cursor = init.cursor ?? null;
  const query = init.query ?? "";
  return {
    query,
    answered: "",
    items: [],
    status: init.immediate === true ? "loading" : "idle",
    error: undefined,
    pagination: init.pagination ?? "page",
    page: 0,
    cursor,
    startCursor: cursor,
    hasMore: false,
    dueAt: init.immediate === true ? 0 : null,
    mode: "replace",
    generation: 0,
    debounce: durationOf(init.debounce, DEFAULT_DEBOUNCE),
  };
}

/** Whether a load is running right now, as opposed to scheduled for a due time. */
function running<Item>(state: AsyncOptionsState<Item>): boolean {
  return state.status === "loading" && state.dueAt === null;
}

/** The request for the state's query at a given page, quoted with the state's generation. */
function requestFor<Item>(
  state: AsyncOptionsState<Item>,
  mode: "replace" | "append",
): AsyncOptionsRequest {
  const append = mode === "append";
  return {
    id: state.generation,
    query: state.query,
    page: append ? state.page + 1 : 0,
    cursor: append ? state.cursor : state.startCursor,
    mode,
  };
}

/**
 * The state after one event, with the work it asks the host for.
 *
 * The order of the cases is the behaviour. A text is deduplicated against the text
 * already being loaded, the text already answered and the text that just failed — the
 * last one on purpose: retyping a failed query is not a retry, because a host calls
 * this on every keystroke and a failed load would then fire once per character; the
 * retry is the `retry` event, which exists for that reason. Every other text starts a
 * load as soon as the debounce is due, whether or not it matches what is on screen.
 * @experimental
 */
export function asyncOptionsStep<Item>(
  state: AsyncOptionsState<Item>,
  event: AsyncOptionsEvent<Item>,
): AsyncOptionsStep<Item> {
  switch (event.kind) {
    case "query": {
      const same = event.query === state.query;
      if (same && state.status === "loading") {
        return unchanged(state);
      }
      if (same && state.status === "loaded" && state.answered === event.query) {
        return unchanged(state);
      }
      if (same && state.status === "failed") {
        return unchanged(state);
      }
      const abort = running(state) ? state.generation : null;
      const generation = state.generation + 1;
      return {
        state: {
          ...state,
          query: event.query,
          status: "loading",
          error: undefined,
          page: 0,
          cursor: state.startCursor,
          dueAt: timeOf(event.at) + state.debounce,
          mode: "replace",
          generation,
        },
        request: null,
        abort,
      };
    }

    case "tick": {
      if (state.dueAt === null || timeOf(event.at) < state.dueAt) {
        return unchanged(state);
      }
      const request = requestFor(state, "replace");
      return {
        state: { ...state, dueAt: null, error: undefined },
        request,
        abort: null,
      };
    }

    case "more": {
      if (state.status === "loading" || !state.hasMore) {
        return unchanged(state);
      }
      const loading: AsyncOptionsState<Item> = {
        ...state,
        status: "loading",
        error: undefined,
        generation: state.generation + 1,
        mode: "append",
      };
      return { state: loading, request: requestFor(loading, "append"), abort: null };
    }

    case "retry": {
      if (state.status !== "failed") {
        return unchanged(state);
      }
      const loading: AsyncOptionsState<Item> = {
        ...state,
        status: "loading",
        error: undefined,
        generation: state.generation + 1,
        dueAt: null,
        cursor: state.mode === "append" ? state.cursor : state.startCursor,
      };
      return { state: loading, request: requestFor(loading, state.mode), abort: null };
    }

    case "settled": {
      if (event.request !== state.generation || state.status !== "loading") {
        return unchanged(state);
      }
      const append = state.mode === "append";
      const items = append ? [...state.items, ...event.result.items] : [...event.result.items];
      const cursor = state.pagination === "cursor" ? event.result.cursor ?? null : state.cursor;
      const hasMore =
        state.pagination === "cursor"
          ? cursor !== null && event.result.hasMore !== false
          : event.result.hasMore === true;
      return {
        state: {
          ...state,
          items,
          answered: state.query,
          status: "loaded",
          error: undefined,
          page: state.pagination === "page" ? (append ? state.page + 1 : 0) : state.page,
          cursor,
          hasMore,
          dueAt: null,
        },
        request: null,
        abort: null,
      };
    }

    case "failed": {
      if (event.request !== state.generation || state.status !== "loading") {
        return unchanged(state);
      }
      return {
        state: { ...state, status: "failed", error: event.error, dueAt: null },
        request: null,
        abort: null,
      };
    }

    case "aborted": {
      if (event.request !== state.generation || state.status !== "loading") {
        return unchanged(state);
      }
      return {
        state: {
          ...state,
          status: "idle",
          error: undefined,
          dueAt: null,
          generation: state.generation + 1,
        },
        request: null,
        abort: null,
      };
    }

    case "cancel": {
      if (state.status !== "loading") {
        return unchanged(state);
      }
      return {
        state: {
          ...state,
          status: "idle",
          error: undefined,
          dueAt: null,
          generation: state.generation + 1,
        },
        request: null,
        abort: running(state) ? state.generation : null,
      };
    }

    default:
      return unchanged(state);
  }
}

/**
 * Whether a "Load more" control has anything to do: another page exists and no load is
 * running. Asked as one predicate because the two conditions are always asked
 * together, and a button that forgets one of them either loads the same page twice or
 * looks enabled while it does nothing.
 * @experimental
 */
export function canLoadMore<Item>(state: AsyncOptionsState<Item>): boolean {
  return state.hasMore && state.status === "loaded";
}
