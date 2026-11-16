import { useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop, createPointerTracker } from "@ui-kit/runtime";
import { createStage, inertiaSegment } from "@ui-kit/motion";
import type { InertiaPolicy, Policy } from "@ui-kit/motion";
import type { Experiment } from "../types";

// Drag as a motion primitive, not a drag-and-drop system: the pointer tracker is the
// input, and the card's position is two tracks on a stage. There is no drop target and no
// plan here — that is @ui-kit/dnd — only the part every drag starts with: a value that
// follows a pointer under constraints, and a release that keeps its momentum.
//
// Two honest notes, because they are the awkward part:
// 1. A track cannot be launched with a velocity: jump() is a gesture write and it zeroes
//    the velocity, and a track's velocity is its own continuity. So the throw is sampled
//    from an inertiaSegment in a frame job and jumped in, while the snap back is a plain
//    spring on the same track.
// 2. The walls are elastic, not hard: tanh makes the overshoot asymptotic, so pulling past
//    the edge still moves the card, just less and less.

type Phase = "rest" | "drag" | "momentum" | "snap" | "edge";

/** Room between the card and the box's edge, in px. */
const INSET = 16;
/** How much of an overshoot the elastic edge lets through, in px. */
const ELASTIC = 92;

const SPRING: Policy = { type: "spring", stiffness: 420, damping: 34 };

/** A wall the value approaches but never reaches, so the edge reads as tension. */
function resist(value: number, min: number, max: number): number {
  if (value > max) return max + Math.tanh((value - max) / ELASTIC) * ELASTIC;
  if (value < min) return min - Math.tanh((min - value) / ELASTIC) * ELASTIC;
  return value;
}

/** A released value with momentum: the bounds are the walls it is allowed to bounce off. */
function momentum(min: number, max: number): InertiaPolicy {
  return { type: "inertia", min, max, power: 0.9, timeConstant: 520 };
}

interface Controller {
  readonly snap: () => void;
}

