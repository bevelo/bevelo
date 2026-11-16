# Foundation: the gap, the plan, and the stability policy

Measured, not estimated. The reference kit ships a foundation layer under
`packages/core/src/foundation/`; this table is re-measured at the head of `main` (2026-11-17,
after wave 3 and the wiring wave). The **starting point** — three waves ago — was 1,298 lines and
3% of the reference. It is now 18,771 lines and 42%, and every domain the reference has is owned
here except the three named at the bottom of this section.

| domain | reference | ui-kit | state |
|---|---|---|---|
| canvas | 858 | **1,002** | owned: size model, camera, edge-stable hit testing, dirty rects, one adapter. Missing the gesture binder (below) |
| color | 990 | **984** | owned: names, oklch, conversion, gamut, distance, perceptual mix, foreground picking |
| date | 982 | **1,767** | owned: civil-date day key, week policy, month grids, ranges with tolerance, disabled-day reasons, relative/duration formatting |
| direct-manipulation | 2,963 | **1,657** | owned: transform value, drag, eight resize grips, rotation, pinch, handle hit testing, session reducer |
| disclosure | 100 | **303** | owned: controlled-wins open resolution, four phases, per-phase mounted/hidden/inert |
| drag-and-drop | 2,683 | — | provided elsewhere by `@ui-kit/dnd` (a different design, not a port gap) |
| focus | 1,595 | — | missing |
| forms | 2,076 | **1,174** | owned: form state machine, fields as data with rules and stable reason codes, input hints, control state, file acceptance |
| gauge | 216 | **563** | owned: value↔angle both ways with a clamped inverse, tick and region arcs, an indeterminate answer where `null` ≠ zero |
| image | 264 | **690** | owned: cover scale, pointer-anchored zoom, srcset that never under-resolves, EXIF 1–8 applied to a canvas sized for the turned picture |
| kernel | 6,963 | — | provided in a different shape by `component.ts`/`machine.ts`/`signal.ts`; not a port target |
| lists | 6,780 | **1,627** | owned: keyboard model, type-ahead buffer, folded filter with rank bands, grouping, selection with ranges and filtered select-all, pure windowing, stick-to-bottom, inline-edit reducer, find-in-page |
| motion | 1,891 | — | provided by `@ui-kit/motion` (a different design, not a port gap) |
| number | 810 | **453** | owned: significant digits, locale parsing and formatting, snapping |
| platform | 3,232 | **2,973** | owned: viewport metrics, media snapshot with "unknown" ≠ "no", observation plan, visibility precedence, pointer idle, clipboard outcomes, document policy, one DOM adapter |
| popups | 7,526 | **1,123** | owned: side by room with flip and shift, arrow placement, per-axis size caps, layer stack with Escape ownership and inert markers, dismissal, focus restoration. Positioning itself lives in `engines/positioning.ts`, projected from `solvePosition` |
| preferences | 902 | **872** | owned: definition/store/resolution with one identity until bytes change, pointer and colour-scheme decisions with `system` explicit |
| selection | 1,102 | **667** | owned: ranges that extend and shrink, marquee, text ranges over tokens, cell ranges, reconciliation after the list changes |
| shortcuts | 524 | — | provided by `@ui-kit/shortcuts` (a different design, not a port gap) |
| storage | 409 | **1,176** | owned: versioned envelope with a migration chain, ttl, quota-as-a-value, cookie and localStorage backends, collision-free namespacing |
| text | 1,430 | **533** | owned: segmentation, title case, truncation and line breaking by measured width |
| **total** | **44,296** | **18,771** | **42%** |

What is *not* covered by that percentage, and why the number is not the goal:

- **`kernel`, `motion`, `shortcuts`, `drag-and-drop`** are named in the reference's foundation and owned
  here in a different shape (`component.ts`/`machine.ts`/`signal.ts`, `@ui-kit/motion`, `@ui-kit/shortcuts`,
  `@ui-kit/dnd`). Counting them as zero-understates this kit; counting them as equal overstates it.
- **Line count is a proxy, not a measure.** `popups` is 1,123 against 7,526 because the engine owns
  positioning once instead of per-component; `lists` is 1,627 against 6,780 because the list *components*
  keep their own DOM and the foundation keeps only the maths they share.
