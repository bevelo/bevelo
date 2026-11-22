# Motion parity with framer-motion — specification

Goal: every example in `motion`'s `dev/react/src/examples/` (~150 files) runs
as written on `@ui-kit/react/compat`, with the engine underneath staying
ui-next's own. The compat layer's contract is the framer-motion/dnd-kit API
*shape*; the implementation is our primitives — segments, tracks, stages,
scenes, presence lists, gesture state, scroll sources, the WAAPI driver.

**Different from framer-motion:** we do not build its internals. No value
graph that stages sample (facades subscribe and write instead), no projection
tree (the scene measures and inverts per commit), no per-frame React renders
(tracks read intent functions), no integrated spring solver (closed-form
springs). Where the reference has a worse answer we keep ours and map the
compat prop onto it — `popLayout` → presence `keep` + absolute hint,
`while*` variant names → the existing inherited-variant context,
`staggerChildren` → `createGroup` schedules. The GAPS list in `compat.tsx`
is the running record of deliberate refusals; this spec is the plan for
closing the ones that are worth closing.

## Feasibility baseline

Per-file verdicts against the current compat surface (152 files):

- **RUNS ~15** — `Animation-animate`, `AnimatePresence-wait/-switch/-parallel-children`,
  `Events-whileHover`, `Events-whileTap-cancel-on-scroll`, `Layout-Projection-scale-position/-size`,
  `Layout-rotate/-skew`, `Prop-ref`, `WAAPI-opacity`, `Drag-constraints-relative/-resize`,
  `Shared-layout-lightbox`
- **PARTIAL ~6** — `Animation-layout-scale-correction`, `Drag-draggable`, `Drag-nested`,
  `Shared-layout-lightbox-crossfade/-skew/-rotate`
- **STRESS/internal ~13** — `_`-prefixed, `layout-stress-*`, `Benchmark-*`
- **BLOCKED ~118** — hit one or more gaps below

## File split design

`packages/react/src/compat.tsx` is 5,414 lines and every workstream below adds
to it. It splits **before** the new work lands, along seams the file already
draws in its comment banners:

```
packages/react/src/compat/
  index.ts          barrel — preserves the "@ui-kit/react/compat" import path
  internal.ts       compatFrame, refuse(), ease-name table, policyFromTransition,
                    assertTransitionKeys, shared types (MotionTarget, MotionVariants…)
  config.tsx        MotionConfig + MotionConfigContext
  values.ts         MotionValueFacade, useMotionValue/useTransform/useMotionTemplate,
                    facade→style subscription, useTrack re-export
  motion.tsx        motion proxy (all JSX.IntrinsicElements via Proxy, svg routing),
                    MotionSharedProps, useCompatMotion, variants/transition resolution
  presence.tsx      AnimatePresence, useIsPresent, usePresence
  hooks.ts          useScroll, useAnimate, useInView, useCycle, useSpring, useVelocity,
                    useMotionValueEvent, useAnimation, useInstantTransition,
                    useDragControls, useViewportScroll alias
  drag.ts           drag-prop wiring, dragControls handle, _dragX/_dragY,
                    coordinate transformers (transformPagePoint/transformViewBoxPoint)
  layout.tsx        layout/layoutId/layoutRegistry, LayoutGroup, corrector registry
  dnd.tsx           the whole dnd-kit surface (~2,650 lines today): DndContext,
                    sensors, useDraggable/useDroppable/useSortable, SortableContext,
                    DragOverlay, useDndMonitor, collision re-exports
```

`@ui-kit/react/compat` keeps working unchanged — `index.ts` re-exports the
union. Test files keep their imports; only internals move.

**Watch list (split when they cross ~700 lines, not before):**
`pure/segment.ts` (566 — repeat/delay decorators may become
`pure/segment-compose.ts`), `live/writer.ts` (322 — template composers for
color/complex-string may become `live/writers.ts`), `live/track.ts` (229 —
lane bundles may become `live/bundle.ts`), `live/gesture.ts` (492 — pan +
event derivation likely becomes `live/gesture-events.ts`), `live/scene.ts`
(908 — corrector registry lands in pure `live/correctors.ts`, scene stays
orchestration), `live/scroll.ts` (629 — scroll() imperative may split).

**Do not split:** `spring.ts`, `easing.ts`, `keyframes.ts`, `clock.ts`,
`presence.ts`, `layout.ts`, `timeline.ts`, `animate.ts`, `orchestration.ts`,
`pure/values.ts`, all of `packages/dnd` (<360 each), `stage-hooks.ts` (410).
They are cohesive and small; splitting them would be the unnecessary kind.

## Workstreams

