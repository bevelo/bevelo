# motion.orchestration — stagger, sequence, parallel

docs/LIBRARY-PARITY.md lists motion.orchestration as absent: "compose with Promise.all over
animate() until a pattern repeats". The pattern has now repeated (carousel, sortable gaps, toast
entrances and the examples all hand-roll it), so own it.

## Files
- packages/motion/src/orchestration.ts
- packages/motion/src/index.ts (edit: export the new surface)
- packages/motion/test/orchestration.test.ts  (>= 16 tests)
- packages/motion/test/index.test.ts (edit: add the new function names to the whitelist)

Read src/{clock,animate,easing,spring}.ts first.

## API
- `stagger(steps: readonly (() => Promise<void> | void)[], options: { delayMs: number;
  scheduler: Scheduler; from?: "start" | "end" | "center"; reducedMotion?: boolean }):
  Promise<void>` — runs the steps with a delay between their starts, all on the scheduler;
  `from` decides the order. Returns when every step settled. A step that throws rejects the
  whole thing after the others settle (allSettled semantics), with the first error.
- `sequence(steps, options): Promise<void>` — each step starts after the previous resolved.
- `parallel(steps, options): Promise<void>` — all start now.
- `tween(driver, from: number, to: number, options): Promise<number>` — a plain value tween over
  the scheduler with an easing (this is the piece every component currently re-implements by
  hand).
- `reducedMotion` makes stagger/sequence run their steps immediately with no delay.

## Tests
stagger: start order for from=start/end/center, delays come from the scheduler (assert the
scheduled times on a manual scheduler, not wall time), resolves after the last step, a rejecting
step rejects with the first error and still lets the others settle; sequence: strictly one after
another (assert order), rejects on the first failure and stops; parallel: all steps start before
any resolves; tween: samples on the scheduler, reaches the exact target, honours easing,
cancellation leaves the last value; reduced motion: no delays scheduled.

Write ONLY the files listed. Never edit package.json, root configs, another package's index.ts,
capabilities.json, or another agent's files. No new dependencies (offline; Intl is built in).
A hanging test is your bug. No console/process debug output in committed code.
Report: files, tests, decisions, deviations, what you could not do and why.