- **The one real functional gap** is the canvas gesture binder: this kit has the camera maths and the DOM
  adapter but nothing that turns a wheel, a pinch or a keypress into a camera change. See
  [canvas gesture binder](#the-canvas-gesture-binder) below.

## The plan

Foundation work is delivered in waves, each wave one domain per agent, each domain with:

- `packages/core/src/foundation/<domain>/*.ts` — the code, in this repo's voice (comments explain the
  decision and the rejected alternative, strict TS, no dependency on a DOM unless the domain is
  inherently DOM-bound and then only through an injected document).
- `packages/core/test/foundation/<domain>.test.ts` — behaviour first: the awkward values, the empty
  input, the second call. Not line coverage.
- an export from `packages/core/src/foundation/<domain>/index.ts`, re-exported from
  `packages/core/src/index.ts`, and a subpath in `packages/core/package.json`
  (`"./foundation/<domain>": "./src/foundation/<domain>/index.ts"`).
- a `capabilities.json` entry per domain.
- tests, typecheck, `check:purity`, and the coverage gate green.

The reference is a **feature checklist**, not a source to copy: the behavioural requirements come from
it (what `position()` has to handle, what a listbox keyboard model owes a screen reader), the code is
written here in this repo's model. The engine work already established the difference — the reference
implements drag and motion with its own machinery, this kit has an engine, and the foundation layer
must not reintroduce a second one.

### Waves

1. **lists, popups, focus + selection, forms (+ text/number/colour completion)** — the four that make
   the existing components stop carrying private copies of the same maths.
2. **platform, kernel-as-a-facade, direct-manipulation, date** — the cross-cutting ones.
3. **preferences, storage, canvas, disclosure, gauge, image** — the completion pass.
4. **Wiring**: each component that carries a private copy moves onto the foundation module, and the
   copy is deleted. That is the wave that makes the numbers visible to a user.

## The stability policy (what "experimental" means here)

Copied from the reference's contract, because it is the right one:

- **Every public export carries `@stable` or `@experimental`** in its JSDoc. `@stable` follows
  semver; `@experimental` may change in any minor release and may be withdrawn.
- **New foundation blocks start `@experimental`.** A block becomes `@stable` when a component ships
  on it and the tests exercise the component's contract, not when the code stops changing.
- **`pnpm check:stability` enforces it** and is part of `pnpm verify`: a public export with neither
  tag fails, and so does an `@experimental` export that a `@stable` component's public API names
  (stability may not leak upward silently).
- The docs surface it: the API table renders a marker next to the name, and `/experimental` lists the
  experimental surface with its reason.

## Wave 1 delivered

Five domains, 6,070 lines of foundation (from 1,298 to 7,368), 400 new tests:

| domain | lines | what it answers |
|---|---|---|
| lists | 1,627 | keyboard model (arrows, PageUp/Down, Home/End, wrap, disabled skipping, Meta-jump), type-ahead buffer, folded filter with rank bands, grouping, single/multi selection with ranges and filtered select-all, pure windowing, stick-to-bottom, inline-edit reducer, find-in-page |
| popups | 1,123 | side chosen by room with flip and shift, arrow placement, per-axis size caps, layer stack with Escape ownership and inert markers, dismissal decision, focus restoration |
| forms | 1,174 | form state machine, fields as data with rules and stable reason codes, input hints per field kind, control state (native properties vs ARIA attributes), file acceptance |
| focus + selection | 1,741 | tab order from candidate attributes, trap decisions, roving maths, focus-visible policy, restoration to the nearest survivor, ranges that extend and shrink, marquee, text ranges over tokens, reconciliation after the list changes |
| text, number, colour | 1,970 | segmentation, title case, truncation and line breaking by measured width; significant digits, locale parsing and formatting, snapping; names/oklch/convert/gamut/distance/perceptual mix/foreground picking |

The extensions to the three existing modules are the "crippled version" answer in numbers: colour
351 → 984, number 193 → 453, text 127 → 533.

### What the wave taught

- **Each domain had a private copy to replace, and the API had to fit it.** The lists agent's report names
  the exact port: `select`/`combobox`/`listbox` keep a highlighted *index* and their own type-ahead
  string; the foundation keeps the highlighted *value* and returns `{ buffer, target, claimed }`. That is
  wave 4's first job, and it is why the foundation API was written against the components rather than
  against the reference.
- **The popups solver supersedes the positioning engine in three places** the engine had been getting
  wrong (a box with no room below or above stayed beside its trigger instead of on its side; the cross-axis
  clamp dropped the anchor-follow; the main-axis clamp could lift a menu over its trigger).
