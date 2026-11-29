// Motion for a dragged card: it lifts, swings with the hand that holds it, and is
// thrown into its slot on release.
//
// The animator knows nothing about boards, collision or order. It is handed three
// facts by whoever owns the drag: pointer samples (for velocity), the offset the card
// should sit at, and whether it is still held or settling. Everything it writes goes
// through one stage on the element, so nothing else may write that element's
// transform while it is attached.
//
// @experimental — the shape may change in any minor release.

import { springFromDuration } from "../spring";
import { springSegment } from "../pure/segment";
import type { SpringPolicy } from "../pure/types";
import { createStage } from "./stage";
import type { Track } from "./types";
import { segmentCssEasing } from "./waapi";

export type DragFeel = "gentle" | "playful" | "snappy";

export interface DragMotionFrame {
  /** Where the card should sit, relative to where it was lifted. */
  readonly offset: { readonly x: number; readonly y: number };
  readonly phase: "dragging" | "settling";
  readonly input: "pointer" | "keyboard" | undefined;
}

export interface DragMotionAttachOptions {
  /** The point the card was grabbed at, relative to its top-left corner; the card swings around it. */
  readonly grab?: { readonly x: number; readonly y: number };
  readonly reducedMotion?: () => boolean;
  /** Called once when the card has landed after a drop, so the drag can end. */
  readonly onLanded?: () => void;
}

export interface DragMotionAnimator {
  /** A pointer sample in client pixels and the event's own time stamp. */
  pointer(x: number, y: number, atMs: number): void;
  update(frame: DragMotionFrame): void;
  dispose(): void;
}

export interface DragMotion {
  /** A CSS easing for the rows that move aside, sampled from the same family of spring. */
  readonly gapEasing: string;
  readonly gapDurationMs: number;
  /** The longest a landing may take before the drag is ended anyway. */
  readonly settleDurationMs: number;
  attach(element: HTMLElement, options?: DragMotionAttachOptions): DragMotionAnimator;
}

export interface DragMotionOptions {
  readonly feel?: DragFeel;
  /** False leaves the card's shadow to the host's CSS. */
  readonly shadow?: boolean;
}

interface Feel {
  /** Scale while held. */
  readonly lift: number;
  /** Degrees of tilt per pixel per second of horizontal speed. */
  readonly tilt: number;
  readonly maxTilt: number;
  /** How a keyboard-moved card travels between slots. */
  readonly follow: { readonly stiffness: number; readonly damping: number };
  readonly landMs: number;
  readonly landBounce: number;
  readonly gapMs: number;
  readonly gapBounce: number;
}

const FEELS: Readonly<Record<DragFeel, Feel>> = {
  gentle: {
    lift: 1.02,
    tilt: 0.006,
    maxTilt: 4,
    follow: { stiffness: 260, damping: 30 },
    landMs: 380,
    landBounce: 0.12,
    gapMs: 320,
    gapBounce: 0.08,
  },
  playful: {
    lift: 1.05,
    tilt: 0.016,
    maxTilt: 11,
    follow: { stiffness: 380, damping: 22 },
    landMs: 460,
    landBounce: 0.38,
    gapMs: 380,
    gapBounce: 0.32,
  },
  snappy: {
    lift: 1.03,
    tilt: 0.004,
    maxTilt: 3,
    follow: { stiffness: 900, damping: 60 },
    landMs: 220,
    landBounce: 0,
    gapMs: 170,
    gapBounce: 0,
  },
};

/** Pointer speeds beyond this are noise from a dropped frame, not a throw. */
const MAX_SPEED = 4000;
/** A pointer that has not moved for this long is holding still. */
const STILL_MS = 70;

function clamp(value: number, limit: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-limit, Math.min(limit, value));
}

/** A spring that counts as landed once it is within `rest` of its target, in its own units. */
function spring(durationMs: number, bounce: number, rest: number): SpringPolicy {
  return { type: "spring", ...springFromDuration(durationMs, bounce), restDistance: rest, restVelocity: rest * 10 };
}

function shadowFor(lift: number): string {
  const amount = Math.max(0, Math.min(1.2, lift));
  return "0 " + String(2 + 16 * amount) + "px " + String(6 + 30 * amount) + "px -" + String(4 * amount) +
    "px rgba(15, 23, 42, " + String(0.1 + 0.2 * amount) + ")";
}

