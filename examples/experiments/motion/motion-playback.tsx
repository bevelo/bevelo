import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import {
  animate,
  createScheduler,
  easeInOut,
  easeOutBack,
  linear,
  springSegment,
} from "@ui-kit/motion";
import type { Animation, Driver, Easing, SpringPolicy } from "@ui-kit/motion";
import type { Experiment } from "../types";

// Motion's animate() controls, exercised on one card: pause freezes the
// integration, play resumes it, reverse negates the rate, speed scales it, and
// time jumps render synchronously so the scrubber works even while paused.
//
// The card is written imperatively — onUpdate owns the transform — because
// animate() is the imperative API; nothing here goes through a Stage.

const TRAVEL_FALLBACK = 320;
const EASE_MS = 1400;
const SPRING_POLICY: SpringPolicy = { type: "spring", stiffness: 170, damping: 26, mass: 1 };

type Shape = "linear" | "inout" | "back" | "spring";

const SHAPES: ReadonlyArray<{ id: Shape; label: string; easing?: Easing }> = [
  { id: "linear", label: "linear", easing: linear },
  { id: "inout", label: "ease in-out", easing: easeInOut },
  { id: "back", label: "ease out back", easing: easeOutBack },
];

function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Demo(): JSX.Element {
  const [shape, setShape] = useState<Shape>("inout");
  const [phase, setPhase] = useState<"playing" | "paused" | "done">("playing");
  const [speed, setSpeed] = useState(1);
  const [direction, setDirection] = useState(1);
  const [note, setNote] = useState("the loop integrates frame deltas into one elapsed clock");

  const cardRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrubRef = useRef<HTMLInputElement | null>(null);
  const timeOutRef = useRef<HTMLOutputElement | null>(null);
  const progressOutRef = useRef<HTMLOutputElement | null>(null);
  const animRef = useRef<Animation | null>(null);
  const driverRef = useRef<Driver | null>(null);
  const speedRef = useRef(1);
  const durRef = useRef(EASE_MS);
  const scrubbingRef = useRef(false);
  const aliveRef = useRef(true);

  const springMs = useMemo(
    () => springSegment(SPRING_POLICY, { from: 0, to: 1, velocity: 0 }).durationMs,
    [],
  );
  const durationMs = shape === "spring" ? springMs : EASE_MS;

  /** Where the card can travel: track width minus the card and its margins. */
  const travel = (): number => {
    const track = trackRef.current;
    const card = cardRef.current;
    if (track === null || card === null) return TRAVEL_FALLBACK;
    return Math.max(80, track.clientWidth - card.offsetWidth - 28);
  };

  const writeValue = (value: number): void => {
    const card = cardRef.current;
    if (card !== null) card.style.transform = "translate3d(" + String(Math.round(value)) + "px, 0, 0)";
  };

  const syncReadout = (progress: number): void => {
    const timeOut = timeOutRef.current;
    const progressOut = progressOutRef.current;
    const scrub = scrubRef.current;
    const span = durRef.current;
    const ms = Math.round(progress * span);
    if (timeOut !== null) timeOut.textContent = String(ms) + " / " + String(Math.round(span)) + " ms";
    if (progressOut !== null) progressOut.textContent = Math.round(progress * 100) + " %";
    if (scrub !== null && !scrubbingRef.current) scrub.value = String(ms);
  };

  /**
   * (Re)starts the motion from `from` to `to` with the given shape and speed.
   * The shape is a parameter, not state: pickShape calls setShape and spawn in
   * the same tick, and a spawn reading render-state `shape` would still see the
   * previous one.
   */
  const spawn = (nextShape: Shape = shape): Animation | null => {
    const driver = driverRef.current;
    if (driver === null) return null;
    animRef.current?.stop();
    const to = travel();
    const span = nextShape === "spring" ? springMs : EASE_MS;
    durRef.current = span;
    const base = {
      from: 0,
      to,
      driver,
      onUpdate: (value: number, progress: number) => {
        writeValue(value);
        syncReadout(progress);
      },
      onComplete: () => {
        if (!aliveRef.current) return;
        setPhase("done");
        setDirection(Math.sign(animRef.current?.speed ?? 1) || 1);
        setNote("finished — reverse replays it backwards, play replays it forwards");
      },
    };
    const shapeDef = SHAPES.find((entry) => entry.id === nextShape);
    const animation =
      nextShape === "spring"
        ? animate({ ...base, spring: { stiffness: 170, damping: 26, mass: 1 } })
        : animate({ ...base, easing: shapeDef?.easing ?? easeInOut, durationMs: EASE_MS });
    animation.speed = speedRef.current;
    animRef.current = animation;
    setPhase("playing");
    setDirection(Math.sign(animation.speed) || 1);
    syncReadout(0);
    return animation;
  };

  useEffect(() => {
    aliveRef.current = true;
    driverRef.current = { scheduler: createScheduler(), reducedMotion: prefersReducedMotion };
    const animation = spawn();
    const onResize = (): void => {
      // A live motion keeps its baked target; only a finished one re-measures.
      if (animation !== null && animation.done) spawn();
    };
    window.addEventListener("resize", onResize);
    return () => {
      aliveRef.current = false;
      window.removeEventListener("resize", onResize);
      animRef.current?.stop();
      animRef.current = null;
      driverRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const primary = (): void => {
    const animation = animRef.current;
    if (animation === null) return;
    if (animation.done) {
      spawn();
      return;
    }
    // pause() and play() are the same button: the phase tells which one it is.
    if (phase === "paused") {
      animation.play();
      setPhase("playing");
    } else {
      animation.pause();
      setPhase("paused");
    }
  };

  const reverse = (): void => {
    let animation = animRef.current;
    if (animation === null) return;
    if (animation.done) {
      // A finished motion does not resurrect: rebuild it, park it at the end
      // (the time setter renders that synchronously), then run it backwards.
      animation = spawn();
      if (animation === null) return;
      animation.time = durRef.current;
    }
    animation.reverse();
    if (animation.done) {
      // Reversed from rest at the start boundary: it completes immediately.
      return;
    }
    setDirection(Math.sign(animation.speed) || -1);
    setNote("rate negated — the same elapsed clock now integrates backwards");
  };

  const restart = (): void => {
    spawn();
    setNote("a fresh motion: elapsed restarts at zero, rate and shape kept");
  };

  const changeSpeed = (value: number): void => {
    speedRef.current = value;
    setSpeed(value);
    const animation = animRef.current;
    if (animation !== null && !animation.done) {
      animation.speed = value;
      setDirection(Math.sign(value) || 0);
      setNote(value === 0 ? "speed 0 freezes the integration; the frame loop stays alive" : "rate scaled — dt multiplies by " + String(value));
    }
  };

  const seek = (ms: number): void => {
    let animation = animRef.current;
    if (animation === null) return;
    if (animation.done) {
      // Scrubbing a finished motion rebuilds it paused at the asked-for time.
      animation = spawn();
      if (animation === null) return;
      animation.pause();
      setPhase("paused");
    }
    animation.time = ms;
    setDirection(Math.sign(animation.speed) || 0);
  };

  const pickShape = (next: Shape): void => {
    setShape(next);
    spawn(next);
    setNote("shape swapped — the motion restarts under the new sampler");
  };

  return (
    <div data-example="motion-playback">
      <div data-slot="m-lab">
        <div data-slot="m-track" ref={trackRef}>
          <div ref={cardRef} data-slot="m-card">
            <span data-slot="m-card-title">playback</span>
            <output ref={timeOutRef} data-slot="m-position">
              0 / {Math.round(durationMs)} ms
            </output>
            <output ref={progressOutRef} data-slot="m-progress">
              0 %
            </output>
          </div>
        </div>
        <div data-slot="m-panel">
          <div data-slot="m-segmented" role="group" aria-label="Motion shape">
            {SHAPES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                data-slot="m-segment"
                aria-pressed={shape === entry.id}
                onClick={() => pickShape(entry.id)}
              >
                {entry.label}
              </button>
            ))}
            <button
              type="button"
              data-slot="m-segment"
              aria-pressed={shape === "spring"}
              onClick={() => pickShape("spring")}
            >
              spring
            </button>
          </div>
          <label data-slot="m-control">
            <span data-slot="m-control-label">
              speed <output>{speed}×</output>
            </span>
            <input
              type="range"
              min={0}
              max={3}
              step={0.25}
              value={speed}
              onChange={(event) => changeSpeed(Number(event.currentTarget.value))}
            />
          </label>
          <label data-slot="m-control">
            <span data-slot="m-control-label">time</span>
            <input
              ref={scrubRef}
              type="range"
              min={0}
              max={Math.round(durationMs)}
              step={16}
              defaultValue={0}
              onPointerDown={() => {
                scrubbingRef.current = true;
              }}
              onPointerUp={() => {
                scrubbingRef.current = false;
              }}
              onChange={(event) => seek(Number(event.currentTarget.value))}
            />
          </label>
          <div data-slot="m-actions">
            <button type="button" data-slot="m-action" onClick={primary}>
              {phase === "paused" ? "Play" : phase === "done" ? "Replay" : "Pause"}
            </button>
            <button type="button" data-slot="m-action" onClick={reverse}>
              Reverse
            </button>
            <button type="button" data-slot="m-action" onClick={restart}>
              Restart
            </button>
          </div>
        </div>
      </div>
      <dl data-slot="m-readout">
        <div data-slot="m-stat">
          <dt>state</dt>
          <dd>{phase}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>direction</dt>
          <dd>{direction > 0 ? "forward →" : direction < 0 ? "reverse ←" : "frozen ·"}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>duration</dt>
          <dd>{Math.round(durationMs)} ms</dd>
        </div>
        <div data-slot="m-stat">
          <dt>shape</dt>
          <dd>{shape}</dd>
        </div>
      </dl>
      <p data-slot="m-note">{note}</p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-playback",
  group: "motion",
  title: "Playback controls on animate()",
  blurb: "Pause, play, reverse, speed and a time scrubber on one imperative motion — the controls Motion's animate() returns, on the same elapsed-clock model.",
  tryThis: [
    "Pause mid-flight, scrub the time slider, then play — it resumes from the jumped position",
    "Reverse while it travels, then reverse again to flip back",
    "Set speed to 0 to freeze the loop, or 2 to halve the travel time",
    "Let it finish, then scrub: the motion rebuilds paused at the asked-for time",
  ],
  uses: ["animate", "createScheduler", "springSegment"],
  Component: Demo,
};
