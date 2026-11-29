// The pure logic of the `loader` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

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

