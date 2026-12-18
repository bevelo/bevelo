// The one autoscroll loop: edge velocity from the pointer, paid out as scrollBy in the write
// pass. Its own module, so a consumer that never autoscrolls ships none of it.
//
// @experimental — may change in any minor release.

import type { AutoscrollPolicy, Axis } from "./pure/geometry";
import { autoscrollVelocity, defaultAutoscroll } from "./pure/geometry";
import type { Scroller } from "./scroll";
import type { FrameLoop, Point, Rect } from "./types";

/** Sub-pixel slack for "can still scroll": layouts report fractional offsets and extents. */
const EDGE_SLACK_PX = 0.5;

/** Read pass: whether `scroller` can still move along `axis` in `direction`. */
export function canScroll(scroller: Scroller, axis: Axis, direction: -1 | 1): boolean {
  const x = axis === "x";
  const offset = scroller.offset();
  const at = x ? offset.x : offset.y;
  if (direction < 0) return at > EDGE_SLACK_PX;
  const { target } = scroller;
  const box = "document" in target ? (target.document.scrollingElement ?? target.document.documentElement) : target;
  const extent = scroller.extent();
  const room = x ? extent.width - box.clientWidth : extent.height - box.clientHeight;
  return at < room - EDGE_SLACK_PX;
}

/** Frames longer than this pay out at most this much scroll, so a paused tab does not jump. */
const MAX_TICK_MS = 100;

/** One scroller's sample for the current frame. */
interface AutoscrollSample {
  readonly scroller: Scroller;
  readonly frame: Rect;
  readonly room: { readonly up: boolean; readonly down: boolean; readonly left: boolean; readonly right: boolean };
}

/**
 * The one autoscroll loop: read pointer and frames, compute velocity, scrollBy in the write pass.
 * Holds frame.keepAlive() only while some velocity is non-zero.
 *
 * On each axis only the nearest scroller (first in `scrollers()`) with a non-zero velocity
 * moves, and the sub-pixel remainder carries so slow speeds still move. While nothing scrolls
 * the loop samples only on frames something else requests. Returns the idempotent stop.
 */
export function startAutoscroll(options: {
  frame: FrameLoop;
  pointer: () => Point | null;
  scrollers: () => readonly Scroller[];
  policy?: AutoscrollPolicy;
  /** Read pass: whether `scroller` may move along `axis` in `direction`, beyond having the room. */
  room?: (scroller: Scroller, axis: Axis, direction: -1 | 1) => boolean;
  /** Write pass, right after a scroller moved: what moved and by how much it really moved. */
  scrolled?: (scroller: Scroller, by: Point) => void;
}): () => void {
  const { frame } = options;
  const policy = options.policy ?? defaultAutoscroll;
  let samples: AutoscrollSample[] = [];
  let pointer: Point | null = null;
  let velocities: { readonly scroller: Scroller; readonly velocity: Point }[] = [];
  const remainders = new Map<Scroller, { x: number; y: number }>();
  let lastWrite: number | null = null;
  let hold: (() => void) | null = null;
  const may = (scroller: Scroller, axis: Axis, direction: -1 | 1): boolean =>
    canScroll(scroller, axis, direction) && (options.room?.(scroller, axis, direction) ?? true);

  const stopRead = frame.job({
    kind: "read",
    beat: "input",
    name: "autoscroll-read",
    run() {
      pointer = options.pointer();
      samples =
        pointer === null
          ? []
          : options.scrollers().map((scroller) => ({
              scroller,
              frame: scroller.viewport(),
              room: {
                up: may(scroller, "y", -1),
                down: may(scroller, "y", 1),
                left: may(scroller, "x", -1),
                right: may(scroller, "x", 1),
              },
            }));
    },
  });

  const stopCompute = frame.job({
    kind: "compute",
    beat: "intent",
    name: "autoscroll-velocity",
    run() {
      const next: { scroller: Scroller; velocity: Point }[] = [];
      let takenX = false;
      let takenY = false;
      if (pointer !== null) {
        for (const sample of samples) {
          const v = autoscrollVelocity(pointer, sample.frame, sample.room, policy);
          const x = takenX ? 0 : v.x;
          const y = takenY ? 0 : v.y;
          if (x !== 0) takenX = true;
          if (y !== 0) takenY = true;
          if (x !== 0 || y !== 0) next.push({ scroller: sample.scroller, velocity: { x, y } });
        }
      }
      velocities = next;
      if (next.length > 0) {
        hold ??= frame.keepAlive();
      } else {
        hold?.();
        hold = null;
        lastWrite = null;
        remainders.clear();
      }
    },
  });

  const stopWrite = frame.job({
    kind: "write",
    beat: "sample",
    name: "autoscroll-write",
    run(now) {
      if (velocities.length === 0) return;
      const elapsed = lastWrite === null ? 0 : Math.min(MAX_TICK_MS, Math.max(0, now - lastWrite));
      lastWrite = now;
      if (elapsed === 0) return;
      for (const { scroller, velocity } of velocities) {
        const carry = remainders.get(scroller) ?? { x: 0, y: 0 };
        const wantX = carry.x + (velocity.x * elapsed) / 1000;
        const wantY = carry.y + (velocity.y * elapsed) / 1000;
        const x = Math.trunc(wantX);
        const y = Math.trunc(wantY);
        remainders.set(scroller, { x: wantX - x, y: wantY - y });
        if (x === 0 && y === 0) continue;
        const scrolled = options.scrolled;
        if (scrolled === undefined) {
          scroller.scrollBy({ x, y });
          continue;
        }
        // Nothing has been written this frame yet, so reading the offset back costs no layout.
        const before = scroller.offset();
        scroller.scrollBy({ x, y });
        const after = scroller.offset();
        if (after.x !== before.x || after.y !== before.y) scrolled(scroller, { x: after.x - before.x, y: after.y - before.y });
      }
    },
  });

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    stopRead();
    stopCompute();
    stopWrite();
    hold?.();
    hold = null;
  };
}
