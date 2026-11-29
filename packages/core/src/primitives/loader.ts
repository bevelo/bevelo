// A loader, on the headless kernel: a spinner, a label and the delay before it
// appears — as state, attributes and a clock, with no element of its own.
//
// The delay is the whole point. A wait that ends in 80ms should not flash a
// spinner, because the flash is more distracting than the wait; so there are
// three states — idle, waiting (armed and invisible) and shown — and only the
// last one paints. The rejected alternative is a CSS animation-delay: it cannot
// tell the host that the loader is on screen, and it cannot be called off when
// the work finishes during the delay. The clock is the injected schedule, taken
// from ./tooltip's frozen export so a host shares one clock across every overlay
// and a test moves time without waiting.
//
// ## Who drives the transitions
//
// The kernel has no effects (plan W1-11): a primitive cannot watch an option and
// react to it later, and it cannot own a timer's lifetime. So the adapter calls
// `api.syncLoading()` after every commit, and the primitive compares the current
// `loading` against the last one it acted on. That keeps the whole policy — the
// delay, the minimum visible time, re-arming instead of stacking, never
// reporting the same appearance twice — here, where a component test can drive
// it directly; the adapter only has to say "the host rendered again".
//
// `minDuration` is measured from the paint, not from the request: a wait that
// was already long when it showed has earned its turn, and one that barely
// showed keeps painting until it has.
//
// The live region is part of the markup for the instance's life and only its
// contents appear after the delay: a region added at the moment it is needed is
// never announced.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { bindLoaderRoot } from "../bindings/loader-behavior";
import { definePrimitive } from "../primitive";
import type { AttrValue } from "../description";
import { delayOf, resolveSchedule } from "./tooltip";
import type { Schedule, ScheduleHandle } from "./tooltip";

/** The loader's three states: armed-but-invisible is its own state for a reason. */
export type PrimitiveLoaderStateName = "idle" | "waiting" | "shown";

/** The user-visible sizes. Kept in step with ./components/loader. */
export const LOADER_SIZES = ["sm", "md", "lg"] as const;
export type PrimitiveLoaderSize = (typeof LOADER_SIZES)[number];

export type PrimitiveLoaderOptions = {
  /** Whether work is in progress. The adapter maps this prop to api.syncLoading(). */
  loading?: boolean;
  /** The words the live region says. */
  label?: string;
  /** How long to stay invisible before showing, in milliseconds. */
  delay?: number;
  /** The least time the loader stays painted once shown, in milliseconds. */
  minDuration?: number;
  /** The clock the minimum reads. Defaults to Date.now. */
  now?: () => number;
  size?: PrimitiveLoaderSize;
  /** The clock the delay runs on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Reported when the loader paints and when it stops painting. */
  onVisibleChange?: (visible: boolean) => void;
};

export type PrimitiveLoaderState = {
  state: PrimitiveLoaderStateName;
};

export type PrimitiveLoaderApi = {
  /**
   * Reconciles the loading option with the machine. The adapter calls it after
   * every commit; a call that finds the same `loading` value it last acted on
   * does nothing, so a re-render never re-arms a running delay or reports a
   * second appearance.
   */
  syncLoading(): void;
  /** Arms the delay for work that is in progress. */
  load(): void;
  /** Stops the wait, honouring minDuration once the loader has painted. */
  unload(): void;
  /** Calls off pending timers and forgets the last loading value (teardown). */
  cancel(): void;
  readonly visible: boolean;
  readonly state: PrimitiveLoaderStateName;
};

/** The wait before the spinner appears: never negative, never NaN. */
export function loaderPrimitiveDelay(delay: number | undefined): number {
  return delayOf(delay);
}

export const loaderPrimitive = definePrimitive<
  PrimitiveLoaderOptions,
  PrimitiveLoaderState,
  PrimitiveLoaderApi
