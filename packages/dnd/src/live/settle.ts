// The drop animation, opt-in: a coordinator without `settle` snaps into place and carries
// none of this. `flipSettle` reads the painted rects at the drop and the layout rects once
// the app has committed, hands the moves to the host's animation, and paints each inverse.

import type { FrameLoop, LayoutMove, Point, Rect } from "@bevelo/runtime";
import { shiftOf } from "../pure/state";
import type { DragState, DropResult } from "../pure/state";
import { translate } from "./writer";

/** What a settle strategy gets at the drop, before the app's `onDrop` runs. */
export interface SettleDrop {
  /** The drag as it was when it ended. */
  readonly state: Extract<DragState, { readonly phase: "dragging" }>;
  /** The drop's result; null for a cancel. */
  readonly result: DropResult | null;
  /** Registered items, live: after the commit a key may name a new element. */
  readonly items: ReadonlyMap<string, { readonly el: HTMLElement }>;
  readonly preview: HTMLElement;
  /** Writes a transform, from the element's top-left corner, that the engine restores when the drag ends. Absent on a channel that writes no inline transform. */
  readonly transform?: ((el: HTMLElement, value: string) => void) | undefined;
  /** Translates an element through the coordinator's channel; null puts it back. The engine restores it when the drag ends. */
  translate(el: HTMLElement, by: Point | null): void;
  /** Read pass: an element's layout rect, without the translate the engine wrote. */
  rect(el: Element): Rect;
  readonly frame: FrameLoop;
}

/** One drop's animation: `read` runs in the read pass after the commit, `write` in the write pass after it. */
export interface SettleRun {
  read(): void;
  /** Starts the animation; the drag ends when it resolves, or at once for undefined. */
  write(): Promise<unknown> | undefined;
  /** Stops the animation at once: a new drag started, or the coordinator was disposed. */
  cancel?(): void;
}

/** Animates a drop. Called at the drop, so it can read what is painted before the app commits. */
export type SettleStrategy = (drop: SettleDrop) => SettleRun;

/** What a FLIP animation animates. */
export interface SettleContext {
  /** Carried, shifted and preview elements: the painted rect before the drop, the layout rect after. */
  readonly moves: readonly LayoutMove[];
  readonly reducedMotion: boolean;
  readonly frame: FrameLoop;
  /** Aborted when a new drag starts. */
  readonly signal: AbortSignal;
  /**
   * Translates an element through the coordinator's channel, null putting it back. On a
   * channel without inline transforms (`varsChannel`) no inverse is painted, so an animation
   * that does not animate `transform` itself paints every frame, the first included, here.
   */
  readonly translate: (el: HTMLElement, by: Point | null) => void;
  /** Whether the engine painted each move's inverse as an inline transform in this write pass. */
  readonly inverse: boolean;
}

/** The transform that paints a move's element, laid out at `to`, back over `from`; its origin is the top-left corner. */
export function inverseOf({ from, to }: LayoutMove): string {
  const sx = to.width > 0 ? from.width / to.width : 1;
  const sy = to.height > 0 ? from.height / to.height : 1;
  return `${translate({ x: from.x - to.x, y: from.y - to.y })} scale(${sx}, ${sy})`;
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * FLIP: shifted items and the carried ones (from the preview's painted rect, unless the drop
 * copied) start where they were painted, and `animate` resolves once they are at rest.
 * `animate` runs in the write pass, so it sees each element's own inline transform; the
 * engine then paints each translate and scale inverse in that same pass, so no frame shows
 * the new layout or a size jump, and restores the element's own transform when the drag ends.
 */
export function flipSettle(animate: (ctx: SettleContext) => Promise<unknown>): SettleStrategy {
  return (drop) => {
    const { state, items, preview } = drop;
    const from = new Map<string, Rect>();
    for (const [key, { el }] of items) {
      const shift = shiftOf(state, key);
      if (shift.x !== 0 || shift.y !== 0) from.set(key, el.getBoundingClientRect());
    }
    if (drop.result?.operation !== "copy") {
      const painted = preview.getBoundingClientRect();
      for (const key of state.source.carried) from.set(key, painted);
    }
    const moves: LayoutMove[] = [];
    const abort = new AbortController();
    return {
      cancel: () => abort.abort(),
      read() {
        for (const [key, rect] of from) {
          const el = items.get(key)?.el;
          if (el?.isConnected) moves.push({ el, from: rect, to: drop.rect(el) });
        }
      },
      write() {
        if (moves.length === 0) return undefined;
        const view = preview.ownerDocument.defaultView;
        const reducedMotion = typeof view?.matchMedia === "function" && view.matchMedia(REDUCED_MOTION).matches;
        const { transform } = drop;
        const done = animate({ moves, reducedMotion, frame: drop.frame, signal: abort.signal, translate: drop.translate, inverse: transform !== undefined });
        if (transform !== undefined) for (const move of moves) transform(move.el as HTMLElement, inverseOf(move));
        return done;
      },
    };
  };
}