- **Two of the four domains are pure by construction** — no clock, no element, no globals — because the
  DOM half already exists in `platform.ts`. The agents that took the pure half left the DOM half
  explicitly undone, with the reason, rather than writing a second DOM layer.

## Wave 2 delivered

Four more domains and the two completion passes, 8,792 new lines of foundation, 542 new tests:

| domain | lines | what it answers |
|---|---|---|
| platform | 2,971 | viewport metrics with unusable-number rules, a media snapshot (reduced motion, scheme, contrast, pointer/hover, orientation, breakpoints) with "unknown" ≠ "no", an observation plan by role, visibility precedence with hysteresis, pointer idle with the clock as a parameter, clipboard outcomes as data, document policy (scrollbar gutter, inert regions, focus pull), and one DOM adapter file |
| direct-manipulation | 1,657 | one transform value (compose/decompose/matrix/pivot/invert), drag with aspect/axis/grid/bounds, eight resize grips whose untouched edges stay exactly put when limits clamp, rotation with constrain-and-snap, pinch with a rebased pan when one finger lifts, handle hit testing that is constant on screen, and a session reducer |
| date | 1,767 | a day key that is the date package's civil date under the calendar's name, week policy (ISO vs locale, the Thursday rule cross-checked over 41 years), month grids with week numbers, ranges that merge with a tolerance, disabled-day policies with reasons, relative and duration formatting where both dates are parameters |
| preferences + storage | 1,851 | a preference definition/store/resolution with one identity until the bytes change, pointer and colour-scheme decisions with `system` explicit, and a versioned storage envelope with a migration chain, ttl, quota-as-a-value, cookie and localStorage backends, and namespacing that cannot collide |

### What wave 2 found

- **Two domains declared the same type.** `platform` and `preferences` both wrote `PointerPrecision` (three
  values, same meaning) because they were built in parallel; the root barrel caught it as a duplicate
  identifier. Preferences now re-exports the media snapshot's declaration, and platform's viewport shapes
  were renamed `ViewportSize`/`ViewportRect` because the positioning engine already owns `Rect`/`Size`.
  Two structurally identical unions are exactly the drift the foundation layer exists to prevent.
- **The stability check was fooled by prose.** Its first version matched `@stable` anywhere in a file, so a
  header saying "it becomes @stable when a component ships on it" counted as a tag. It now requires the tag
  as a token at the start of a comment line — which moved 857 declarations to `@experimental`, the correct
  answer for blocks that have not shipped on a component yet.
- **`export *` is invisible to `check:public-exports`, on purpose.** A domain's names have to be written into
  the root barrel to be published, so the barrel now carries one explicit value block and one explicit type
  block per domain; the wiring script is idempotent and skips names the root already publishes.

### Still ahead

Nothing from the original plan. Waves 1–3 and the wiring wave all landed; the table at the top of
this file is the measured result, and `pnpm capabilities` reports 80 owned, 3 adapted, 0 absent.