### W0 — value-type tracks (unlocks ~30 files; the foundation)

Problem: `live/track.ts` values/velocity/listeners are `number`,
`KeyframesPolicy.values` is `number[]`, the writer only emits transform
channels + opacity. `pure/values.ts` already parses and mixes every CSS value
type — the live layer never connected to it.

Design (ours, not framer's value-type tree):

- `pure/decompose.ts` (new): `decomposeValue(parsed: ParsedValue) →
  { template: string, lanes: readonly number[] }` — a complex value becomes N
  numeric lanes plus a static template. Colors → rgba channels; complex
  strings → numeric template (the inverse of `mixValue`, which already
  exists). `"auto"` never enters interpolation.
- `live/track.ts`: one logical property = a lane bundle of ordinary numeric
  tracks; `value()` reassembles through the template; velocity per lane.
- `live/writer.ts`: non-transform properties write through the template
  composer; `PropertyRole` already reserves `"color" | "other"`.
- Measured targets (`"auto"`, ref-derived): resolved at launch through a
  measurer callback (`@ui-kit/runtime` `RectCache`/`measure` exist) — a
  resolved-at-launch target, not a new track kind.
- `animate()` `from`/`to` generalise from `number` to `ParsedValue`.

Compat: `animate={{ color: "#fff" }}`, `x: "100%"`, `height: "auto"` all land
on lane bundles; `useAnimate` keyframe cap lifts from 2 stops to N
(`keyframesSegment` already takes `times` + per-segment easings).

### W1 — transition model v2 (unlocks ~20 files)

All pure math except one stage touch:

- `pure/segment-compose.ts`: `delaySegment(inner, ms)`,
  `repeatSegment(inner, { count, type: "loop"|"reverse"|"mirror", delayMs })`
  — phase-fold elapsed; reverse negates velocity. Infinite repeat never
  settles, which is exactly the existing settled semantics.
- `pure/types.ts`: `delayMs`/`repeat`/`repeatType`/`repeatDelay` on the three
  animating policies; expose `KeyframesPolicy.times`/per-segment `ease`.
- `spring.ts`: `springFromDuration(durationMs, bounce)` — duration/bounce →
  stiffness/damping conversion (public math, our derivation) for
  `visualDuration`/`bounce`/`dampingRatio`.
- Compat `internal.ts`: accept per-property `transition: { x: {}, default: {} }`
  bags and dispatch per track — policy is already per-track.
- Per-variant transition: policy resolution moves from track-registration to
  launch-time, keyed by `(track, targetLabel)` — the one stage change in this
  workstream, and it is what W3's `useAnimation` needs too.

### W2 — motion namespace completion (unlocks ~16 files; cheap)

- `motion` proxy: `makeMotion` is already generic — expose all
  `JSX.IntrinsicElements` through a `Proxy` + mapped type. svg/math tags route
  to `createSvgStage` (exists), html tags to `createStage`.
- `motion.create(Component)`: attach a stage to the component's ref element.

### W3 — hooks & facades (unlocks ~20 files; the GAPS.1 answer)

No value graph. Facades become capable enough that the graph isn't needed:

- `useTransform` gains the `[in]→[out]` range form (pure map + subscribe
  forwarding); `useSpring` = facade chasing another facade through
  `springSegment`; `useVelocity` = finite difference over samples;
  `useMotionValueEvent` = named subscriptions; `useCycle` = plain React state.
- MV-in-style / MV-as-animate-target: compat motion components detect facades
  in `style`/targets, subscribe, and write the DOM directly — no React render,
  no stage involvement. Intent functions already read `mv.get()` per frame.
- `usePresence`: add the manual-settle (`safeToRemove`) path to the presence
  machine — the one engine addition here.
- `useAnimation`: external label store the component intent reads (needs W1's
  per-variant policy). `useInstantTransition`: commit-scoped "all instant"
  flag. `useInView`/`useDragControls`/`useViewportScroll`: thin wrappers over
  `createInView`, the dragControls fill-in, `useScroll`.

### W4 — gesture events & pan (unlocks ~15 files)

- `live/gesture-events.ts` (new, pure): `(prev, next) snapshots → events[]` —
  tap = press + release on same element within bounds/time; pan = pressed +
  displacement past threshold, consuming `@ui-kit/runtime`'s pointer samples
  and velocity. Listeners attach through the existing gesture state.
- `gesture.ts` options: `globalTapTarget`, cancel-on-scroll.
- Compat: `onTap*`/`onHover*`/`onPan*`/`onUpdate` props map to the event
  stream; while*-variant-name propagation reuses the inherited-variant
  context `animate` already has.

### W5 — drag deep water (unlocks ~15 files; compat+dnd seam)

Engine controller already measures/collides/integrates; the gaps are parameter
shapes:

- `dragConstraints` ref/relative: measure the node through `RectCache` at drag
  start, convert to absolute bounds — compat math.
- `dragDirectionLock`: dominant axis from first significant move, clamp rest.
- `snapToCursor`: origin offset on `dragControls.start(e, { snapToCursor })`.
- `dragTransition`/`dragOriginEvent`/`onMeasureDragConstraints`/
  `_dragX`/`_dragY`/`onDrag`-with-args: snapshot passthrough + facade wrapping.
- SVG viewBox drag scaling: DONE — `svgUnitScale` converts pointer px to
  viewBox units at transform write (compat-drag.tsx); `transformPagePoint`
  viewBox coordinates remain open.
- Nested-drag propagation: verify the controller's claim behaviour first;
  add a propagation option only if it doesn't already arbitrate.

### W6 — layout & LayoutGroup & layoutId fidelity (unlocks ~20 files)

- `live/correctors.ts` (new, pure): `Record<prop, (value, scale) => value>` —
  borderRadius scales linearly, boxShadow decomposes; this is our
  `addScaleCorrector`. Scene's counter-scale extends to declared correctable
  properties; non-layout children get corrected through the same table.
- layoutId crossfade: compat `layoutRegistry` already pairs boxes across
  commits — add an opacity track on both elements for the fade; rotate/skew
  continuity landed as computed-matrix decomposition (`transformOf` in
  `@ui-kit/core`): the claim carries rotate+skewX, arrivals open in the
  predecessor's absolute angles, and every other flip composes the element's
  own transform inside the inversion instead of dropping it.
- `LayoutGroup`: React context scoping scene registrations.
- `layoutScroll`/`onLayoutMeasure`/`onLayoutAnimationStart/Complete`: commit
  callbacks + the rect cache's existing scroll compensation.

### W7 — AnimatePresence depth & ecosystem (unlocks ~15 files)

- `popLayout` → presence `keep` + compat writes `position:absolute` on exiting
  elements (measure, then write).
- `custom`/`propagate`/variant-name arrays/`onRest`: context passthrough +
  presence `onSettled`.
- `exit` carrying its own transition: W1's per-target policy.
- `Reorder.Group/Item`: thin component over `core/sortable-engine` +
  `useSortable` with an `axis` prop.
- `LazyMotion`/`m.*`: compat splits into subpath exports
  (`compat/dom-animation`…), `m` aliases `motion`; async features = dynamic
  import of a subpath.
- `MotionConfig`: add `isStatic` (commit-scoped instant context) and
  `transformPagePoint` (feeds W5).
- Utils: `wrap`/`distance2D` (pure), `mix` (`mixValue` exists), `stagger`
  (orchestration exists), `arc` (new pure bezier-arc sampler),
  `spring()` CSS export (reuse the `linear()` generator in `waapi.ts`),
  `press()` (DOM gesture helper), `addScaleCorrector` (W6 table).
- `scroll()` imperative: animate the scroll offset through `animate()`;
  scroll-timeline acceleration maps a segment onto
  `animation-timeline: scroll()` — native, zero JS frames.
- `animateView` DSL: `live/view.ts` wraps `startViewTransition` with the
  pairing builder landed — `.add` (pairs/self-morph), `.enter` (deferred
  new-phase resolution for elements the update creates), `.exit`/`.layout`
  (eager self registrations), `.class`/`.group`, and `.keyframes(role, def,
  opts)` compiling per-role `@keyframes` + `::view-transition-*` rules
  injected at `ready` with enter/exit presence gating and settle cleanup.
  Still open vs motion-dom: per-property merge across roles and WAAPI
  playback (ours is CSS-injection only).

## Order & verification

```
W0 value tracks ──┬─→ W1 transition v2 ──→ W3 hooks/facades ──→ W7 presence/ecosystem
W2 motion tags ───┤   (per-variant policy feeds useAnimation)
W4 gestures ──────┤
W5 drag ──────────┤   (mostly compat; independent of W0)
W6 layout ────────┘   (correctors need W0's property channels)
```

Every workstream: failing test first (`packages/motion/test/` or
`packages/react/test/compat-*.test.tsx`), then implementation, then
`pnpm typecheck` + the package's `vp test run`. `test/conformance.ts` is the
swap-implementation gate and stays green throughout.

Expected end state: ~90% of the 118 BLOCKED files run as written; the rest
are the GSAP benchmark, `_`-internal stress files, and a handful of
framer-specific quirks (`onRest` arg details) — each annotated as an
accepted subset difference, not silently dropped.
