// Shared internals for the compat split: helpers every compat-* module needs
// but none of them owns. Import from here, never re-declare — two refuses would
// be two error prefixes.

import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import { createScheduler } from "@ui-kit/motion";
import type { Driver } from "@ui-kit/motion";

/** Every refusal in the bridge throws the same typed error with one prefix. */
export function refuse(message: string): never {
  throw new TypeError("motion compat: " + message);
}

/**
 * The browser driver facades and imperative animations share: the engine's
 * scheduler plus the OS reduced-motion answer, resolved lazily per call so a
 * host that flips the preference mid-session is heard.
 */
export function createBrowserDriver(reduced?: () => boolean): Driver {
  return {
    scheduler: createScheduler(),
    reducedMotion:
      reduced ??
      (() =>
        typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)").matches : false),
  };
}

/** The shared empty callback for optional-handler defaults. */
export const NOOP: () => void = () => { };

/**
 * One loop for the whole compat surface, created on first use. Owned here so
 * every compat-* module shares the same singleton rather than each building
 * its own rAF chain. Lazily, so importing on a server builds no loop.
 */
let ownedFrame: FrameLoop | null = null;

export function compatFrame(frame: FrameLoop | undefined): FrameLoop {
  if (frame !== undefined) return frame;
  ownedFrame ??= createFrameLoop();
  return ownedFrame;
}