/** Creates the motion a board hands its drag copy. */
export function createDragMotion(options: DragMotionOptions = {}): DragMotion {
  const feel = FEELS[options.feel ?? "playful"];
  const gapSpring = spring(feel.gapMs, feel.gapBounce, 0.001);
  const gapEasing = segmentCssEasing(springSegment(gapSpring, { from: 0, to: 1, velocity: 0 }), 0, 1);
  // Positions rest within half a pixel, rotation within a twentieth of a degree.
  const land = spring(feel.landMs, feel.landBounce, 0.5);
  const follow: SpringPolicy = { type: "spring", ...feel.follow, restDistance: 0.5, restVelocity: 5 };

  return {
    gapEasing,
    gapDurationMs: feel.gapMs,
    settleDurationMs: Math.round(feel.landMs * 2.5),
    attach(element, attachOptions = {}) {
      const reduced = attachOptions.reducedMotion ?? (() => false);
      const stage = createStage(element, { reducedMotion: reduced, name: "drag-card" });
      let target = { x: 0, y: 0 };
      let phase: DragMotionFrame["phase"] = "dragging";
      let input: DragMotionFrame["input"];
      let speed = { x: 0, y: 0 };
      let last: { x: number; y: number; at: number } | undefined;
      let still: ReturnType<typeof setTimeout> | undefined;
      let landed = false;
      let disposed = false;

      const grab = attachOptions.grab;
      if (grab !== undefined) {
        stage.track({ name: "originX", intent: () => grab.x, policy: { type: "instant" } });
        stage.track({ name: "originY", intent: () => grab.y, policy: { type: "instant" } });
      }
      const x = stage.track({ name: "x", intent: () => target.x, policy: follow });
      const y = stage.track({ name: "y", intent: () => target.y, policy: follow });
      const held = (): boolean => phase === "dragging";
      // A held card swings with the pointer; one moved by keys leans a little into
      // its own travel. A landing card straightens, so it does not lean at all.
      const lean = (): number => {
        if (!held() || reduced()) return 0;
        if (input === "pointer") return clamp(speed.x * feel.tilt, feel.maxTilt);
        return clamp(x.velocity() * feel.tilt * 0.3, feel.maxTilt);
      };
      const scale = stage.track({ name: "scale", intent: () => (held() && !reduced() ? feel.lift : 1), policy: spring(feel.landMs, feel.landBounce + 0.15, 0.002) });
      const rotate = stage.track({ name: "rotate", intent: lean, policy: { type: "spring", stiffness: 420, damping: 24, restDistance: 0.05, restVelocity: 0.5 } });
      const tracks: Track[] = [x, y, scale, rotate];
      if (options.shadow !== false) {
        tracks.push(stage.track({ name: "lift", write: false, intent: () => (held() ? 1 : 0), policy: spring(feel.landMs, 0.1, 0.01) }));
        stage.derived("boxShadow", ["lift"], (values) => shadowFor(values["lift"] ?? 0));
      }

      const finish = (): void => {
        if (landed || disposed || phase !== "settling") return;
        landed = true;
        attachOptions.onLanded?.();
      };
      // A track reports its last sample before the stage counts it as settled, so
      // landing is read once per frame from the stage instead.
      const view = element.ownerDocument.defaultView;
      let watching: number | undefined;
      const watch = (): void => {
        if (watching !== undefined || view === null) return;
        const check = (): void => {
          watching = undefined;
          if (disposed || landed || phase !== "settling") return;
          if (stage.settled && tracks.every((track) => track.settled)) {
            finish();
            return;
          }
          // The tilt's target is read from another track's velocity, which changes
          // without any intent the stage watches; asking for the frame re-reads it.
          stage.request();
          watching = view.requestAnimationFrame(check);
        };
        watching = view.requestAnimationFrame(check);
      };

      return {
        pointer(px, py, atMs) {
          if (disposed || !Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(atMs)) return;
          if (last !== undefined && atMs > last.at) {
            const dt = atMs - last.at;
            const instant = {
              x: clamp(((px - last.x) / dt) * 1000, MAX_SPEED),
              y: clamp(((py - last.y) / dt) * 1000, MAX_SPEED),
            };
            speed = { x: speed.x * 0.5 + instant.x * 0.5, y: speed.y * 0.5 + instant.y * 0.5 };
          }
          last = { x: px, y: py, at: atMs };
          if (still !== undefined) clearTimeout(still);
          still = setTimeout(() => {
            still = undefined;
            speed = { x: 0, y: 0 };
            stage.request();
          }, STILL_MS);
          stage.request();
        },
        update(frame) {
          if (disposed) return;
          const was = phase;
          phase = frame.phase;
          input = frame.input;
          target = { x: frame.offset.x, y: frame.offset.y };
          if (phase === "dragging" && input === "pointer") {
            x.jump(target.x);
            y.jump(target.y);
            stage.request();
            return;
          }
          if (phase === "settling" && was !== "settling") {
            const thrown = input === "pointer" ? speed : { x: x.velocity(), y: y.velocity() };
            x.launch({ velocity: thrown.x, to: target.x, policy: land });
            y.launch({ velocity: thrown.y, to: target.y, policy: land });
            // The landing: a damped wobble back to upright, and a small squash as it
            // meets the slot, both scaled by how hard the card was thrown.
            const force = Math.min(1, Math.hypot(thrown.x, thrown.y) / 1500);
            rotate.launch({
              to: 0,
              velocity: -rotate.value() * 6,
              policy: { type: "spring", stiffness: 300, damping: 10 + 14 * (1 - feel.landBounce), restDistance: 0.05, restVelocity: 0.5 },
            });
            scale.launch({ to: 1, velocity: -(0.6 + 1.4 * force) * feel.landBounce });
            speed = { x: 0, y: 0 };
            if (reduced()) queueMicrotask(finish);
            else watch();
          }
          stage.request();
        },
        dispose() {
          if (disposed) return;
          disposed = true;
          if (still !== undefined) clearTimeout(still);
          if (watching !== undefined) view?.cancelAnimationFrame(watching);
          stage.dispose();
        },
      };
    },
  };
}
