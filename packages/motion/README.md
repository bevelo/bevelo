# @bevelo/motion

Animation with time as an input. Springs are solved in closed form, easings and keyframe
lists are pure functions of progress, and every loop reads its time from an injected
`Scheduler`, so the same motion runs in a browser and frame by frame in a test. On top of
that sit orchestration (sequence, stagger, parallel), presence for exit animations, FLIP
layout, and a live layer of stages, scenes, SVG and drag motion.

## Install

```sh
pnpm add @bevelo/motion
```

## Usage

```ts
import { animate, createScheduler, easeOutCubic } from "@bevelo/motion";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const driver = { scheduler: createScheduler(), reducedMotion: () => reduce.matches };

const box = document.querySelector<HTMLElement>("#box")!;
const motion = animate({
  from: 0,
  to: 240,
  easing: easeOutCubic,
  durationMs: 300,
  driver,
  onUpdate: (x) => {
    box.style.transform = `translateX(${x}px)`;
  },
});

await motion.finished;
```

Pass `spring: { stiffness, damping }` instead of `easing` for a physical motion. In tests,
`createManualScheduler()` and `advance(ms)` step the same code by hand.

## Stability

The pure curves (`easing`, `spring`, `keyframes`) are `@stable` and follow semver.
Everything else, including `animate`, orchestration, presence, layout, the segment engine
and the live layer, is `@experimental` and may change in any minor release.

## Docs

See [the behaviors docs](https://github.com/bevelo/bevelo/tree/main/apps/docs/src/content/docs/core/behaviors)
and the repository at https://github.com/bevelo/bevelo.
