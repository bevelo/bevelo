import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import { createFrameLoop } from "@ui-kit/runtime";
import type { FrameLoop } from "@ui-kit/runtime";
import { createStage, createWaapiDriver, springSegment } from "@ui-kit/motion";
import type { Segment, SpringPolicy, Stage, Track, WaapiDriver, WaapiRun } from "@ui-kit/motion";
import type { Experiment } from "../types";

// The same segment, two samplers. In JS mode a stage samples segment.at() once per frame;
// in WAAPI mode the segment is handed to element.animate() with a generated linear()
// easing, and the frame loop sleeps while the compositor runs it. The readout compares the
// solver's own settling time with what the run actually took.
//
// The awkward part is stated in the demo: a track's policy is resolved once, at
// registration, so changing stiffness/damping/mass means a *new* track — and a new track
// needs a new stage. That is why a throw builds a stage instead of retuning one.

const TRAVEL = 260;

function policyFor(stiffness: number, damping: number, mass: number): SpringPolicy {
  return { type: "spring", stiffness, damping, mass };
}

/** How far past the target the curve gets, in px: the number that makes a spring feel alive. */
function peakOvershoot(segment: Segment, from: number, to: number): number {
  const steps = 160;
  let peak = 0;
  for (let index = 0; index <= steps; index += 1) {
    const value = segment.at((index / steps) * segment.durationMs).value;
    peak = Math.max(peak, (value - to) * Math.sign(to - from));
  }
  return Math.max(0, peak);
}

interface Prediction {
  readonly settleMs: number;
  readonly overshoot: number;
}