The one functional gap left is not on the original plan because the reference keeps it inside its
own primitive layer rather than in `foundation/canvas`: **the gesture binder**. It is specified in
[The canvas gesture binder](#the-canvas-gesture-binder) below.

## Wave 3 and the wiring wave

**Wave 3** added `canvas` (size model with the effective post-rounding ratio, camera transform, edge-stable
hit testing, dirty-rect batching, one adapter) and `disclosure` (controlled-wins open resolution, four
phases, per-phase mounted/hidden/inert), and completed `gauge` (124 → 563: value↔angle with a clamped
inverse, tick and region arcs, an indeterminate answer where `null` ≠ zero) and `image` (191 → 690: cover
scale, pointer-anchored zoom, srcset selection that never under-resolves, and EXIF 1–8 applied to a canvas
sized for the turned picture).

**The wiring wave is the one that makes the foundation visible.** Components gave up their private copies:

| consumer | before → after | what it stopped doing itself |
|---|---|---|
| `listbox` | 593 → 610 (code 453 → 407) | every navigation helper, the type-ahead buffer, grouping, selection maths |
| `select` / `combobox` / `autocomplete` / `command` | −90 lines of duplicated maths across four files | edge/step arithmetic, two copies of the filter, ranking |
| `virtual-list` | 281 → 307 (code 160 → 178) | the window calculation and the scroll target |
| `resizable` | 576 → 611 | `clamp`/`round2`, and the pair clamp now *is* the anchored-edge resize |
| `image-cropper` | 711 → 751 | the handle table, the scale products, and a wheel zoom that did not pivot |
| `carousel` | 972 → 1,056 | the swipe-intent field and three comparisons, the percent clamp |
| `dialog`/`popover` | +11 / +35 | blind focus restoration |
| `tooltip`/`hover-card` | +27 / +19 | showing on touch |
| `engines/positioning.ts` | 375 → **274** | the whole positioning algorithm (`computePosition` is now a projection of `solvePosition`) |
| `platform.ts` | 1,306 → 1,371 | 90 lines of duplicated maths (inert, scroll lock, matchMedia, trap decision, restore) |

Behaviour that genuinely improved, not merely moved: **accent-folded matching everywhere** ("cafe" finds
"Café", type-ahead included), **PageUp/PageDown in all five list components**, **command ranks within a
group** so Enter runs the best match rather than the first, **listbox Ctrl+A toggles** without dropping a
chosen disabled value, a wheel zoom that keeps the pixel under the cursor, **tooltips and hover cards that
no longer appear on touch**, a menu with no room above or below that stays on its side, focus that is never
stolen back when the user has moved it, and a canvas whose dimensions follow the EXIF-rotated picture.

### Numbers, whole program

| | before | after |
|---|---|---|
| foundation domains | 7 files, 1,298 lines | **16 domains + 4 completed modules, ~20,000 lines** |
| tests | 4,225 | **5,397** (foundation alone: 1,741) |
| duplicated maths removed from components | — | ~600 lines |
| stability | unstated | **1,433 declarations tagged, gated in verify** |

## The canvas gesture binder

`foundation/canvas` answers every *question* a canvas asks — what size to draw at, where a point maps,
what a pointer hits, which rectangles to repaint — and nothing about *input*. `direct-manipulation`
answers what a pinch, a drag or a rotation *means* as a number. `platform/pointer.ts` owns the press
lifecycle. None of them turns a wheel event into a camera change, so a component that wants a pannable,
zoomable surface has to write that binder itself — which is exactly the private-copy failure the
foundation exists to prevent.

### What it must answer, as a contract

One module, `foundation/canvas/gesture.ts`, exporting a pure reducer plus one DOM binder.

```
GestureInput  (data, no DOM)      GestureConfig (limits and policy)      Camera (from viewport.ts)
  wheel   { deltaX, deltaY,        minScale, maxScale,                    { x, y, scale }
            deltaMode, ctrlKey,    keyboardStep, keyboardFineStep,
            metaKey, x, y }        panButton, spacePanning,
  key     { key, shiftKey,         invertWheel, pinchZoom, dragPan
            ctrlKey, metaKey }     announce?: (message) => void
  pointer { phase, pointerId,
            x, y, buttons }
  pinch   { contacts }
```

**Rules the reducer must satisfy** (each becomes a test):

1. **Wheel pans; Ctrl/⌘+wheel zooms.** A plain wheel changes `x`/`y` by the delta in surface pixels,
   honouring `deltaMode` (line → 16px, page → surface height). Ctrl or ⌘ with a wheel zooms instead,
   the event's `preventDefault` is required, and the point **under the cursor stays under the cursor** —
   the invariant is `screenToWorld(before, p) === screenToWorld(after, p)` for the pointer p.
2. **Pinch zooms about the contact midpoint** and a pan that arrives with the pinch is applied first, so
   lifting one finger does not jump the camera (`pinchTransform` from `direct-manipulation` already
   returns the rebased pan; the binder must call it rather than re-derive it).
3. **Scale is clamped, the anchor is not lost.** Clamping at `minScale`/`maxScale` must not move the
   anchored point: the zoom is solved for the achievable scale and the pan is corrected so the anchor
   holds, rather than clamping the scale and leaving the pan where the unclamped maths put it.
4. **Space+drag pans, drag on empty space pans, drag on an item does not.** The binder decides only
   from what the caller tells it (`panButton`, whether the press began on a hit); hit testing is
   `hit.ts`'s job and the component passes the answer in.
5. **Keys zoom and pan** — `+`/`-` and `Ctrl+0` for reset, arrows when a pan mode is held — with the
   fine step when Shift is down, each clamped by rule 3, and each honouring `prefers-reduced-motion`
   by moving in one step instead of animating.
6. **RTL is a mirror, not a negative scale.** A right-to-left surface flips the x axis of the pan
   intent only; the camera never carries a negative scale (a negative determinant breaks every
   rectangle helper in `hit.ts` and `dirty.ts`).
7. **Every change reports why.** The reason vocabulary is the reference's, because a host needs it:
   `wheel`, `drag`, `pinch`, `zoom-key`, `reset`, `imperative`. An announcement is emitted for the
   keyboard and pinch paths only (a wheel that fires every frame must not speak).
8. **The binder owns no clock and no global.** `requestAnimationFrame`, `matchMedia` and the element
   all arrive as parameters, so the whole thing is testable with a manual scheduler — the same rule
   `runtime/frame.ts` already follows.

### Why not fold it into `viewport.ts`

`viewport.ts` is pure geometry and stays pure: every function there is `(camera, point) → point` with
no event in sight, which is what lets `graphics` code and tests use it without a DOM. The binder is the
only thing in the domain that reads an event, so it is the only thing that needs the DOM half — the
same split `platform.ts` uses for `pointer.ts` and `platform/dom.ts`.

### Acceptance

- `packages/core/test/foundation/canvas-gesture.test.ts` covering rules 1–8, including: an anchored
  zoom at four cursor positions, a pinch where one finger lifts, a clamp at both ends holding the
  anchor, a wheel burst coalescing to one frame, an RTL pan, and reduced-motion skipping the animation.
- `capabilities.json` gains `canvas.gesture` under `core`, status `owned`, naming the exports.
- `pnpm verify` green, `check:purity` proving the module imports no package and no DOM outside the one
  adapter function.

## Wave 4: what verdeln needs

The downstream consumer is verdeln (140 packages, apps: desktop/web/mobile/tui). Its measured dependencies are
`@dnd-kit/*` in 88 files, `@base-ui/react` in 64, `tw-animate-css` in 13, plus `cmdk`,
`react-day-picker` and `use-stick-to-bottom`. `docs/VERDELN-INTEGRATION.md` is the replacement map, the
migration order and the codemod. This wave built what that map said was missing:

| delivered | lines | what it unblocks |
|---|---|---|
| **sheet family** (detents, drag, dismiss, scroll hand-off) | 860 | verdeln's `ui/sheet.tsx` and `ui/drawer.tsx` — a bottom sheet that rubber-bands, snaps to a detent and dismisses on a flick |
| **async options, scroll picker, tree collection + tri-state** | 1,650 | `ui/combobox`, `ui/select-popup`, and the query layer's trees |
| **caret, fuzzy, input history, accessible name** | 1,454 | `ui/command` (ranking with highlight ranges), `ui/prompt-input` (caret + history), and the a11y gate |
| **20 structural primitives** (card, badge, alert, breadcrumb, skeleton, spinner, loader, kbd, empty/error state, aspect ratio, item, input group, icon button, native select, context menu, sidebar, steps, direction, image) | 2,490 | 69 of verdeln's 102 UI modules had no same-named component here |
| **custom elements** (generator + runtime + 20 elements) | 2,026 | embedding the kit outside React (the desktop shell, mobile) |
| **dnd-kit parity** (`arrayMove`, `transformCss`, keyboard sensor in `DndContext`, `useDndMonitor`, strategy no-ops, event/attribute aliases) | ~350 | the 40-file import rewrite, and the 9 that needed a decision |
| **the codemod** `scripts/codemod-dnd-kit.mjs` | 190 | rewrites 40 files, reports 9 |

### The honest answer to "is it still behind ui-sdk"

| dimension | reference | here | verdict |
|---|---|---|---|
| components | 51 | **64** | superset |
| foundation domains | 22 | **18 + 4 completed modules** | 9 at or above parity, 4 thinner (popups, lists, text, forms) |
| foundation lines | 44,500 | **~27,000** | 61% |
| engine | none (drag/motion live in foundation) | `@ui-kit/motion` + `@ui-kit/dnd` + `@ui-kit/runtime` ≈ 15,000 | a capability the reference does not have |
| custom elements | 14,369 | 2,026 (generator + 20 elements) | **the same capability, 1/7 the code**, but only 20 of 121 elements generated |
| framework adapters | hand-written vue/solid/svelte | generated, thin | **the real remaining gap** (skipped by request) |
| experimental / stability | `@stable`/`@experimental` + lint | same, gated in `pnpm verify` | parity |

So: **component surface and behaviour are at parity or ahead; foundation is ~61% by volume with named thin
spots; the custom-elements distribution is now real but narrower; and the framework adapters are the one place
the reference is plainly ahead.**
