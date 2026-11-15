# dnd.gestures — recognising what a pointer did

`motion.gesture` is the last absent capability. It was recorded as belonging to the dnd
sensors, and that is half true: the sensors reduce pointer *drags*; nothing reduces a pointer
*gesture*. This batch adds the recogniser, and the registry entry moves from absent to adapted
with the note saying where it lives.

## Files
- packages/dnd/src/gestures.ts
- packages/dnd/test/gestures.test.ts  (>= 20 tests)

Read src/sensors.ts and src/clock.ts first; the recogniser takes timestamps from the caller
(it never reads a clock), exactly like the sensors.

## Contract (the components in this batch are written against this, so keep it)

    export type GestureKind = "tap" | "long-press" | "swipe" | "drag" | "pinch";
    export type SwipeDirection = "left" | "right" | "up" | "down";

    export interface GestureEvent {
      type: "down" | "move" | "up" | "cancel";
      pointerId: number;
      x: number; y: number;
      /** Milliseconds, from the host's clock. */
      time: number;
      /** How many pointers are currently down (2 means a pinch is possible). */
      pointers?: number;
    }

    export interface GestureResult {
      kind: GestureKind;
      start: { x: number; y: number };
      end: { x: number; y: number };
      delta: { x: number; y: number };
      distance: number;
      direction?: SwipeDirection;
      velocity: { x: number; y: number };
      scale?: number;
      durationMs: number;
    }

    export interface GestureOptions {
      /** A press shorter than this that does not move is a tap. Default 300. */
      longPressMs?: number;
      /** Distance a press may move and still be a tap. Default 8. */
      tapSlop?: number;
      /** Distance that makes a move a swipe/drag rather than a tap. Default 24. */
      swipeDistance?: number;
      /** Velocity (px/ms) that makes it a swipe even under swipeDistance. Default 0.5. */
      swipeVelocity?: number;
      /** Only report swipes whose direction is allowed. Default all four. */
      axes?: readonly SwipeDirection[];
    }

    export function createGestureRecognizer(options?: GestureOptions): {
      /** Returns a result when a gesture settles, undefined while it is still running. */
      handle(event: GestureEvent): GestureResult | undefined;
      /** True while a pointer is down. */
      active(): boolean;
      reset(): void;
    }

    /** Recognises a whole event list at once (the seam the tests and a replay use). */
    export function recognize(events: readonly GestureEvent[], options?: GestureOptions): readonly GestureResult[];

## Semantics (decide them, then pin them)
- **tap**: down then up within `longPressMs`, no move beyond `tapSlop`. Reported on up.
- **long-press**: still down (or released) after `longPressMs` without movement beyond
  `tapSlop`. Reported once, on the first event after the threshold (move or up).
- **swipe**: on up, moved beyond `swipeDistance` or with velocity above `swipeVelocity`;
  direction from the dominant axis; filtered by `axes` (a filtered-out swipe reports
  nothing).
- **drag**: exceeded `tapSlop` but neither swipe threshold; reported on up.
- **pinch**: two pointers; `scale` is the ratio of current distance to the initial distance
  between them; reported on up. A second pointer joining cancels a pending tap.
- **cancel**: a cancel event clears the gesture and reports nothing.

## Tests
Every kind above, the boundaries (exactly at the slop/threshold), velocity-driven swipes,
`axes` filtering, a second pointer cancelling a tap, cancel reporting nothing, active()/reset(),
and `recognize` over a replayed list matching the incremental results.

Write ONLY the files listed. Never edit package.json, src/index.ts, capabilities.json or other
packages. No dependencies. A hanging test is your bug. No console/process output.
Report: files, tests, decisions, deviations.