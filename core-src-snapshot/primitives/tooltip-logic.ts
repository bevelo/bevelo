// The pure logic of the `tooltip` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A tooltip: a short text label attached to an anchor the host owns.
//
// The host drives it through api.show()/hide() from pointer and focus events,
// because those events belong to the anchor, and the anchor belongs to the host.
// What the component owns is the delay policy and the panel: a portalled
// role="tooltip" element that is placed next to the anchor and dismissed by
// Escape.
//
// Three decisions worth stating:
//
// - Delays are props, not constants. `delayDuration` stops a tooltip flickering
//   open as the pointer crosses a toolbar; `closeDelay` gives the pointer time to
//   travel from the anchor into the tooltip. Both run through the injected
//   `schedule` function so a host can share one animation clock across overlays
//   and a test can advance time without waiting for it.
// - A tooltip never takes focus. It has no tabindex, no focus trap and no
//   initial focus: a tooltip is a description, and moving focus into a
//   description would strand a keyboard user. Escape closes it, which is the one
//   dismissal that does not need a gesture on the anchor.
// - An outside press is not a dismissal. The press belongs to whatever the user
//   aimed at, and declining it lets the host's own pointer handling decide
//   (usually hiding the tooltip on the way out). Only Escape closes without the
//   host asking.
//
// The text is rendered even while closed, under `hidden`, so that
// `aria-describedby` pointing at the id keeps describing the anchor: browsers
// compute a description from a referenced element whether or not it is visible.
//
// @stable — follows semver.


/** A scheduled callback that can still be called off. */
export interface ScheduleHandle {
  cancel(): void;
}

/**
 * How the component waits. The default is a setTimeout wrapper; a host with its
 * own clock (an animation scheduler, a test) passes one and every delay in the
 * component follows it.
 */
export type Schedule = (run: () => void, delayMs: number) => ScheduleHandle;

/** The default scheduler: one setTimeout per delay. */
export const scheduleWithTimeout: Schedule = (run, delayMs) => {
  const timer = setTimeout(run, delayMs);
  return {
    cancel() {
      clearTimeout(timer);
    },
  };
};

export type TooltipStates = "closed" | "open";

export interface TooltipEvents {
  open: undefined;
  close: { reason: "escape-key" | "programmatic" };
  set: { open: boolean };
}

type NoContext = Record<never, never>;

