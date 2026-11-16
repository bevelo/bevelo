# Foundation: the gap, the plan, and the stability policy

Measured, not estimated. The reference kit ships a foundation layer under
`packages/core/src/foundation/`; this kit has a fragment of it, and several of the fragments are
narrower than the thing they replace. That is what "many features are the crippled version" means in
numbers:

| domain | reference | ui-kit | state |
|---|---|---|---|
| canvas | 858 | — | missing |
| color | 990 | 351 | partial: no gamut, no conversion beyond hsv, no oklch, no comparison |
| date | 982 | — | missing (the date package has its own subset) |
| direct-manipulation | 2,963 | — | missing |
| disclosure | 100 | — | missing |
| drag-and-drop | 2,683 | — | provided elsewhere by `@ui-kit/dnd` (a different design, not a port gap) |
| focus | 1,595 | — | missing |
| forms | 2,076 | — | missing |
| gauge | 216 | 124 | partial |
| image | 264 | 191 | partial: no crop maths, no EXIF-aware orientation, no srcset |
| kernel | 6,963 | — | provided in a different shape by `component.ts`/`machine.ts`/`signal.ts` |
| lists | 6,780 | — | missing (components carry private copies) |
| motion | 1,891 | — | provided by `@ui-kit/motion` |
| number | 810 | 193 | partial: no significant-digit formatting, no locale, no step snapping helpers |
| platform | 3,232 | 251 | partial |
| popups | 7,526 | — | missing (positioning/the positioning engine has a subset) |
| preferences | 902 | — | missing |
| selection | 1,102 | — | missing |
| shortcuts | 524 | — | provided by `@ui-kit/shortcuts` |
| storage | 409 | 191 | partial: no versioned migration, no namespacing, no ttl |
| text | 1,430 | 127 | partial: no tokenising, no measurement, no casing, no line breaking |
| **total** | **44,296** | **1,298** | **3%** |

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

Wave 3 (canvas, disclosure, gauge/image completion, kernel-as-facade) and wave 4 — **the wiring wave**, where
`select`/`combobox`/`listbox`, `resizable`, `image-cropper`, `carousel`, `calendar`, `dialog`, `popover` and
`tooltip` move onto these modules and their private copies are deleted. Until that wave lands the gap is real
but invisible to a user, which is why the plan puts it last: a foundation nobody consumes is a second
implementation with better comments.
