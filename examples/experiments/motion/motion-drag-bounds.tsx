import { useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop, createPointerTracker, createVelocityTracker } from "@bevelo/runtime";
import { createStage, inertiaSegment } from "@bevelo/motion";
import type { InertiaPolicy, Policy } from "@bevelo/motion";
import type { Experiment } from "../types";

// Drag as a motion primitive, not a drag-and-drop system: the pointer tracker is the
// input, and the card's position is two tracks on a stage. There is no drop target and no
// plan here — that is @bevelo/dnd — only the part every drag starts with: a value that
// follows a pointer under constraints, and a release that keeps its momentum.
//
// The interesting part is the hand-off. A drag writes the tracks with jump() — the pointer
// owns the value, so there is nothing to interpolate — and the release hands them the two
// things only the gesture knows: where the card was let go, and how fast. That is
// `track.launch()`, and it is why this file has no frame job in it: the travel is the
// track's own segment, the curve is passed as the launch's policy (a throw wants inertia,
// the snap back wants a spring), and the card lands on a target the launch was given.
//
// The walls are elastic, not hard: tanh makes the overshoot asymptotic, so pulling past the
// edge still moves the card, just less and less.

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

    /**
     * The throw: hand the release velocity to the tracks and let them travel.
     *
     * This used to be a frame job sampling two inertia segments and jumping the tracks every
     * frame, because a track could not be started from a velocity — jump() is a gesture write
     * and it zeroes the velocity a throw needs. `launch()` is that seam: the value stays where
     * the finger let go, the velocity becomes continuity, and the inertia curve is passed as
     * the launch's policy, because a throw's curve belongs to the gesture while the snap
     * back's belongs to the element.
     *
     * The projection is one engine call to find where inertia comes to rest: the target has to
     * be known when the launch starts, since the track lands exactly on its target.
     */
    const startMomentum = (vx: number, vy: number): void => {
      endMomentum();
      stopWatch?.();
      stopWatch = null;
      live.mode = "momentum";
      setPhase("momentum");
      setRelease("released at " + String(Math.round(Math.hypot(vx, vy))) + " px/s");

      const across = inertiaSegment(momentum(-limits.x, limits.x), {
        from: live.x,
        to: live.x,
        velocity: vx,
      });
      const down = inertiaSegment(momentum(-limits.y, limits.y), {
        from: live.y,
        to: live.y,
        velocity: vy,
      });
      const restX = across.at(across.durationMs).value;
      const restY = down.at(down.durationMs).value;

      xTrack.launch({ velocity: vx, policy: momentum(-limits.x, limits.x), to: restX });
      yTrack.launch({ velocity: vy, policy: momentum(-limits.y, limits.y), to: restY });

      // The tracks land on their targets, so the host adopts them once: "has it settled?" is a
      // track's own answer, and guessing a duration is how a readout ends up lying for a frame.
      const stop = loop.job({
        kind: "compute",
        beat: "commit",
        name: "card:landed",
        run: (): void => {
          if (!xTrack.settled || !yTrack.settled) return;
          stop();
          stopMomentum = null;
          live.x = xTrack.value();
          live.y = yTrack.value();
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

    const speed = createVelocityTracker();
    const tracker = createPointerTracker({
      activation: { distance: 3 },
      onSignal: (signal) => {
        const v = speed(signal);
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
            // Velocity in px/s, kept from the velocity tracker so the release has the flick's speed
            // rather than the last move's delta divided by a frame we did not measure.
            velocity.x = v.x * 1000;
            velocity.y = v.y * 1000;
            live.x = resist(raw.x, -limits.x, limits.x);
            live.y = resist(raw.y, -limits.y, limits.y);
            xTrack.jump(live.x);
            yTrack.jump(live.y);
            stage.request();
            return;
          case "release": {
            velocity.x = v.x * 1000;
            velocity.y = v.y * 1000;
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
      <div data-slot="m-controls">
        <button type="button" data-slot="m-action" onClick={() => controllerRef.current?.snap()}>
          Snap back
        </button>
        <output data-slot="m-phase" aria-live="polite">
          {phase}
        </output>
        <output ref={readoutRef} data-slot="m-readout">
          x 0 · y 0
        </output>
      </div>
      <div ref={boxRef} data-slot="m-box">
        <div ref={cardRef} data-slot="m-card">
          <span data-slot="m-card-kicker">pointer</span>
          <strong data-slot="m-card-title">Throw me</strong>
          <span data-slot="m-card-note">the edges resist, the release keeps its speed</span>
        </div>
      </div>
      <p data-slot="m-note" aria-live="polite">
        {release}
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-drag-bounds",
  group: "motion",
  title: "A card you can throw, inside a box",
  blurb: "Pointer tracking feeds tracks inside elastic walls; letting go hands the flick's velocity to track.launch, which travels on the inertia curve and lands where it projects to rest.",
  tryThis: [
    "Drag the card past an edge and feel the resistance",
    "Fling it and let go: it decays and bounces off the walls",
    "Press Snap back mid-throw",
  ],
  uses: ["createPointerTracker", "createStage", "track.launch", "inertiaSegment", "stage.derived"],
  Component: Demo,
};
