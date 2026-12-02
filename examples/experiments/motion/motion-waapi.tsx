import { useEffect, useRef, useState, type JSX } from "react";
import { createFrameLoop } from "@bevelo/runtime";
import type { FrameLoop } from "@bevelo/runtime";
import { createStage, createWaapiDriver, tweenSegment } from "@bevelo/motion";
import type { Stage, Track, WaapiDriver, WaapiRun } from "@bevelo/motion";
import type { Experiment } from "../types";

// The compositor handoff, made visible. A stage owns the element's "x" lane on the JS
// path; createWaapiDriver can hand a whole segment to element.animate instead — and
// when it does, it claims the lane (the stage stops writing it), and on the way out
// adopts the value the screen reached so the next state change travels from there.
// This demo runs both writers against one card so the handover is something you can
// watch, not a type signature.
//
// The property picker is the honesty check: "x" and "opacity" are compositable and
// accelerate; "width" is refused with a reason and falls back to the JS path, where
// nothing owns the lane — the card does not move and the readout says why.

const POLICY = { type: "tween", durationMs: 480, ease: "easeOut" } as const;

type Property = "x" | "opacity" | "width";

interface Stats {
  readonly kind: string;
  readonly reason: string;
  readonly animations: number;
  readonly trackX: number;
  readonly runValue: number;
  readonly running: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== "function") return false;
  return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Demo(): JSX.Element {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Stage | null>(null);
  const loopRef = useRef<FrameLoop | null>(null);
  const driverRef = useRef<WaapiDriver | null>(null);
  const trackRef = useRef<Track | null>(null);
  /** The last run, kept after it settles so its kind/reason stay readable. */
  const runRef = useRef<WaapiRun | null>(null);
  /** The stage track's intent target for "x". */
  const intentRef = useRef(0);
  const runningRef = useRef(false);
  const aliveRef = useRef(true);

  const [property, setProperty] = useState<Property>("x");
  const [target, setTarget] = useState(240);
  const [stats, setStats] = useState<Stats>({
    kind: "—",
    reason: "",
    animations: 0,
    trackX: 0,
    runValue: 0,
    running: false,
  });
  const [log, setLog] = useState<readonly string[]>([]);

  const pushLog = (line: string): void => {
    if (!aliveRef.current) return;
    setLog((lines) => [line, ...lines].slice(0, 6));
  };

  const readStats = (): void => {
    const card = cardRef.current;
    const track = trackRef.current;
    const run = runRef.current;
    if (card === null || track === null) return;
    setStats({
      kind: run?.kind ?? "—",
      reason: run?.reason ?? "",
      animations: card.getAnimations().length,
      trackX: Math.round(track.value() * 10) / 10,
      runValue: run === null ? 0 : Math.round(run.value() * 10) / 10,
      running: runningRef.current,
    });
  };

  useEffect(() => {
    aliveRef.current = true;
    const card = cardRef.current;
    if (card === null) return;
    const loop = createFrameLoop();
    const stage = createStage(card, {
      frame: loop,
      reducedMotion: prefersReducedMotion,
      policy: POLICY,
      name: "waapi-lab",
    });
    const track = stage.track({ name: "x", intent: () => intentRef.current, role: "transform" });
    const driver = createWaapiDriver();
    loopRef.current = loop;
    stageRef.current = stage;
    trackRef.current = track;
    driverRef.current = driver;
    stage.request();
    return () => {
      aliveRef.current = false;
      runningRef.current = false;
      runRef.current?.cancel();
      runRef.current = null;
      stage.dispose();
      loopRef.current = null;
      stageRef.current = null;
      trackRef.current = null;
      driverRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll while a run is in flight: getAnimations() and run.value() are the two
  // numbers that prove who owns the lane right now.
  useEffect(() => {
    if (!stats.running) return;
    const timer = window.setInterval(readStats, 200);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats.running]);

  /** Where the named property currently sits, in its own units. */
  const currentValue = (prop: Property): number => {
    const card = cardRef.current;
    if (card === null) return 0;
    if (prop === "x") return trackRef.current?.value() ?? 0;
    if (prop === "opacity") return Number.parseFloat(getComputedStyle(card).opacity) || 0;
    return card.offsetWidth;
  };

  const destinationFor = (prop: Property): number => {
    if (prop === "x") return target;
    if (prop === "opacity") return target / 240;
    return currentValue("width");
  };

  const playViaWaapi = (): void => {
    const card = cardRef.current;
    const stage = stageRef.current;
    const loop = loopRef.current;
    const driver = driverRef.current;
    if (card === null || stage === null || loop === null || driver === null) return;

    runRef.current?.cancel();
    const from = currentValue(property);
    const to = destinationFor(property);
    // The stage's x-intent follows a run on x, so when the claim lifts the stage
    // is already headed where the browser left it — no second motion, no jump.
    // Other properties leave the x lane alone.
    if (property === "x") intentRef.current = to;
    const segment = tweenSegment({ ...POLICY, durationMs: 900 }, { from, to, velocity: 0 });
    const run = driver.play(card, {
      property,
      from,
      to,
      segment,
      frame: loop,
      stage,
      pure: true,
    });
    runRef.current = run;
    runningRef.current = true;
    setStats((s) => ({ ...s, kind: run.kind, reason: run.reason ?? "", running: true }));
    pushLog(
      `play ${property} ${from.toFixed(1)} → ${to.toFixed(1)}: kind=${run.kind}` +
        (run.reason === undefined ? "" : ` (${run.reason})`),
    );
    void run.finished.then(() => {
      if (!aliveRef.current) return;
      runningRef.current = false;
      readStats();
      pushLog(
        `run settled: kind=${run.kind}, adopted ${Math.round(run.value())}, ` +
          `animations=${card.getAnimations().length}`,
      );
    });
  };

  const interrupt = (): void => {
    const run = runRef.current;
    if (run === null || !runningRef.current) return;
    const at = run.value();
    run.cancel();
    runningRef.current = false;
    pushLog(`cancelled at ${Math.round(at)} — the screen's value is now the track's own`);
    readStats();
  };

  const stageTo = (value: number): void => {
    const stage = stageRef.current;
    if (stage === null) return;
    intentRef.current = value;
    stage.request();
    pushLog(`stage intent → ${value} (its own JS tween writes x)`);
  };

  return (
    <div data-example="motion-waapi">
      <div data-slot="m-lab">
        <div data-slot="wa-stage">
          <div ref={cardRef} data-slot="wa-card" />
          <div data-slot="wa-targets">
            {[0, 120, 240].map((value) => (
              <button
                key={value}
                type="button"
                data-slot="m-action"
                data-active={target === value || undefined}
                onClick={() => setTarget(value)}
              >
                target {value}
              </button>
            ))}
          </div>
        </div>
        <div data-slot="m-panel">
          <div data-slot="m-actions">
            <label data-slot="m-control">
              <span data-slot="m-control-label">property</span>
              <select
                data-slot="m-select"
                value={property}
                onChange={(event) => setProperty(event.currentTarget.value as Property)}
              >
                <option value="x">x (transform)</option>
                <option value="opacity">opacity</option>
                <option value="width">width (refused)</option>
              </select>
            </label>
            <button type="button" data-slot="m-action" data-action="go" onClick={playViaWaapi}>
              Hand segment to browser
            </button>
            <button
              type="button"
              data-slot="m-action"
              data-action="stop"
              onClick={interrupt}
              disabled={!stats.running}
            >
              Interrupt
            </button>
          </div>
          <div data-slot="m-actions">
            <span data-slot="m-control-label">stage's own writer →</span>
            {[0, 120, 240].map((value) => (
              <button key={value} type="button" data-slot="m-action" onClick={() => stageTo(value)}>
                {value}
              </button>
            ))}
          </div>
        </div>
      </div>
      <dl data-slot="m-readout">
        <div data-slot="m-stat">
          <dt>run kind</dt>
          <dd data-slot="wa-kind">{stats.kind}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>refusal</dt>
          <dd data-slot="wa-reason">{stats.reason === "" ? "—" : stats.reason}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>WAAPI animations</dt>
          <dd>{stats.animations}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>track x</dt>
          <dd>{stats.trackX}</dd>
        </div>
        <div data-slot="m-stat">
          <dt>run value</dt>
          <dd>{stats.runValue}</dd>
        </div>
      </dl>
      <ul data-slot="wa-log">
        {log.map((line, index) => (
          <li key={index} data-slot="wa-log-line">
            {line}
          </li>
        ))}
      </ul>
      <p data-slot="m-note">
        While the browser owns the lane the stage's write pass skips it — that is the claim.
        When the run ends, the value on screen is adopted into the track before the claim lifts,
        so "stage → 0" afterwards starts from where the compositor left off, not from before the
        handoff. Pick width to watch the driver refuse and say why.
      </p>
    </div>
  );
}

export const experiment: Experiment = {
  id: "motion-waapi",
  group: "motion",
  title: "Compositor handoff",
  blurb: "createWaapiDriver hands a whole segment to element.animate: the stage claims the lane, the browser owns it, and the screen's last value is adopted back on the way out. Interrupt mid-flight to feel the seam.",
  tryThis: [
    "Hand a segment to the browser, then hit stage → 0 while it flies — it continues from the adopted value",
    "Interrupt mid-flight: cancel adopts the screen's value, so nothing jumps",
    "Switch the property to width and watch the driver refuse with a reason",
  ],
  uses: ["createWaapiDriver", "createStage", "stage.claim", "stage.adopt", "tweenSegment"],
  Component: Demo,
};
