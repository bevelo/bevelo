# The engine: intent, tracks, beats

Status: **design; phase 0-1 implemented** (§18 lists what exists and the tests that prove it). A
redesign from first principles, not a port: the upstream libraries are treated as a list of
**behaviours to reproduce**, never a list of structures to copy.

Three inversions drive everything:

| # | the libraries do this | we do this instead |
|---|---|---|
| **1** | an **animatable cell** is the source of truth (a MotionValue you read and set; a drag transform in a React context) | **state is the source of truth**; the engine derives an *intent* from it and keeps only what state cannot know: continuity (value + velocity) and the segment in flight |
| **2** | a **push graph**: subscribe, dirty, notify; features hang off that graph | a **pull pass**: once per frame, evaluate a small declared graph, then write. No subscriptions, no notification storms, no glitch |
| **3** | each domain owns its own runtime: motion has values and a frame; drag has sensors, a context, a reducer and a frame | one **stage** shared by both; drag is a *motion primitive* (a value follows a pointer under constraints) and drag-and-drop is that primitive plus geometry, ordering and a plan |

## 1. The model in one page

~~~
  host state            intent                segment                frame               DOM
  ----------            ------                -------                -----               ---
  signal "open"   -->   { y: 240,        -->  closed form        -->  beat: sample   --> one style
  machine "hover"       opacity: 1 }           f(elapsed) =           every track        write per
  drag delta            per property            value + velocity                          element
  scroll offset         policy: spring                                                     per frame
                             |                     |
                             +---- continuity: value, velocity <--+
~~~

1. **Intent** is what the UI should look like *now*, derived from state. Nothing animates "because you
   told it to"; it animates because the intent changed and the policy says how to travel.
2. **A track** is one animatable lane bound to an element property. It remembers the current value, the
   current velocity, and the segment in flight — the three things state cannot tell you.
3. **A segment** is a closed-form function of time (`at(ms)`, `done(ms)`). Interruption is
   re-segmenting from `(value, velocity)`, never a restart from zero. A segment is also the unit we can
   hand to the browser for acceleration.
4. **The stage** is the element binding: it owns the tracks for one element, evaluates them, and is the
   only thing that writes `style`.
5. **A beat** is a slot in the frame. Jobs declare `read` / `compute` / `write`; the loop guarantees
   *all reads, then all computes, then all writes*.
6. **A scene** (not built yet) is a set of stages sharing a layout space. Layout animation, shared ids
   and ordering are scene-level, not tree-level.
7. **A plan** (not built yet) is a spatial answer: `Map<id, { x, y, scale }>`. Sortable, boards,
   carousels and the drag overlay all speak it.
8. **Presence** (not built yet) is a machine over a keyed collection that asks the stage when a leaving
   element has settled instead of guessing with a timeout.

## 2. Vocabulary

| term | what it is | why not the upstream word |
|---|---|---|
| **intent** | a per-property desired visual state, derived from host state | "animate prop" describes syntax, not role; intent also covers drag and scroll |
| **policy** | how to travel to the intent: spring, tween, keyframes, inertia, instant | "transition config" is a bag of fields with implicit precedence; a policy is resolved once, per property |
| **track** | one lane with continuity (value, velocity, segment) | "MotionValue" implies the cell is the source of truth; a track is an output, not an input |
| **segment** | a closed-form time function | "animation" upstream is an async handle with callbacks; a segment is data you can sample, hand to WAAPI, or interrupt exactly |
| **beat** | an ordering slot inside the frame | "phase" implies a fixed pipeline; beats are declared by jobs and only order within a kind |
| **stage** | the element binding and its single writer | "VisualElement" is upstream's much larger object with feature injection |
| **scene** | a layout space shared by stages | "LayoutGroup"/"context" are two names for overlapping scopes |
| **plan** | a spatial result applied to a set of stages | "sorting strategy" only covers lists |

## 3. Why a pull pass beats a subscription graph

| property | value graph | pull pass |
|---|---|---|
| source of truth | the value is the truth | host state is the truth; the track is a derived output |
| frames per change | one notification per `set`, deduped by a scheduler | one evaluation per frame, batched by construction |
| glitch freedom | needs dirty propagation and ordered flush | structural: nothing evaluates before its inputs |
| interruption | you must remember to animate from the current value | automatic: intent changed → re-segment from (value, velocity) |
| SSR / first paint | special-cased (`initial`, "should animate on mount") | `present(intent)` is a static function; the server calls it |
| testing | drive the scheduler, assert callbacks | evaluate a pass at time t, assert values — a pure function |

Three honest costs: a mid-frame read sees the last frame's value (documented); no free fan-out to
arbitrary JS consumers (subscribe explicitly, or use `present()`); an algorithm that wants "the value
as of the last mutation" needs a history slot.

## 4. The frame: beats, not phases

```ts
frame.job({ kind: "read" | "compute" | "write", beat?, run(now) })
```

- All reads, then all computes, then all writes. Asserted in development, so a layout thrash is a test
  failure rather than a performance bug.
- `beat` orders jobs *within* a kind; the shipped beats read like a sentence: `measure` → `input` →
  `intent` → `curve` → `sample` → `write` → `commit`.
- **Demand driven**: it schedules a frame only while something asks — a track animating, a host whose
  state changed (`stage.request()`), or a held `keepAlive`. When nothing does, the loop sleeps.
- Time comes in as a parameter, so `createManualFrameLoop()` runs the same code with a hand-cranked clock.

Why not upstream's eight fixed phases: seven of them serve features we are not copying (their WAAPI
demotion path, keyframe resolver, projection). A taxonomy you must extend per feature is a liability;
"reads before writes" is the invariant that matters, and it is one assertion.

## 5. Stage: tracks, one writer, a static presentation

