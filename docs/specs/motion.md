# @ui-kit/motion — specification

Goal: animation that is deterministic, frame-rate independent and testable
without a browser, and that a component can use without the component knowing how
time works.

**Different from ui-sdk/most libraries:** they wait for `transitionend`/`animationend`
to decide when an exit finished (brittle: cancelled transitions, background tabs,
`display:none` parents never fire), and they integrate springs per frame (drift
and frame-rate dependence). This package runs on an injected clock and solves
springs in **closed form**, so a value at time `t` is a pure function of `t`.

## Required modules

### `src/clock.ts`
- `interface Scheduler { now(): number; request(cb: (now: number) => void): number; cancel(handle: number): void }`
- `createScheduler(): Scheduler` backed by `performance.now` + `requestAnimationFrame`
  (guard for environments without rAF: fall back to `setTimeout(…, 16)`).
- `createManualScheduler(): ManualScheduler` with `advance(ms)` — what tests use.
  Advancing must deliver frames at the same cadence as rAF (no batching of many
  callbacks into one), so a test can assert intermediate values.

### `src/easing.ts`
- `type Easing = (t: number) => number`
- Named easings: `linear`, `easeIn`, `easeOut`, `easeInOut`, `easeOutCubic`,
  `easeInOutCubic`, `easeOutQuint`, `easeOutExpo`, `easeOutBack`.
- `cubicBezier(x1, y1, x2, y2): Easing` — Newton-Raphson with bisection fallback,
  accurate to 1e-6, clamped at the ends.

### `src/spring.ts`
Analytic damped harmonic oscillator. Inputs `{ stiffness, damping, mass, from, to, velocity }`.
- `solveSpring(config): { at(tSeconds): number; duration(epsilon?): number; velocityAt(tSeconds): number }`
- Closed-form solution for underdamped, critically damped and overdamped cases
  (do not integrate per frame).
- `duration` = first time the value is within `epsilon` (default 0.001) **and**
  velocity is below `epsilon`; must be finite and monotone in damping.
- `springEasing(config): Easing` — the same motion normalised to 0..1 over
  `duration()`, for use where an easing function is expected.
- Defaults matching a good UI spring: `{ stiffness: 170, damping: 26, mass: 1 }`.

### `src/keyframes.ts`
- `type Keyframe = { at: number; value: number; easing?: Easing }` — piecewise
  interpolation, `at` in 0..1, the last keyframe must be 1.
- `sampleFrames(frames, progress): number` — pure.
- `framesFromSpring(...)`, `framesFromEasing(easing, from, to)` helpers.

### `src/animate.ts`
- `type Driver { scheduler: Scheduler; reducedMotion(): boolean }`
- `animate({ from, to, spring | easing, durationMs?, onUpdate, onComplete, driver }): Animation`
  where `Animation = { readonly done: boolean; stop(): void; finished: Promise<void> }`.
  Drive from the scheduler; call `onUpdate(value, progress)` once per frame; a
  `stop()` resolves `finished` without completing the motion.
  When `reducedMotion()` is true, jump to the target in one update.
- No DOM in this module.

### `src/presence.ts`
Exit coordination without `transitionend`.
- `createPresence({ driver, enter, exit, duration })` returning
  `{ phase, present, set(present: boolean), dispose() }` where
  `phase: "entering" | "entered" | "exiting" | "exited"` and `present` is what a
  renderer keys "keep the element mounted" on: it stays `true` while exiting.
  `set` is idempotent; a set during the opposite motion reverses from the
  current progress rather than restarting.

## Tests
`clock` (manual advancing), `easing` (endpoints, monotonicity, bezier accuracy),
`spring` (closed form vs numeric check, settling time, no overshoot when
critically damped), `keyframes`, `animate` (frames, stop, reduced motion),
`presence` (phases, reversal, dispose). At least 45 assertions across 5 files.