>({
  name: "loader",
  defaults: {
    loading: false,
    label: "Loading",
    delay: 300,
    minDuration: 500,
    size: "md",
  },
  options: {
    loading: "boolean",
    label: "string",
    delay: "number",
    minDuration: "number",
    now: "callback",
    size: "string",
    schedule: "callback",
    onVisibleChange: "callback",
  },
  // `loading` is not a controlled state field: the machine's `state` is what it
  // paints, and `loading` is the request that drives it through api.syncLoading.
  state: () => ({ state: "idle" }),
  api: ({ get, set, options, emit }) => {
    let timer: ScheduleHandle | undefined;
    let hideTimer: ScheduleHandle | undefined;
    /** The timestamp a hide may proceed after; set when the loader paints. */
    let hiddenAfter = 0;
    /** The `loading` value the last syncLoading() acted on. */
    let lastLoading: boolean | undefined = undefined;

    const now = (): number => options().now?.() ?? Date.now();

    // A cancelled timer must not act even if a host clock runs it anyway: the
    // scheduler's contract is to stop it, this is the belt to that braces.
    let generation = 0;

    const disarm = (): void => {
      generation += 1;
      timer?.cancel();
      timer = undefined;
    };

    const disarmHide = (): void => {
      generation += 1;
      hideTimer?.cancel();
      hideTimer = undefined;
    };

    /** One guarded delay: `run` only fires while its own generation is current. */
    const arm = (run: () => void, delayMs: number): ScheduleHandle => {
      const mine = ++generation;
      return resolveSchedule(options().schedule)(() => {
        if (mine !== generation) {
          return;
        }
        run();
      }, delayMs);
    };

    const showNow = (): void => {
      if (get().state === "shown") {
        return;
      }
      // The minimum is measured from the paint, not from the request.
      hiddenAfter = now() + loaderPrimitiveDelay(options().minDuration);
      set({ state: "shown" });
      emit("onVisibleChange", true);
    };

    const hideNow = (): void => {
      if (get().state !== "shown") {
        return;
      }
      set({ state: "idle" });
      emit("onVisibleChange", false);
    };

    const load = (): void => {
      // A second load re-arms rather than stacking a second timer: the first one
      // would have shown the spinner anyway, and two timers would each fire show
      // for one visible loader.
      disarm();
      disarmHide();
      if (get().state === "shown") {
        return;
      }
      const wait = loaderPrimitiveDelay(options().delay);
      if (wait === 0) {
        showNow();
        return;
      }
      set({ state: "waiting" });
      timer = arm(() => {
        timer = undefined;
        showNow();
      }, wait);
    };

    const unload = (): void => {
      disarm();
      const current = get().state;
      if (current === "shown") {
        const remaining = hiddenAfter - now();
        if (remaining > 0) {
          // A wait that ends just after the delay must not flash a spinner that
          // barely turns.
          disarmHide();
          hideTimer = arm(() => {
            hideTimer = undefined;
            hideNow();
          }, remaining);
          return;
        }
        hideNow();
        return;
      }
      // Waiting or idle: the loader never painted, so there is nothing to report
      // and the armed delay is simply called off.
      if (current !== "idle") {
        set({ state: "idle" });
      }
    };

    return {
      syncLoading() {
        const loading = options().loading === true;
        if (loading === lastLoading) {
          return;
        }
        lastLoading = loading;
        if (loading) {
          load();
        } else {
          unload();
        }
      },
      load,
      unload,
      cancel() {
        disarm();
        disarmHide();
        // Forget the last value: a teardown followed by a reuse of the instance
        // (StrictMode's cleanup-then-setup) must be able to re-arm.
        lastLoading = undefined;
      },
      get visible() {
        return get().state === "shown";
      },
      get state() {
        return get().state;
      },
    };
  },
  slots: (state, options) => {
    const name = state.state;
    const visible = name === "shown";
    const size = options.size ?? "md";
    const label = options.label ?? "";
    return {
      root: {
        tag: "div",
        state: () => ({ state: name, visible, size }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "loader",
          "data-size": size,
          "data-state": name,
          "data-visible": visible ? "" : undefined,
        }),
        bind: (el, ctx) => bindLoaderRoot(el, ctx),
      },
      // The live region is mounted for the instance's life; only its contents
      // appear after the delay. A region created when it is needed is silent.
      status: {
        tag: "span",
        role: "status",
        state: () => ({ state: name, visible }),
        attrs: (): Record<string, AttrValue> => ({
          role: "status",
          "aria-live": "polite",
          "data-slot": "loader-status",
          "data-part": "status",
        }),
      },
      /** The drawing; present only while the loader paints. */
      spinner: {
        tag: "span",
        when: () => visible,
        state: () => ({ size }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "spinner",
          "aria-hidden": "true",
          "data-size": size,
        }),
      },
      /** The words; present only while the loader paints, and only when given. */
      label: {
        tag: "span",
        when: () => visible && label !== "",
        state: () => ({ label }),
        attrs: (): Record<string, AttrValue> => ({
          "data-slot": "loader-label",
          "data-part": "label",
        }),
      },
    };
  },
});
