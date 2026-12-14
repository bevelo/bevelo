// FLIP over a batch of layout moves. Each element is already at its new layout; flip paints
// it back at its old rect with an inverse transform, springs that transform to identity,
// and hands the element's inline transform back as it found it. One spring drives the
// whole batch, so every element lands on the same frame.
//
// @experimental — may change in any minor release.

import { frameLoopOf } from "@bevelo/runtime";
import type { FrameLoop, LayoutMove } from "@bevelo/runtime";
import type { SpringConfig } from "../spring";
import { createSpringValue } from "./spring-value";

/** What {@link flip} accepts. */
export interface FlipOptions {
  /** The spring the batch settles on. */
  readonly spring?: SpringConfig | undefined;
  /** The loop to run on. Defaults to the first element's document runtime frame. */
  readonly frame?: FrameLoop | undefined;
}

/** A running FLIP. */
export interface FlipRun {
  /** Resolves once every element is back on its prior inline transform, after a settle or a cancel. */
  readonly finished: Promise<void>;
  /** Ends the run now; the prior inline transforms are restored in the next write pass. */
  cancel(): void;
}

interface Inverse {
  readonly style: CSSStyleDeclaration;
  readonly dx: number;
  readonly dy: number;
  readonly sx: number;
  readonly sy: number;
  readonly transform: string;
  readonly origin: string;
}

function inverseOf(move: LayoutMove): Inverse | null {
  const style = (move.el as Element & { style?: CSSStyleDeclaration }).style;
  if (style === undefined) return null;
  const { from, to } = move;
  return {
    style,
    dx: from.x - to.x,
    dy: from.y - to.y,
    sx: to.width > 0 ? from.width / to.width : 1,
    sy: to.height > 0 ? from.height / to.height : 1,
    transform: style.transform,
    origin: style.transformOrigin,
  };
}

/**
 * Each move's inverse is painted in the first write pass; springs translate and scale to identity,
 * then restores the inline transform and transform-origin each element had when `flip` was called.
 */
export function flip(moves: readonly LayoutMove[], options: FlipOptions = {}): FlipRun {
  const inverses = moves.map(inverseOf).filter((inverse): inverse is Inverse => inverse !== null);
  const first = moves[0];
  if (inverses.length === 0 || first === undefined) return { finished: Promise.resolve(), cancel() {} };
  const frame = options.frame ?? frameLoopOf(first.el.ownerDocument);

  let done = false;
  let resolveFinished: () => void = () => {};
  const finished = new Promise<void>((resolve) => {
    resolveFinished = resolve;
  });

  function restore(): void {
    for (const inverse of inverses) {
      inverse.style.transform = inverse.transform;
      inverse.style.transformOrigin = inverse.origin;
    }
    resolveFinished();
  }

  // Progress 0 is the inverse, 1 is identity.
  let originSet = false;
  const progress = createSpringValue(0, {
    frame,
    spring: options.spring,
    onUpdate(p) {
      if (done) return;
      if (p === 1 && progress.velocity === 0) {
        done = true;
        restore();
        return;
      }
      if (!originSet) {
        originSet = true;
        for (const inverse of inverses) inverse.style.transformOrigin = "0 0";
      }
      const rest = 1 - p;
      for (const inverse of inverses) {
        inverse.style.transform =
          `translate(${inverse.dx * rest}px, ${inverse.dy * rest}px) ` +
          `scale(${1 + (inverse.sx - 1) * rest}, ${1 + (inverse.sy - 1) * rest})`;
      }
    },
  });
  void progress.to(1);

  return {
    finished,
    cancel(): void {
      if (done) return;
      done = true;
      progress.stop();
      const off = frame.job({
        kind: "write",
        name: "flip-cancel",
        run() {
          off();
          restore();
        },
      });
    },
  };
}
