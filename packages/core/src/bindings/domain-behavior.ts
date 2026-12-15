/**
 * Shared DOM bindings for domain widgets (`carousel`, `waterfall`, `waterfall-chart`).
 *
 * `@bevelo/dom` probes, scroll viewport channels, roving tabindex coordination
 * and post-commit DOM scans run in slot `bind()` hooks, so every adapter shares
 * them and the core primitives stay DOM-free and SSR-safe.
 *
 * Internal module: not a public subpath.
 */

import {
  carouselCaptureRegion,
  carouselReleaseRegion,
  carouselViewportExtent,
  createWaterfallChannel,
  createWaterfallChartRoving,
  inputMovementStaysWithin,
  inputTargetWithin,
} from "@bevelo/dom";
import type { PrimitiveBoundContext, PrimitiveOptions } from "../primitive";
import type { PrimitiveCarouselOptions } from "../primitives/carousel";
import type { PrimitiveWaterfallApi, PrimitiveWaterfallState } from "../primitives/waterfall";
import type {
  PrimitiveWaterfallChartApi,
  PrimitiveWaterfallChartOptions,
  PrimitiveWaterfallChartRoving,
  PrimitiveWaterfallChartState,
} from "../primitives/waterfall-chart";

// ---------------------------------------------------------------------------
// Carousel probes
// ---------------------------------------------------------------------------

/** Measures one slide's extent in the viewport using override or `@bevelo/dom`. */
export function carouselViewportProbe(
  options: PrimitiveCarouselOptions,
  input: unknown,
  vertical: boolean,
): number {
  return (options.measureViewport ?? carouselViewportExtent)(input, vertical);
}

/** Captures the pointer on the carousel region via override or `@bevelo/dom`. */
export function carouselCaptureProbe(
  options: PrimitiveCarouselOptions,
  input: unknown,
): void {
  (options.captureRegion ?? carouselCaptureRegion)(input);
}

/** Releases pointer capture on the carousel region via override or `@bevelo/dom`. */
export function carouselReleaseProbe(
  options: PrimitiveCarouselOptions,
  input: unknown,
): void {
  (options.releaseRegion ?? carouselReleaseRegion)(input);
}

/** Reports whether focus/pointer movement stays inside `[data-part="region"]`. */
export function carouselMovementWithinProbe(
  options: PrimitiveCarouselOptions,
  input: unknown,
): boolean {
  if (options.movementWithinRegion !== undefined) {
    return options.movementWithinRegion(input);
  }
  return inputMovementStaysWithin(input, '[data-part="region"]');
}

// ---------------------------------------------------------------------------
// Waterfall (scroll viewport channel)
// ---------------------------------------------------------------------------

/** Attaches the shared scroll viewport channel to the waterfall root element. */
export function bindWaterfallRoot<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveWaterfallState, PrimitiveWaterfallApi>,
): () => void {
  let active = true;
  const target = typeof HTMLElement === "function" && el instanceof HTMLElement ? el : null;
  const channel = createWaterfallChannel(() => (active ? target : null));
  ctx.api.attach(channel);
  return () => {
    active = false;
    ctx.api.attach(null);
  };
}

// ---------------------------------------------------------------------------
// WaterfallChart (roving tabindex + toggle target probe)
// ---------------------------------------------------------------------------

const waterfallChartRovings = /* @__PURE__ */ new WeakMap<object, PrimitiveWaterfallChartRoving>();

/** Returns the injected roving binding or creates one lazily per chart api instance. */
export function waterfallChartRovingFor(
  options: PrimitiveWaterfallChartOptions,
  api: object,
): PrimitiveWaterfallChartRoving {
  if (options.roving !== undefined) {
    return options.roving;
  }
  let roving = waterfallChartRovings.get(api);
  if (roving === undefined) {
    roving = createWaterfallChartRoving();
    waterfallChartRovings.set(api, roving);
  }
  return roving;
}

/** Evaluates whether a keyboard/pointer input originated inside a waterfall row toggle. */
export function waterfallChartToggleProbe(
  options: PrimitiveWaterfallChartOptions,
  input: unknown,
): boolean {
  if (options.inputFromToggle !== undefined) {
    return options.inputFromToggle(input);
  }
  return inputTargetWithin(input, "[data-toggle]");
}

/** Attaches the chart root to its roving controller and re-syncs rows after commits. */
export function bindWaterfallChartRoot<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveWaterfallChartState, PrimitiveWaterfallChartApi>,
): () => void {
  const target = typeof HTMLElement === "function" && el instanceof HTMLElement ? el : null;
  ctx.api.attach(target);
  ctx.api.sync();
  const uncommit = ctx.onCommit?.(() => {
    ctx.api.sync();
  });
  return () => {
    uncommit?.();
    ctx.api.attach(null);
  };
}
