// A loader: a spinner, a visible label, and a delay before it appears.
//
// The delay is the whole point. A wait that ends in 80ms should not flash a
// spinner, because the flash is more distracting than the wait; so there are three
// states — idle, waiting (armed and invisible) and shown — and only the last one
// paints. The rejected alternative is a CSS animation-delay: it cannot tell the
// host that the loader is on screen, and it cannot be called off when the work
// finishes during the delay. The clock is the injected schedule, as for tooltip's
// deliveries, so a host shares one clock and a test moves time without waiting.
//
// The live region is mounted for the instance's life and only its contents appear
// after the delay: a region added at the moment it is needed is never announced.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";
import { scheduleWithTimeout } from "./tooltip";
import type { Schedule, ScheduleHandle } from "./tooltip";

export type LoaderStates = "idle" | "waiting" | "shown";

export interface LoaderEvents {
  load: undefined;
  show: undefined;
  cancel: undefined;
}

/** The wait before the spinner appears: never negative, never NaN. */
export function loaderDelay(delay: number): number {
  return Number.isFinite(delay) ? Math.max(0, delay) : 0;
}

export const loader = defineComponent({
  name: "loader",
  props: {
    /** Whether work is in progress. Controlled by the host. */
    loading: prop.boolean(false),
    /** The words the live region says. */
    label: prop.text("Loading"),
    /** How long to stay invisible before showing, in milliseconds. */
    delay: prop.number(300),
    /** The least time the loader stays painted once shown, in milliseconds, so
        a wait that ends just after the delay does not flash a spinner that
        barely turns. 0 hides as soon as the work ends. */
    minDuration: prop.number(500),
    /** The clock the minimum reads. Defaults to Date.now. */
    now: prop.fn<() => number>(),
    size: prop.choice(["sm", "md", "lg"] as const, "md"),
    /** The clock the delay runs on. Defaults to setTimeout. */
    schedule: prop.fn<Schedule>(),
    /** Reported when the loader paints and when it stops painting. */
    onVisibleChange: prop.fn<(visible: boolean) => void>(),
  },
  setup({ props, machine, scope }) {
    let timer: ScheduleHandle | undefined;
    let hideTimer: ScheduleHandle | undefined;
    // The timestamp a hide may proceed after; set when the loader paints.
    let hiddenAfter = 0;
    const now = (): number => props.peek().now?.() ?? Date.now();
    const disarm = (): void => {
      timer?.cancel();
      timer = undefined;
    };
    const disarmHide = (): void => {
      hideTimer?.cancel();
      hideTimer = undefined;
    };

    const arm = (): void => {
      disarm();
      const delay = loaderDelay(props.peek().delay);
      if (delay === 0) {
        m.send("show", undefined);
        return;
      }
      const schedule = props.peek().schedule ?? scheduleWithTimeout;
      timer = schedule(() => {
        timer = undefined;
        m.send("show", undefined);
      }, delay);
    };

    const m = machine<LoaderStates, Record<never, never>, LoaderEvents>({
      initial: "idle",
      create: () => ({}),
      states: {
        idle: { on: { load: { to: "waiting", effect: () => arm() } } },
        waiting: {
          exit: () => disarm(),
          on: {
            // The report sits on this transition, not on a subscription to the
            // machine: a "load" event sent while already shown is a self
            // transition, and a host that changes a prop must not be told the
            // loader appeared again.
            show: {
              to: "shown",
              effect: () => {
                // The minimum is measured from the paint, not from the request:
                // a wait that was already long when it showed has earned its
                // turn, and one that barely showed keeps painting until it has.
                hiddenAfter = now() + loaderDelay(props.peek().minDuration);
                props.peek().onVisibleChange?.(true);
              },
            },
            cancel: { to: "idle" },
            // A second load while waiting re-arms rather than stacking a second
            // timer: the first one would have shown the spinner anyway, and two
            // timers would each fire show for one visible loader.
            load: { to: "waiting", effect: () => arm() },
          },
        },
        shown: {
          on: {
            cancel: {
              to: "idle",
              effect: () => {
                props.peek().onVisibleChange?.(false);
              },
            },
            load: { to: "shown" },
          },
        },
      },
    });

    scope.add(disarm);
    scope.add(disarmHide);

    // loading is a controlled prop, so it is mirrored into the graph here rather
    // than by the host calling the api: a host that flips the prop off mid-delay
    // must not be left with a spinner nobody asked for. Once shown, the same
    // prop waits out the minimum before the cancel reaches the machine, so a
    // fast wait does not flash a spinner that barely turns.
    scope.effect(() => {
      const loading = props().loading;
      if (loading) {
        disarmHide();
        m.send("load", undefined);
        return;
      }
      if (m.state() === "shown") {
        const remaining = hiddenAfter - now();
        if (remaining > 0) {
          disarmHide();
          const schedule = props.peek().schedule ?? scheduleWithTimeout;
          hideTimer = schedule(() => {
            hideTimer = undefined;
            m.send("cancel", undefined);
          }, remaining);
          return;
        }
      }
      m.send("cancel", undefined);
    });

    return {
      api: {
        get visible(): boolean {
          return m.state() === "shown";
        },
        get state(): LoaderStates {
          return m.state();
        },
      },
      view() {
        const p = props();
        const visible = m.state() === "shown";
        const spinner: Description = {
          tag: "span",
          attrs: { "data-slot": "spinner", "aria-hidden": "true", "data-size": p.size },
        };
        return {
          tag: "div",
          attrs: {
            "data-slot": "loader",
            "data-size": p.size,
            "data-state": m.state(),
            "data-visible": visible ? "" : undefined,
          },
          children: [
            {
              tag: "span",
              attrs: {
                role: "status",
                "aria-live": "polite",
                "data-slot": "loader-status",
                "data-part": "status",
              },
              children: visible
                ? [spinner, p.label === "" ? null : { tag: "span", attrs: { "data-slot": "loader-label", "data-part": "label" }, children: [p.label] }]
                : [],
            },
          ],
        };
      },
    };
  },
});