function Demo(): JSX.Element {
  const [stiffness, setStiffness] = useState(280);
  const [damping, setDamping] = useState(22);
  const [mass, setMass] = useState(1);
  const [mode, setMode] = useState<"js" | "waapi">("js");
  const [phase, setPhase] = useState<"idle" | "travelling" | "landed">("idle");
  const [measured, setMeasured] = useState<string>("no run yet");
  const [driverNote, setDriverNote] = useState("the engine samples the segment every frame");

  const cardRef = useRef<HTMLDivElement | null>(null);
  const positionOutRef = useRef<HTMLOutputElement | null>(null);
  const loopRef = useRef<FrameLoop | null>(null);
  const driverRef = useRef<WaapiDriver | null>(null);
  const stageRef = useRef<Stage | null>(null);
  const trackRef = useRef<Track | null>(null);
  const runRef = useRef<WaapiRun | null>(null);
  const watchRef = useRef<(() => void) | null>(null);
  const aliveRef = useRef(true);
  const positionRef = useRef(0);

  const preview: Prediction = useMemo(() => {
    const segment = springSegment(policyFor(stiffness, damping, mass), { from: 0, to: TRAVEL, velocity: 0 });
    return { settleMs: Math.round(segment.durationMs), overshoot: peakOvershoot(segment, 0, TRAVEL) };
  }, [stiffness, damping, mass]);

  useEffect(() => {
    const loop = createFrameLoop();
    loopRef.current = loop;
    driverRef.current = createWaapiDriver();
    // The live number is a write-beat job: the engine's own frame, not a React render.
    const stopLive = loop.job({
      kind: "write",
      beat: "write",
      name: "lab:position",
      run: (): void => {
        const output = positionOutRef.current;
        const track = trackRef.current;
        if (output === null || track === null) return;
        const text = String(Math.round(track.value())) + " px";
        if (output.textContent !== text) output.textContent = text;
      },
    });
    return () => {
      aliveRef.current = false;
      stopLive();
      watchRef.current?.();
      watchRef.current = null;
      runRef.current?.cancel();
      runRef.current = null;
      stageRef.current?.dispose();
      stageRef.current = null;
      trackRef.current = null;
      driverRef.current = null;
      loopRef.current = null;
      loop.dispose();
    };
  }, []);

  const disposeStage = (): void => {
    stageRef.current?.dispose();
    stageRef.current = null;
    trackRef.current = null;
  };

  /** Where the card is, from whichever sampler currently owns it. */
  const readPosition = (): number => {
    const run = runRef.current;
    if (run !== null) return run.value();
    const track = trackRef.current;
    return track === null ? positionRef.current : track.value();
  };

  const settle = (to: number, startedAt: number, how: string): void => {
    if (!aliveRef.current) return;
    positionRef.current = to;
    setPhase("landed");
    setMeasured(how + ", " + String(Math.round(loopRef.current?.scheduler.now() ?? 0) - startedAt) + " ms measured");
    const output = positionOutRef.current;
    if (output !== null) output.textContent = String(Math.round(to)) + " px";
  };

  /**
   * The JS path: a fresh stage per throw, because a track resolves its policy once. The
   * track is born at "from" and then pointed at "to", so it travels instead of appearing.
   * This is also the answer when the driver demotes, which is why it is a function.
   */
  const startSampler = (
    card: HTMLDivElement,
    loop: FrameLoop,
    from: number,
    to: number,
    startedAt: number,
    note: string,
  ): void => {
    disposeStage();
    const stage = createStage(card, { frame: loop, name: "lab" });
    let target = from;
    const track = stage.track({ name: "x", intent: () => target, policy: policyFor(stiffness, damping, mass) });
    stageRef.current = stage;
    trackRef.current = track;
    // Put the current value in inline style *before* releasing a WAAPI run's forwards fill:
    // cancel() hands the lane back to whatever the writer last wrote, which may be several
    // runs old. flush() is the public way to write one frame now, out of band.
    stage.flush();
    runRef.current?.cancel();
    runRef.current = null;
    target = to;
    stage.request();
    setDriverNote(note);
    const stopWatch = loop.job({
      kind: "compute",
      beat: "commit",
      name: "lab:settle",
      run: (): void => {
        if (!track.settled) return;
        stopWatch();
        watchRef.current = null;
        settle(to, startedAt, "js");
      },
    });
    watchRef.current = stopWatch;
  };

  /**
   * One throw. The card alternates sides, so a second press goes back; pressing it again
   * mid-flight starts from where the card is now, because both samplers expose their
   * current value.
   */
  const throwCard = (): void => {
    const loop = loopRef.current;
    const card = cardRef.current;
    const driver = driverRef.current;
    if (loop === null || card === null || driver === null) return;

    const from = readPosition();
    const to = from > TRAVEL / 2 ? 0 : TRAVEL;
    const segment = springSegment(policyFor(stiffness, damping, mass), { from, to, velocity: 0 });
    const startedAt = loop.scheduler.now();
    // A watch from the previous throw would see its disposed track as settled and report a
    // landing that never happened; every throw starts by retiring the last watch.
    watchRef.current?.();
    watchRef.current = null;
    setPhase("travelling");
    setMeasured("travelling…");

    if (mode === "waapi") {
      // The browser owns the transform for the duration, so no stage may write it. A
      // stage disposed mid-flight leaves its last value inline, which is the value the
      // animation starts from.
      disposeStage();
      runRef.current?.cancel();
      const run = driver.play(card, {
        property: "x",
        from,
        to,
        segment,
        frame: loop,
        // A completed run keeps its forwards fill until the host cancels it; the host owns
        // the lane for exactly as long as this run does.
      });
      runRef.current = run;
      if (run.kind === "js") {
        // A demoted run samples its segment but writes nothing: the driver's contract is
        // that the caller's own JS path is the answer. This lab's JS path is a stage, so
        // the same travel is handed to it — and the readout says the browser refused.
        run.cancel();
        runRef.current = null;
        startSampler(card, loop, from, to, startedAt, "JS fallback: " + (run.reason ?? "no reason"));
        return;
      }
      setDriverNote("the browser owns this segment");
      void run.finished.then(() => settle(to, startedAt, "waapi"));
      return;
    }

    startSampler(card, loop, from, to, startedAt, "the engine samples segment.at() every frame");
  };

  const switchMode = (next: "js" | "waapi"): void => {
    // Switching while a run is in flight would hand the lane over mid-segment; the lab is
    // about comparing the two, so it compares them one run at a time.
    if (phase === "travelling" || next === mode) return;
    setMode(next);
    setDriverNote(next === "waapi" ? "the browser will own the next segment" : "the engine will sample the next segment");
  };

  return (
    <div data-example="motion-spring-lab">
      <div data-slot="m-lab">
        <div data-slot="m-track">
          <div ref={cardRef} data-slot="m-card">
            <span data-slot="m-card-title">spring</span>
            <output ref={positionOutRef} data-slot="m-position">
              0 px
            </output>
          </div>
        </div>
        <div data-slot="m-panel">
          <label data-slot="m-control">
            <span data-slot="m-control-label">
              stiffness <output>{stiffness}</output>
            </span>
            <input
              type="range"
              min={20}
              max={900}
              step={10}
              value={stiffness}
              onChange={(event) => setStiffness(Number(event.currentTarget.value))}
            />
          </label>
          <label data-slot="m-control">
            <span data-slot="m-control-label">
              damping <output>{damping}</output>
            </span>
            <input
              type="range"
              min={2}
              max={80}
              step={1}
              value={damping}
              onChange={(event) => setDamping(Number(event.currentTarget.value))}
            />
          </label>
          <label data-slot="m-control">
            <span data-slot="m-control-label">
              mass <output>{mass.toFixed(1)}</output>
            </span>
            <input
              type="range"
              min={0.2}
              max={4}
              step={0.1}
              value={mass}
              onChange={(event) => setMass(Number(event.currentTarget.value))}
            />
          </label>
          <div data-slot="m-actions">
            <button type="button" data-slot="m-action" onClick={throwCard}>
              Throw
            </button>
            <div data-slot="m-segmented" role="group" aria-label="Sampler">
              <button
                type="button"
                data-slot="m-segment"
                aria-pressed={mode === "js"}
                onClick={() => switchMode("js")}
                disabled={phase === "travelling"}
              >
                JS sampler
              </button>
              <button
                type="button"
                data-slot="m-segment"
                aria-pressed={mode === "waapi"}
                onClick={() => switchMode("waapi")}
                disabled={phase === "travelling"}
              >
                WAAPI
              </button>
            </div>
          </div>
        </div>
      </div>
      <dl data-slot="m-readout">
        <div data-slot="m-stat">
          <dt>settling time</dt>
          <dd>{preview.settleMs} ms</dd>
        </div>
        <div data-slot="m-stat">
          <dt>peak overshoot</dt>
          <dd>{preview.overshoot.toFixed(1)} px</dd>
        </div>
        <div data-slot="m-stat">
          <dt>last run</dt>
          <dd>{measured}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>sampler</dt>
          <dd>{mode === "waapi" ? "WAAPI" : "JS"}</dd>
        </div>
      </dl>
      <p data-slot="m-note">{driverNote}</p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-spring-lab",
  group: "motion",
  title: "Spring, with the numbers showing",
  blurb: "Three sliders change the curve; the readout shows the solver's settling time, the overshoot, and what the run actually took.",
  tryThis: [
    "Throw the card, then throw it again mid-flight",
    "Lower the damping until the card overshoots visibly",
    "Wait for it to land, switch to WAAPI, and throw again",
  ],
  uses: ["springSegment", "createWaapiDriver", "createStage", "createFrameLoop"],
  Component: Demo,
};