function Demo(): JSX.Element {
  const [phase, setPhase] = useState<Phase>("rest");
  const [release, setRelease] = useState("drag the card, then let go");
  const readoutRef = useRef<HTMLOutputElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<Controller | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    const card = cardRef.current;
    const readout = readoutRef.current;
    if (box === null || card === null) return;

    const loop = createFrameLoop();
    const stage = createStage(card, { frame: loop, name: "card" });

    // Where the card *wants* to be. Drag and momentum write it; a spring to a target
    // ("spring" mode) does not: the intent becomes the target, which is what lets the
    // track travel there on its own policy from wherever the card is.
    const live = { mode: "rest" as "rest" | "drag" | "momentum" | "spring", x: 0, y: 0, targetX: 0, targetY: 0 };
    const xTrack = stage.track({
      name: "x",
      role: "transform",
      policy: SPRING,
      intent: () => (live.mode === "spring" ? live.targetX : live.x),
    });
    const yTrack = stage.track({
      name: "y",
      role: "transform",
      policy: SPRING,
      intent: () => (live.mode === "spring" ? live.targetY : live.y),
    });
    // A derived track is evaluated after its inputs in the same pass: the tilt is not a
    // second source of truth, it is a reading of x.
    stage.derived("rotate", ["x"], (values) => {
      const x = values["x"] ?? 0;
      return Math.max(-9, Math.min(9, x / 26));
    });

    const limits = { x: 0, y: 0 };
    const raw = { x: 0, y: 0 };
    const velocity = { x: 0, y: 0 };
    let stopMomentum: (() => void) | null = null;
    let stopWatch: (() => void) | null = null;

    const measureLimits = (): void => {
      // Measured once per gesture, not per frame: offsetWidth is the layout size, so the
      // card's own tilt and offset cannot shrink the room it is allowed to travel.
      limits.x = Math.max(0, (box.clientWidth - card.offsetWidth) / 2 - INSET);
      limits.y = Math.max(0, (box.clientHeight - card.offsetHeight) / 2 - INSET);
    };

    const endMomentum = (): void => {
      stopMomentum?.();
      stopMomentum = null;
    };

    const startMomentum = (vx: number, vy: number): void => {
      endMomentum();
      stopWatch?.();
      stopWatch = null;
      const fromX = live.x;
      const fromY = live.y;
      // The segment is the engine's: an exponential decay with a bounce at each wall. The
      // job exists only because a track cannot be started from a velocity (note 1 above).
      const across = inertiaSegment(momentum(-limits.x, limits.x), { from: fromX, to: fromX, velocity: vx });
      const down = inertiaSegment(momentum(-limits.y, limits.y), { from: fromY, to: fromY, velocity: vy });
      const startedAt = loop.scheduler.now();
      live.mode = "momentum";
      setPhase("momentum");
      setRelease("released at " + String(Math.round(Math.hypot(vx, vy))) + " px/s");
      const durationMs = Math.max(across.durationMs, down.durationMs);
      const stop = loop.job({
        kind: "compute",
        beat: "sample",
        name: "card:momentum",
        run: (now: number): void => {
          const elapsed = now - startedAt;
          const nextX = across.at(elapsed).value;
          const nextY = down.at(elapsed).value;
          live.x = nextX;
          live.y = nextY;
          xTrack.jump(nextX);
          yTrack.jump(nextY);
          stage.request();
          if (elapsed < durationMs) return;
          stop();
          stopMomentum = null;
          live.mode = "rest";
          setPhase("rest");
        },
      });
      stopMomentum = (): void => {
        stop();
        live.mode = "rest";
      };
    };

    /**
     * Travels the card to (toX, toY) on the tracks' own spring. That is the "snap back"
     * and also what the elastic edge does on release: the wall is a constraint, not a
     * separate animation, so pulling past it and letting go simply springs back.
     */
    const springTo = (toX: number, toY: number, label: Phase): void => {
      endMomentum();
      stopWatch?.();
      live.mode = "spring";
      live.targetX = toX;
      live.targetY = toY;
      setPhase(label);
      stage.request();
      // "Has it settled?" is a track's own answer, so the host watches for it on the frame
      // loop instead of guessing a duration.
      const stop = loop.job({
        kind: "compute",
        beat: "commit",
        name: "card:settle",
        run: (): void => {
          if (!xTrack.settled || !yTrack.settled) return;
          stop();
          stopWatch = null;
          live.mode = "rest";
          live.x = toX;
          live.y = toY;
          setPhase("rest");
        },
      });
      stopWatch = (): void => stop();
    };

    const snap = (): void => springTo(0, 0, "snap");

    const tracker = createPointerTracker({
      activation: { distance: 3 },
      onSignal: (signal) => {
        switch (signal.phase) {
          case "press":
            return;
          case "activate":
            measureLimits();
            endMomentum();
            stopWatch?.();
            raw.x = live.x;
            raw.y = live.y;
            velocity.x = 0;
            velocity.y = 0;
            live.mode = "drag";
            setPhase("drag");
            return;
          case "move":
            raw.x += signal.dx;
            raw.y += signal.dy;
            // Velocity in px/s, kept from the tracker so the release has the flick's speed
            // rather than the last move's delta divided by a frame we did not measure.
            velocity.x = signal.vx * 1000;
            velocity.y = signal.vy * 1000;
            live.x = resist(raw.x, -limits.x, limits.x);
            live.y = resist(raw.y, -limits.y, limits.y);
            xTrack.jump(live.x);
            yTrack.jump(live.y);
            stage.request();
            return;
          case "release": {
            velocity.x = signal.vx * 1000;
            velocity.y = signal.vy * 1000;
            const insideX = Math.max(-limits.x, Math.min(limits.x, live.x));
            const insideY = Math.max(-limits.y, Math.min(limits.y, live.y));
            // Released while the elastic edge was holding it: there is no momentum story
            // past the wall, there is a spring back to it. Without this the card would stay
            // parked outside the box until the Snap back button.
            if (insideX !== live.x || insideY !== live.y) {
              springTo(insideX, insideY, "edge");
              return;
            }
            startMomentum(velocity.x, velocity.y);
            return;
          }
          case "cancel":
            snap();
        }
      },
    });
    const detach = tracker.attach(card);

    // The readout is a write-beat job, not a React render: sixty renders a second is the
    // cost the engine exists to avoid, and a number on screen is a write like any other.
    const stopReadout = loop.job({
      kind: "write",
      beat: "write",
      name: "card:readout",
      run: (): void => {
        if (readout === null) return;
        const text = "x " + String(Math.round(live.x)) + " · y " + String(Math.round(live.y));
        if (readout.textContent !== text) readout.textContent = text;
      },
    });

    controllerRef.current = { snap };
    return () => {
      controllerRef.current = null;
      stopWatch?.();
      endMomentum();
      detach();
      tracker.dispose();
      stopReadout();
      stage.dispose();
      loop.dispose();
    };
  }, []);

  return (
    <div data-example="motion-drag-bounds">
      <div data-slot="controls">
        <button type="button" data-slot="action" onClick={() => controllerRef.current?.snap()}>
          Snap back
        </button>
        <output data-slot="phase" aria-live="polite">
          {phase}
        </output>
        <output ref={readoutRef} data-slot="readout">
          x 0 · y 0
        </output>
      </div>
      <div ref={boxRef} data-slot="box">
        <div ref={cardRef} data-slot="card">
          <span data-slot="card-kicker">pointer</span>
          <strong data-slot="card-title">Throw me</strong>
          <span data-slot="card-note">the edges resist, the release keeps its speed</span>
        </div>
      </div>
      <p data-slot="note" aria-live="polite">
        {release}
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-drag-bounds",
  group: "motion",
  title: "A card you can throw, inside a box",
  blurb: "Pointer tracking feeds tracks inside elastic walls; letting go hands the flick's velocity to an inertia segment.",
  tryThis: [
    "Drag the card past an edge and feel the resistance",
    "Fling it and let go: it decays and bounces off the walls",
    "Press Snap back mid-throw",
  ],
  uses: ["createPointerTracker", "createStage", "inertiaSegment", "stage.derived"],
  Component: Demo,
};