```ts
const stage = createStage(element, { frame, policy: spring({ stiffness: 300, damping: 30 }) })
stage.track({ name: "y", intent: () => (open ? 240 : 0) })
stage.derived("opacity", ["y"], (y) => clamp(1 - y / 240, 0, 1))
stage.request()   // something an intent reads changed; the loop otherwise sleeps
stage.present()   // the style for the current intent, no animation: SSR, reduced motion, tests
stage.dispose()
```

- **One writer.** The stage is the only thing that assigns `style`; transform channels accumulate into
  one `transform` string per element per frame. Two subsystems that each assign a whole string erase
  each other, and the visible symptom is an element that teleports to the top-left mid-gesture.
- **Tracks are outputs.** An intent is a function, so a signal, a machine state, a drag delta and a
  scroll offset are the same shape.
- **Derived tracks** are evaluated after their inputs in dependency order — not subscriptions. A cycle
  is impossible by construction and an unknown input throws.
- **`present()` is the second output** of the same intent: the static style a server render emits, and
  what reduced motion uses. There is no "initial" special case.
- **Subscribe** exists for external consumers, fired once per frame.

## 6. Policy and segments: closed form, accelerated as a segment

| policy | segment |
|---|---|
| `spring({ stiffness, damping, mass, velocity, restDistance, restVelocity })` | closed-form damped oscillator |
| `tween({ duration, ease })` | bezier or `steps()` over time |
| `keyframes({ values, times, ease })` | piecewise closed form |
| `inertia({ velocity, power, timeConstant, min, max })` | exponential decay with a bounce at bounds |
| `instant` | lands in one write (reduced motion's positional path) |

**Interruption** is one function applied uniformly: when the intent changes, the track asks the running
segment for `(value, velocity)` at now and starts a new segment from there.

**Acceleration is per segment, not per property** (not built yet): because a segment is closed form, the
whole segment can be handed to `element.animate()` with a `linear()` easing generated from it, and on
interruption the animation is cancelled and continued from the function we already know — no sampling,
no velocity estimate. That replaces upstream's per-property demotion engine.

## 7. Layout: scenes, not a projection tree (not built)

Upstream's layout animation is ~2,900 lines, most of it a persistent node tree. That tree exists because
the library cannot know which elements will move; a scene is declared, so its members are known.

- **`position`** (default): translate only. Text never stretches, so no correction is needed.
- **`size`**: translate + scale; a child that opts into `position` counter-scales automatically.
- **`shared`**: two stages with the same id in one scene; the arriving one takes the leaving one's box,
  crossfades in (asymmetric: `circOut` over the first half, linear to 0.95), and the leaving one is
  removed when it settles.
- **Scroll and transformed ancestors**: the rect cache measures *layout* rects, so a scrolled or rotated
  container is a measurement detail, not a prop to remember.
- **Native path**: a one-shot shared morph can be handed to `document.startViewTransition` instead of a
  FLIP — documented limit: a snapshot crossfade cannot be interrupted or spring-driven.

Cost, stated plainly: no automatic correction for a deeply nested scaled subtree, and a moved element
must be registered with its scene. That is the price of ~600 lines instead of 2,900.

## 8. Presence: a machine that asks the stage (not built)

Membership is a diff of a key function; the machine owns the phases; an exiting item is removed when
**its tracks report settled**, not on a timeout. `sync`, `wait` and `popLayout` become three ordering
policies on the plan rather than three modes.

## 9. Drag is a motion primitive (not built)

```ts
// in the motion engine
const drag = createDrag({ input, constraints, elasticity, momentum })
// in the dnd engine
const space = createSpace({ registry, collision, measure })
const ordering = createOrdering({ items, strategy })
const plan = createPlan({ scene })
```

`createDrag` takes an **input** — anything producing `{ x, y, velocity, phase }` samples: the pointer
tracker, a keyboard adapter, a gesture recogniser. That single seam replaces upstream's sensor classes,
activators and context plumbing, and is strictly more general: a sensor is a function.

```
input sample
  -> constraints (one pass)       window/parent/axis/grid/elastic
  -> space.collide(active + delta) over id + data
  -> ordering.plan(over)          -> plan entries
  -> plan.apply(scene)            -> tracks on every item
  -> settle                       springs from (value, velocity) to the plan targets
  -> announce + autoscroll        text to the platform, scroll on the next tick
```

Consequence: **`@ui-kit/dnd` depends on `@ui-kit/motion`**. Keeping them independent costs two drag
implementations.

## 10. The plan: one spatial model (not built)

```ts
type Plan = ReadonlyMap<Id, { x: number; y: number; scale?: number }>
```

sortable (ordering → plan), boards (two scenes), carousel (a track position → plan), virtual list (the
window → an offset plan), drag overlay (a plan entry whose stage starts where the source is). One model,
five consumers, and the animation comes for free because a plan is applied through tracks.

## 11. The React surface (not built)

| API | shape | why it is smaller |
|---|---|---|
| `<Stage as="div" intent={...} policy={...} scene={...}>` | component | one component for all motion elements; the tag is a prop, not 60 proxies |
| `useStage(intent, options)` | `{ ref, present }` | returns a ref, never re-renders |
| `useIntent(machineState, map)` | intent from a machine | "whileHover" is a *state*, not a prop family |
| `useTrack(track)` | value + subscription | the escape hatch, explicitly not the default |
| `useScroll`, `useInView` | tracks / boolean | scroll is a track source |
| `usePresenceList(keys)` | `[{ key, phase }]` | presence as a hook |
| `useDrag`, `useDroppable`, `useSortable` | refs + plan | the plan does the transforms |
| `<Scene>`, `<Presence>` | providers | two scopes, not four contexts |

**Interaction states come from machines**: a kit component already has `idle`/`hover`/`pressed`/`open`
states, and the engine takes that state as the intent input. For host markup there is a default
interaction machine, so `whileHover`/`whileTap` is sugar over a state.

Rules: no per-frame React state; hooks return stable objects; SSR renders `initial` (i.e. `present()`) as
an inline style; StrictMode idempotence; `attributes` and `listeners` stay separate.

## 12. Packages

```
@ui-kit/react    React surface + kit components
@ui-kit/web      the same surface, vanilla (generated from the same declarations)
@ui-kit/core     signals, machines, render, component, platform — unchanged
@ui-kit/dnd      space (geometry, registry, collision) + ordering + plan + announcements + autoscroll
@ui-kit/motion   intent, policy, segments, tracks, stage, scene, layout, presence, drag
@ui-kit/runtime  frame loop (beats), rect cache, environment, pointer
```

`runtime` is the only new package, because a frame, a rect cache, an environment read and a pointer
tracker must exist **once per document** — a correctness requirement, not a layering preference.

### The dedup ledger

| duplicated | copies before | after |
|---|---|---|
| frame / clock | 3 (`motion/clock`, `dnd/clock`, `virtual/dom`) | `runtime/frame` |
| `matchMedia` | 5 | `runtime/env` |
| rect measure + invalidation | 3+ per-component | `runtime/measure` |
| pointer activation guard | 3 written, 1 missing | `runtime/pointer` |
| transform string writer | 5 | `motion/live/writer` |
| "animate from where it is" | 3 | `motion/live/track` |
| drag implementation | 2 | `motion/drag` (phase 4) |
| list ordering → transforms | sortable 941 + carousel ~250 | `dnd/plan` (phase 3) |

## 13. Coverage: behaviours, and the mechanism that provides each

### Motion

| behaviour | mechanism | phase |
|---|---|---|
| interpolate, ease by name/curve/duration | policy → segment | **done** |
| springs with stiffness/damping/mass/velocity/rest thresholds | closed-form segment | **done** |
| keyframe arrays with per-segment easing | keyframe segment | **done** |
| interrupt mid-flight and continue smoothly | re-segment from (value, velocity) | **done** |
| reduced motion lands positional values | instant segment + `present()` | **done** |
| interpolate units, colours, complex strings | parse/mix | **done** |
| SSR first paint | `present(intent)` | **done** |
| animate a DOM element from state | stage + tracks | **done** |
| repeat / mirror / delay | segment chain | 2 |
| pause / resume / finish / speed | segment clock transform | 2 |
| variants, group orchestration (stagger/delay/when) | scene schedule | 3 |
| hover/tap/focus/drag states | machines as intent sources | 4 |
| drag with constraints, elasticity, momentum | `createDrag` + policies | 4 |
| scroll-linked values, in-view | scroll source track | 4 |
| enter/exit with keyed lists | presence machine | 3 |
| layout change, shared morph | `scene.commit` + modes | 5 |
| WAAPI acceleration | segment → `element.animate` | 5 |
| SVG path draw, attribute animation | svg stage adapter | 6 |
| bundle splitting | feature registry | 6 |
| timeline authoring | segment schedule + cursor | 4 |

### Drag and drop

| behaviour | mechanism | phase |
|---|---|---|
| drag lifecycle, activation constraints | input → drag → space | 2 |
| pointer capture, touch-action, cancel | `runtime/pointer` | **done** |
| droppable registry + measuring | `space` + rect cache | 2 |
| collision strategies | `space` (already ahead) | 2 |
| rect modifiers | constraint set | 2 |
| keyboard dragging | keyboard input adapter + spatial query | 3 |
| sortable order + sibling movement | `ordering` → `plan` | 3 |
| multi-container boards | two scenes + plan | 3 |
| overlay + drop animation | overlay stage + settle | 3 |
| auto-scroll, layout-shift compensation | frame job + plan adjustment | 3 |
| announcements, instructions, live region, focus restore | text from `space`, spoken by `core/platform` | 3 |
| multi-select drag | one drag, many plan entries | 6 |

## 14. Phases

| phase | content | gate |
|---|---|---|
| **0. Frame** | `runtime`: beats loop, rect cache, env, pointer; dependency and purity checks | **done**: reads precede writes (asserted + tested), one frame per tick on the manual loop, 75 tests, both checks green |
| **1. Tracks** | segments, policies, value types, writer, track, stage | **done**: reversal keeps velocity (exact value a frame later), 100 intent changes → one write, `present()` equals the settled value, 337 tests |
| **2. Stage + drag** | `<Stage>`/`useStage` in React, `createDrag`, dnd space/registry/collision | sortable rebuilt on stage+plan: 941 → ~200 lines with identical behaviour tests |
| **3. Presence + ordering** | presence machine, scene schedules, ordering → plan, overlay, announcements, autoscroll | 20-item staggered entrance; interrupted exit leaves no ghost; keyboard reorder announces position |
| **4. Input breadth** | keyboard adapter, scroll sources, in-view, pan/pinch, timeline | drag from a handle; scroll-linked track; timeline seek |
| **5. Layout + acceleration** | scene layout modes, shared ids, View Transition path, segment acceleration | two cards morph; interrupted morph; accelerated and JS traces identical |
| **6. Breadth** | SVG stage, feature registry, multi-select, `Reorder`, compat sugar | SVG path draw; bundle-size check; group drag |

## 15. Invariants

1. **State is the truth; tracks are outputs.** A track never becomes the source of a value state owns.
2. **One pass, three kinds**: read, compute, write — in that order, asserted.
3. **One writer per element**; one `transform` string per element per frame.
4. **A segment is a function.** Interruption samples it; acceleration hands it to the browser.
5. **No notification graph.** A pass is a full evaluation of a declared set.
6. **Presence asks, never guesses**: an element leaves when its tracks settle.
7. **A plan is data**, so ordering, boards, carousels and virtual windows are one model.
8. **The engine never speaks and never portals** — `core/platform` does both.
9. **`src/pure` has no DOM and no clock**; violations fail `pnpm check:purity`.
10. **The React surface never re-renders per frame**, except where a hook returns state.

## 16. Risks and mitigations

| risk | symptom | mitigation |
|---|---|---|
| intent derived too often | a re-render per pointer move | intents are functions evaluated in the compute pass; React re-renders only on component state |
| tracks evaluated out of order | a derived value lags a frame | registration-order evaluation; derived-reading-derived rejected |
| segment acceleration disagrees with JS | the same motion looks different | one trace test over both paths; accelerate only pure segments |
| scenes overlapping | two scenes animating one element | an element belongs to one scene; registration throws |
| layout limits discovered late | deep scaled subtrees stretch text | `position` default, `size` opt-in, children counter-scale; documented |
| drag/keyboard parity drifts | keyboard drag behaves differently | both are inputs to one `createDrag`; one conformance suite |
| presence never settles | a ghost stays because a track never reports | settle is observable on the stage |

## 17. What we deliberately do differently

| decision | instead of | buys | costs |
|---|---|---|---|
| state is the truth, tracks are outputs | a value cell as the source | no parallel reactivity, correct SSR, automatic interruption | no "read the eased value in JSX" without subscribing |
| per-frame pull | subscription graph | batching, glitch freedom, determinism | mid-frame staleness (documented) |
| beats with read/compute/write | eight fixed phases | no phase taxonomy; thrash impossible | jobs must declare a kind |
| scenes and modes | projection tree with lead/follow | ~600 vs ~2,900 lines; scroll/transform handled by measurement | no deep auto-correction; elements opt in |
| presence asks the stage | timeouts and modes | no ghosts, no late removals | an element must have a stage |
| drag is a motion primitive | two drag implementations | one pointer path, one settle, one overlay | `dnd → motion` |
| plan as the spatial model | per-domain strategies | five consumers, one model | a new concept to learn |

## 18. What exists now (phase 0-1)

| package | modules | tests |
|---|---|---|
| `@ui-kit/runtime` (new) | `frame.ts` (one loop, asserted ordering, demand driven, manual variant), `measure.ts` (rect cache, transform-agnostic rects, `canMeasureLayout`), `env.ts` (one `matchMedia` listener, viewport, dpr, SSR shape), `pointer.ts` (press → activate → move → release/cancel with capture, coalesced samples, velocity, activation constraints) | **75** (frame 22, measure 22, env 10, pointer 21) |
| `@ui-kit/motion` | `pure/segment.ts` (spring, tween, keyframes, inertia, instant), `pure/policy.ts` (resolution + defaults), `pure/values.ts` (units, hex/rgb/hsl, complex strings), `live/writer.ts` (channels → one string, will-change, `peek`), `live/track.ts` (continuity + re-segment), `live/stage.ts` (tracks, derived, one flush, `present()`, `rect()`, `request()`) | **337** (segment 42, values 27, policy 14, live 27, plus the 209 existing) |

Two checks became code, because a rule about the tree cannot be enforced from inside one package:
`pnpm check:deps` (the layered rule; `dnd → motion` is the one same-tier edge) and
`pnpm check:purity` (`src/pure` touches no DOM and no package; `src/live` imports only the foundation).
Both run in `pnpm verify`.

**Three decisions the implementation forced**, recorded because they change the contract:

1. **Registering a job is not standing demand.** The loop sleeps when nothing asks, so a stage whose
   intent reads a signal cannot notice a change on its own. The host says so: `stage.request()`. The
   alternative — every registered job scheduling a frame — burns frames on an idle page and makes
   `keepAlive` meaningless.
2. **Measurement never throws on a rotation.** A rotated, skewed or zero-scaled element has no box to
   invert, so `getClientRect` answers with the painted box and `canMeasureLayout(el)` is the loud signal
   for layout code. Rejected: throwing, which would let a rotated icon crash a drag.
3. **A cancel says why it happened by tolerance**, so `CancelReason` gained `"tolerance"` instead of
   reusing a vague `"context"`.

**Not yet built**: segment acceleration through WAAPI, the projection scene, presence over a scene, drag
and the plan, the React surface, the dnd engine. Next slice is phase 2: `<Stage>` + `useStage` in
`@ui-kit/react`, `createDrag` in the motion engine, and the dnd space/registry/collision/plan layer.

## Appendix — upstream facts this design was checked against

- **Motion 14.14.0** (`motion-utils` 431, `motion-dom` 5,073, `framer-motion` 9,574 lines): frame-loop
  ordering and demand behaviour; MotionValue semantics (30 ms velocity staleness, previous-frame value);
  the WAAPI eligibility list; the variant priority stack; projection's measure/scale correction and
  lead/follow; presence modes and keyed exit; the default-transition table.
- **dnd-kit 6.3.1** (`core` 4.9k, `sortable` 840, `modifiers` 120, `accessibility` 50,
  `utilities` 370): the per-move pipeline; measuring strategies and the ResizeObserver debounce;
  sortable transform maths and the active-item exception; overlay clone-on-unmount and drop-animation
  bail-out; announcements' text shape; the class-based sensor API.
- **dnd-kit 0.5 rewrite** (`main` branch): architecture evidence only — it reaches the same three layers
  (headless / dom / adapter) with plugins and a signal store.

Both libraries were read as **behaviour references**; §13 maps each behaviour to a mechanism of our own.


## 19. Phase 2, delivered

| what | where | tests |
|---|---|---|
| the live drag layer | `dnd/src/live/{types,space,controller,plan}.ts` | 284 in the package (21 space, 12 plan, 13 controller new) |
| the React surface | `react/src/stage.tsx`, `stage-hooks.ts` | 16 jsdom tests in `react/test/stage.test.tsx` |
| the seam between them | `core/test/engine-integration.test.ts` | 2 |

**The registry** (`createDragSpace`) is one id → one element → the roles it plays. A sortable row is
both a draggable and a droppable, so the two roles share the entry instead of competing for the key —
the first version threw on the second registration, which is exactly what a sortable list does. The
unregister removes one role and keeps the other, so a row that stops being draggable (a locked item)
still receives its neighbours' drags. Rects come from **one** cache per space, and the controller
shares it rather than creating a second: two caches would measure one element twice and invalidate on
two policies, which is the stale-rect bug wearing a new hat.

**The controller** is the object the old component wrote by hand. Its pipeline is the design's §9, in
order and once per move: tracker → sensor reducer → modifiers (once, with a measured frame) → session
→ collision from measured rects → order → one lifecycle event. On a scroll it invalidates the space,
re-resolves `over`, and republishes — the regression the old `sortable.ts` shipped with (measure once
at activation, then never again) now has a test that fails if the subscription is removed.

**The plan** is the spatial contract as data: `Map<id, {x, y}>` for every item that changes slot, using
the **measured slot pitch** (girth + gap from the neighbouring rects) so a CSS gap is honoured rather
than the row height. The active item is absent on purpose — it follows the pointer, and a plan entry
for it would make two subsystems write one transform.

**The React surface** is one component, not sixty: `<Stage as="div" intent={{ y, opacity }} policy={…}>`
creates a stage against the real node in a layout effect, feeds it tracks from the intent, and renders
`present()` as an inline style on the server (a server has no frame, so it renders the intent).
`useStage` is for hosts that own their markup; `useTrack` is the documented per-frame escape hatch.

**The integration test** is the one the design was missing: three real DOM rows, a real controller, a
real stage per row, and the manual frame loop. It drags row A onto row B, asserts the order and the
plan (`b ` at `-100 px`), applies the plan through a tween track, advances two frames, and asserts the
displaced row is *mid-tween* and then landed while the active row never left its neutral transform.
Nothing in that sequence is a fake: the only stubs are jsdom's two missing features, layout and
`PointerEvent`.

### What the phase proved about the design

1. **The plan is the right abstraction.** The controller produces it, the stage consumes it, and
   neither knows about the other — the integration test is the whole wiring, in ~40 lines.
2. **One cache is not a detail.** The first wiring had the controller create its own; sharing the
   space's was a two-line change that removes a class of disagreement, which is why it is a contract
   method rather than a convention.
3. **The React adapter needs the engine's pure helpers as public exports.** `composeOrigin` had to
   leave the private half of the writer, because `present()` composes two strings and the adapter
   renders them. That is the shape of every future adapter.


## 20. Phase 3: groups and presence

Two capabilities, both of which the design called scene-level, and both of which turned out to need
**no engine change at all** — which is the strongest evidence that the model was right.

**Groups** (`motion/src/live/group.ts`, 418 lines). A group is a schedule over child stages, not a new
animation system: each child keeps its own stage, tracks and intent, and the group decides *when* a
child's intent may change. The gate is a lookup (`group.targetOf(key, "y")`), so the group never
reaches into a track and the engine needed no hook for it. `play(target, { stagger, delay, direction,
when })` releases children one per scheduled frame, supports "before children"/"after children"
against the group's own stage, and a second `play` mid-flight **retargets**: released children
re-segment from where they are, held ones follow the new schedule. Rejected alternative: queue the
second play, which makes a fast open/close/open feel laggy.

Two jobs, and the beats do the work: `compute/intent` opens gates *before* the child stages sample, so
a released child starts its segment in its own scheduled frame; `compute/commit` reads `settled`
*after* they sample, so a child told to move is not counted as landed on the frame it was told.

**Presence** (`motion/src/live/presence.ts`, 399 lines). Membership is a diff of a key list; a leaving
key stays listed until **its stage reports settled**, never on a timeout — so an interrupted exit
cannot leave a ghost, and a zero-duration exit is removed on the next frame instead of 200 ms later.
A key that comes back mid-exit is revived and never removed. `sync`/`wait`/`keep` are three ordering
policies over one machine rather than three mechanisms: `keep` holds the leaving entry in its old slot,
which is the thing upstream's `popLayout` hacks together with absolute positioning. Reads happen in a
`commit`-beat write job, because the settle is only observable after the stages have sampled and
written — and because the callback unmounts an element.

The single-element `createPresence` from phase 0 stays where it is: it owns a progress number for one
element, and the list owns keys. Two different jobs, and the doc says so in both files rather than
pretending one replaces the other.

**What a host must get right** (documented, and the reason the design put presence in the engine at
all): the exit intent has to be current in the same render as `sync`, and `onSettled` has to be treated
as a state change, because in `wait` mode the held keys start in that callback.


## 21. Phase 4: gestures, and the sortable list rebuilt on the engine

**Gestures as state** (`motion/src/live/gesture.ts`, 471 lines). Hover, press and focus are reported as
a triple the host's intent function reads — not as a prop family. Three rules are written once instead
of once per component: a touch pointer never hovers (a finger that is down is not a mouse that is
over); a press that started inside keeps the element hovered while the pointer drifts out (otherwise
every button flickers the moment you move a pixel); and focus means `:focus-visible`, decided by
"the last input was a key" *and* the platform, because jsdom answers `matches(":focus-visible")` for any
focused element and a UA cannot be trusted to be honest about modality. `onChange` fires once per real
change with one object identity per change, so the same object is a `useSyncExternalStore` snapshot.

**The sortable list, rebuilt** (`core/src/components/sortable-engine.ts`). 941 → 811 lines (765 → 670
excluding comments), and the reduction is not the point: what moved out is the *runtime*. The drag
session machine, activation and pointer capture, the measure-once-at-activation policy, collision and
the prospective order, the per-item motion record with its supersede token, the transform string
writer and the frame scheduling are all engine calls now. The 670 code lines that remain are the prop
schema, the ARIA view, the keyboard path and the ref→stage reconcile seam — the parts that genuinely
belong to a component.

Kept deliberately: the old component still ships. It is deleted when every host has moved, not before —
the plan's own rule from §5, applied to itself.

Two contract gaps the rebuild exposed, both of which the next slice should close:

| gap | consequence | fix |
|---|---|---|
| `DragController.plan()` has no orientation and always answers vertically | a horizontal list calls `sortablePlan({ orientation: "horizontal" })` itself | add `orientation` to `DragControllerOptions` |
| `DragSnapshot.phase` is `idle \| dragging \| settling` — no `pending` | a press under the activation distance is invisible, where the old component exposed it | add the phase, and let the controller report the press that has not travelled yet |

Both are additive, and both were found by building a real consumer on the engine rather than by
reading the contract — which is the argument for having built the consumer this early.

## Where the project stands

| phase | state |
|---|---|
| 0 frame, cache, environment, pointer | **done** (79 tests) |
| 1 segments, policies, value types, writer, track, stage | **done** (398 tests in the package) |
| 2 drag registry, controller, plan; React `<Stage>`/`useStage`/`useTrack`/`useReducedMotion`; the end-to-end integration test | **done** (284 dnd, 280 react) |
| 3 groups (stagger/delay/direction/when, retargeting) and the keyed presence list | **done** (in the 398) |
| 4 gestures, and the sortable list rebuilt on the engine | **done** (14 tests in core) |
| 5 layout: scene, `layout`/`layoutId`, scale correction, crossfade | **not started** — the design is §7 |
| 5 acceleration: segments handed to WAAPI, with demotion | **not started** — the design is §6 |
| 6 scroll-linked values and in-view | **not started** |
| 6 SVG stage, feature bundles (LazyMotion equivalent), multi-select drag, `Reorder`, Motion/dnd-kit compat sugar | **not started** |

Totals: **3,890 tests** across 15 projects, all green; 62 owned capabilities, 0 absent; every gate in
`pnpm verify` that does not depend on the pre-broken docs generator passes. The engine is
**delivered for everything a component kit needs today** (entrances, exits, groups, staggers,
interruption, drag and drop, sortable), and **still missing the scene** — layout animation and
scroll-linked motion — which is the largest single remaining item and the one the next phase should
open with.


## 22. Phases 5-6: layout, acceleration, scroll, SVG

Four capabilities that the design called "the expensive part", delivered against the same model with no
new concepts:

| module | what it adds | tests |
|---|---|---|
| `live/scene.ts` (788 lines) | **layout animation as a scene**: `commit(run)` is one measure → mutate → measure → invert → animate-to-identity pass, with `position` / `size` / `shared` modes, counter-scaled children, and an interrupted projection starting from the **displayed** box | 26 |
| `live/waapi.ts` (494) | **acceleration**: a whole segment becomes two endpoint keyframes plus a `linear()` easing generated from the segment's own curve, with adaptive stop placement, an eligibility rule, and demotion to the JS sampler | 18 |
| `live/scroll.ts` | **scroll-linked values and in-view**: sampled in the read pass (a scroll event lands a frame late), with a per-frame fallback when the document has no `IntersectionObserver` | 17 |
| `live/svg.ts` (879) | **the SVG stage**: attribute names written unitless (`r="12"`, never `r="12px"`), transforms on the element's own `transform` attribute, path drawing from `stroke-dasharray`/`dashoffset` | 22 |

Two of these answer a question the design asked and could not settle from reading upstream:

- **How many stops does a spring need?** Evenly spaced stops need ~100 for a stiff spring to stay under
  half a pixel; **adaptively placed** stops (split the interval whose probe strays furthest from its
  chord) need 32 to reach 0.25 px. The measured numbers are in the module's header, and the equivalence
  test drives both paths over 97 progress points.
- **What does an interrupted projection read?** Not the layout box — the **displayed** box. The scene
  measures the painted rect for an element that is mid-projection and the layout rect otherwise, which
  is the difference between "the second animation starts where the eye is" and a visible snap.

Three contract gaps the slices reported, and what was done:

1. **Two private process loops** (the stage and the scroll source each lazily created one). Fixed: one
   `live/frame.ts` exports `processFrameLoop()`, and both use it. Two loops mean the read-before-write
   guarantee stops being one guarantee.
2. **`createStage`'s writer is not injectable**, so the SVG stage repeats ~250 lines of stage machinery.
   **Not fixed** — it is a refactor of a file that now has 22 tests and no other consumer is asking;
   recorded here with the seam (`StageOptions.writer`) so it is a decision rather than an oversight.
3. **The scene's limits are real and documented**: only the nearest `size` ancestor is counter-scaled
   (a size child of a size parent double-corrects, deeper subtrees stretch), a rotated/skewed element is
   skipped, `shared` is entering-only, and an element keeps an inline identity transform after its first
   projection — which means a `position: fixed` descendant inside a projected card stops being
   viewport-fixed. That last one is the limitation a user would actually hit.


## 23. The last two slices: multi-select drag, and the compatibility bridge

**Multi-select drag** (`dnd/src/live/multi.ts`, 280 lines). One controller, one drag, many travellers.
The travelling set is frozen at `start` — the whole selection when the press lands inside it, and *just
the pressed item* when it lands outside (the standard behaviour, and the one every host forgets). Every
travelling item takes the same delta through the plan, so the block keeps its relative layout, and one
drop reports the primary target once plus every id that moved.

The interesting part is what it did **not** need: the controller's contract was sufficient. Cargo is a
plan question, not a drag question, so `createDragSelection` reads the same snapshot a host reads and
writes plan entries a host would write. It adds no listeners and schedules nothing — the host pulls
`plan()` in its own read pass. That is the clearest evidence yet that the split is in the right place.

**The compatibility bridge** (`react/src/compat.tsx`, 1,861 lines). A host coming from framer-motion or
dnd-kit can move without rewriting its components: `motion.div` with `initial`/`animate`/`transition`/
`variants`, `whileHover`/`whileTap` (fed from the gesture state, so a hover does not re-render React),
`AnimatePresence`, facade `useMotionValue`/`useTransform`/`useMotionTemplate`; and `DndContext`,
`useDraggable`, `useDroppable`, `useSortable`, `SortableContext`, `DragOverlay` over one space and one
controller.

It is a bridge **with holes, and the holes are the deliverable**: 25 documented gaps in the module's
header, each of which either throws a `TypeError` naming itself or is listed as refused
(`repeat`/`delay`, `layout`/`drag`/`whileInView`, variant propagation, `popLayout`, sensor classes,
foreign strategies, keyboard drag, announcements, autoscroll, drop animation). A bridge that maps an
unsupported prop onto something that silently behaves differently is worse than no bridge — it moves the
surprise into production.

## The final state

| | |
|---|---|
| **tests** | **4,014** across 15 projects, every suite green |
| **capabilities** | 67 owned, 3 adapted, **0 absent** — every entry names the package and export that provides it, and `pnpm capabilities` imports the package to prove it |
| **gates** | `check:deps` (layered dependency rule, cycle check), `check:purity` (pure code touches no DOM and no package), `check:exports`, `check:size`, `capabilities` — all green; `coverage` green on every package |
| **engine size** | ~11,000 lines of source across `runtime`, `motion`, `dnd`, the React surface and the rebuilt sortable, against ~21,400 in the two upstream libraries |
| **the one red project** | `apps/docs-next`'s generated `framework-examples.ts`, broken at the base commit before this work started |

### What is covered, by the two libraries' own vocabulary

- **Motion**: values and derivation (as facades), springs/tweens/keyframes/inertia, interruption with
  velocity, keyframes with times and per-segment easing, `linear()` acceleration with demotion, variants
  and group orchestration, presence with keyed exits, gestures (hover/press/focus), layout animation with
  `position`/`size`/`shared`, scroll-linked values and in-view, SVG attributes and path drawing,
  reduced motion, SSR first paint.
- **dnd-kit**: registry, sensors-as-inputs (pointer + keyboard), activation constraints, collision,
  modifiers, sortable order and per-item plan, boards/multi-container maths, overlay, auto-scroll policy,
  announcements, and a sortable component rebuilt on it.

### What is deliberately not there

`LazyMotion`-style feature bundles (a bundler feature; the subpath split reaches the same place),
View Transitions integration, WebGL renderers, `oklch` JS interpolation (upstream cannot do it either),
and the 25 compat gaps above. Each is a written decision with its reason, not an omission.


## 24. The examples: 20 experiments, in the repo's own examples package

The engine's user manual is not a document — it is `examples/experiments/`, twenty runnable React
examples, mounted by a gallery page inside the playground that already existed (`/?experiments`). No
new app, no new package: the examples package is where examples live here, and the playground is the
app that can already mount motion and dnd.

| group | examples | what they answer |
|---|---|---|
| **motion** (9) | presence, stagger, layout-morph, layout-reorder, gesture, drag-bounds, scroll, svg-path, spring-lab | how do I do X with this engine — including the awkward parts: a measure/mutate/measure pass, a `{ length }` for SVG without `getTotalLength`, a group that retargets on replay |
| **dnd** (9) | sortable-list, sortable-grid, handle, kanban, cross-list, overlay, multi-select, keyboard, modifiers | the shapes a person asks for by name: a board, a drag handle, dragging between two places, a lifted overlay, a selection |
| **compat** (2) | framer-shape, dndkit-shape | the same engine behind the props a framer-motion or dnd-kit host already has on disk |

**Why examples and not a gallery app.** The kit has one place for examples and one app that mounts them.
A second app would be a second build, a second dev server and a second thing to keep in step — and the
fixture pages next door answer a different question (this component in four frameworks) with the same
mechanism.

**The gate the gallery needed.** Twenty files that nothing imports will rot.
`examples/experiments.test.tsx` mounts every one under StrictMode, asserts it rendered its own
`data-example` root, and tears it down. It is deliberately shallow: jsdom cannot judge a drag or a morph,
and a suite that pretends to would fail for reasons nobody can see on screen. What it proves is that the
wiring is live, which is what rots first in a file nothing imports.

**What the examples found in the engine** — reported by the person writing the example, not guessed at:

| gap | the example that hit it | consequence |
|---|---|---|
| no way to launch a track from a gesture's `(value, velocity)` | `motion-drag-bounds` | drag-then-throw is hand-rolled: `jump()` zeroes velocity, so momentum comes from a sampler the example owns. `track.launch()` or a `createDrag` primitive would remove it |
| a policy is resolved **at registration** | `motion-spring-lab` | retuning a spring means a new stage per throw; re-resolving per segment costs a switch per frame, so it is a trade to make deliberately |
| the WAAPI driver's demoted run samples but does not write | `motion-spring-lab` | the lab hands travel to its own sampler; the driver needs an owns-the-lane contract before it can be the sole writer |
| no cancel-and-land on a scene | `motion-layout-reorder` | unchecking mid-flight lets that pass finish |
| presence has no `detach(key)` and no phase-change notification | `motion-presence` | the host mirrors phases after `sync` |
| no process frame loop was exported | six examples | every engine API takes a `FrameLoop` while `createStage` defaulted to a private one — **fixed**: `processFrameLoop()` is public now |

That last row is the pattern worth keeping: the examples were not documentation written after the fact,
they were the first real consumers, and six of them hit the same missing seam within an hour.

## 25. The two seams the examples asked for: launch, and a scene that can be cancelled

Both were found by writing the examples, and both were implemented as engine code rather than
worked around in the example that hit them.

### `track.launch({ value?, velocity?, to?, policy? })`

A drag writes its track with `jump()`: the pointer owns the value, there is nothing to interpolate,
and no velocity a next segment should inherit. On release the host knows the two things the track
does not — where the element was let go and how fast — and the travel has to continue from there.
Before this, the only routes were re-targeting through `jump()` (velocity zeroed, so the throw is
gone) or sampling an inertia segment by hand inside a frame job. The `motion-drag-bounds` example
was doing the second, and the code was engine work sitting in a component file.

Three decisions inside it are worth naming:

- **Armed, not started.** A segment needs a start time, and the only clock a track trusts is the one
  the frame hands it. So `launch()` records the intent to travel and the next sample starts it at
  elapsed 0 — which is why the frame after a release reports the *release* value, not a value already
  advanced by however long the handler took.
- **The target can be locked against the intent.** A throw usually ends somewhere the host's state
  does not yet know about, so the intent still reads the release point. Without a lock the very next
  frame re-targets back and the throw is cancelled by the state that started it. The lock is the
  intent's value *at launch*: a host that really re-targets changes it, and the ordinary interruption
  rule takes over.
- **The curve can be the gesture's.** A lane's policy is resolved at registration, which is right for
  state-driven travel and wrong for a throw: the release wants inertia while the snap back on the
  same lane wants a spring. `policy` is resolved at launch, for that travel only — which closes the
  "policy fixed at registration" gap for the case that actually needed it.

### `scene.cancel({ land? })`

A layout projection in flight had no way to be stopped: unchecking a "animate the move" toggle let
the current pass finish, so the toggle did not mean what it said. `cancel()` stops every projection
now and settles the promises that were waiting. Its one real choice is what the elements are left
held by, and it is not obvious which should be the default:

- `land: true` (the default) puts every channel on its identity value, so the element sits at its real
  layout position and the next commit measures a clean box.
- `land: false` freezes the offset where it was — "hold this picture" — and the scene remembers the
  element is frozen so the next commit measures the painted box, since painted no longer equals layout.

Landing is the default because the alternative leaves an element permanently offset from its layout,
which is the limitation the scene already documents; a caller that wants the picture held can say so.

### Two defects the browser gate found while proving the above

Both were invisible to jsdom and to every unit test, and both would have been blamed on the engine:

1. **A flick was never a flick.** `pointerup` is a sample that does not move, so the velocity computed
   from the last two samples is exactly 0 — the release velocity was zero for every momentum consumer,
   in the most ordinary gesture there is. The tracker now keeps the last *movement's* velocity and
   decays it over a 60ms stillness window: a pointer that stops and then lifts reports a stop, and a
   pointer that lifts while moving reports the movement.
2. **The experiments' slot names collided with the kit's examples.** `examples/styles/base.css` styles
   generic names (`card`, `row`, `panel`, `thumb`) inside every `[data-example]` scope, because the
   component examples are composed against that vocabulary. The experiments live in the same scope, so
   the throw card came out styled as a kit card. Every experiment slot is now prefixed (`m-`, `dnd-`,
   `c-`), which is what the reference kit does for its own experiments, and the gate asserts the card's
   measured width so this cannot come back quietly.

The screenshots in `test-results/engine-examples/` are the gate's own output: `throw-release.png`,
`throw-momentum.png` and `throw-landed.png` are one throw, and `reorder-cancelled.png` is a layout pass
cancelled mid-flight with the rows landed.
## 26. The idle order: `DragSnapshot.order` stops being a memory of the last drag

The gap, as recorded in the review: an idle controller reported `order: []` until a drag had measured the
list, and after a drop it reported the order the *drag* resolved — so "the order the list would have" was
a memory rather than an answer, and a host rendering it had to special-case "before the first drag".

It is now derived, in three cases, each with a different source:

| state | the answer | why |
|---|---|---|
| nothing measured yet | the registered ids, in registration order | the registry already knows the order; it is a fact, not a measurement |
| after a drag was resolved | that order, minus ids that left the space | it is what the host was told, and what the plan used |
| after a cancel | the order the drag started from | a cancel means *as if the drag never happened* |

Two decisions inside it matter more than the feature:

- **The controller keeps its own resolved order instead of reading the session's.** The session's
  `context.order` is reset by `setItems` on every registry measurement, so reading it made the idle
  snapshot disagree with the `end` event that preceded it. Two copies of "the order" were the actual
  problem; one of them is now the answer and the other is internal bookkeeping.
- **Nothing measures earlier than before.** The first attempt requested a frame per registration so a
  newly mounted row would be measured; two suites caught it — a measurement before the host has laid the
  element out caches the zero box, and the compat bridge then reported a droppable's rect as `0,0,0,0`
  forever. The order needs no measurement at all (a new id is appended in registration order), so the
  fix touches no timing. What it did expose is a real cache bug: a zero box was cached like any other,
  so an element that mounted before its layout stayed permanently zero-sized. The space no longer
  caches a zero measurement, and a cached rect carries the registry version it was measured under, so a
  registration forces the next read to measure again.

The idle snapshot is memoised, because hosts put it in dependency arrays: repeated reads with the same
list return the same object. It is derived in the `snapshot` getter rather than updated on registration,
because a host-owned space can change without the controller being told.

Seven tests pin it (the idle answer before a drag, after a drop, after a cancel, a row added while idle,
a row removed while idle, a host ordering followed with no drag in flight, and the object identity), and
two existing expectations had to change because they encoded the old behaviour — which is the honest
signal that a contract moved rather than a test being bent.