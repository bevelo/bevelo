# Roadmap: what is left, and in what order

Target capability set: the 51 components of the reference kit (ui-sdk), plus the
foundations they need. Progress is tracked by batch, and a batch lands only when its
components are typed, accessible, tested and exported.

| batch | components | needs | state |
|---|---|---|---|
| 1 — foundations | signal, machine, render, component, react adapter | — | done |
| 2 — domains | motion, dnd, virtual, date (+ conformance suites) | — | done |
| 3 — data components | button, slider, calendar, sortable, virtual-list | domains | done |
| 4 — platform | layer stack, dismissal, focus trap, inert, scroll lock, announcer, portal | — | done |
| 5 — forms | input, textarea, checkbox, radio, switch, field, label, number-input, otp-input, password-input, file-input | — | done |
| 6 — disclosure | accordion, collapsible, tabs, toggle, toggle-group | roving | done |
| 7 — navigation | roving engine, toolbar, menubar, pagination, segmented-control, tree | — | done |
| 8 — display | avatar, separator, progress, meter, rating, timeline | — | done |
| 9 — overlays | dialog, alert-dialog, drawer, popover, tooltip, hover-card, toast, positioning engine | platform + motion | done |
| 10 — menus and picking | menu, trigger-menu, listbox, select, combobox, autocomplete, command, navigation-menu | platform + positioning | done |
| 11 — date family | date-picker, date-input, time-input, calendar | date | done |
| 12 — numbers and tokens | number-input, otp-input, password-input, token-input, file-input, color-picker, image-cropper | forms | done |
| 13 — layout | scroll-area, resizable, carousel, waterfall, tree | virtual + dnd + motion | done (no table/tree-grid yet) |
| 14 — navigation surfaces | navigation-menu | overlays | done (no breadcrumb: not in the target set) |
| 15 — docs and examples | examples per component (57), playground, docs site, API table generated from prop schemas | all | done |

## Rules that keep batches parallel-safe

1. A batch writes only its own files: components, their tests, and (for a foundation
   batch) the single shared file its spec names.
2. New components are exported by the integrator, in one commit, after the batch is
   green — so two agents never edit the barrel.
3. A batch that needs a layer which does not exist yet is blocked, not improvised:
   overlays wait for the platform layer, menus wait for overlays, the date family
   waits for the date-picker conventions that come with overlays.
4. Every component carries the same four things: typed props with defaults, one
   machine for its interaction (or none when there is no interaction), ARIA written
   once, and data-* attributes a stylesheet can rely on.

## What 'better than the reference' means per batch

| area | reference | here |
|---|---|---|
| dates | date objects + locale data | integer civil dates; Intl formatting; DST policy written down |
| virtualisation | measured-size map | prefix-sum index, scroll anchoring, bidirectional windows |
| drag and drop | React context + sensors | one machine, pointer and keyboard sensors as pure reducers |
| motion | CSS transitions + frame integration | injected clock, closed-form springs, presence as a state machine |
| overlays | per-component focus/scroll handling | one platform layer: stack, dismissal, focus trap, inert, scroll lock, announcements |
| forms | per-control ARIA | one shared control contract (label/description/error ids, invalid, disabled) |

## Done means

- `pnpm typecheck` 9/9 projects, `pnpm test` green, `pnpm capabilities` valid.
- Every component has an example in `examples/` and appears in the docs app.
- No component re-implements something a foundation package owns.
## Where it stands (2026-11-15)

> Historical record. The current state — component and test counts, what the gates check, and the
> gaps that remain — is in README.md and docs/GAP-ANALYSIS.md.

- 57 components, one per file in `packages/core/src/components`, matching every
  component in the reference set and adding sortable, virtual-list, calendar,
  time-input and waterfall.
- 1,320 core tests in 64 files; 133 motion, 113 dnd, 79 virtual, 77 date, 7 react.
- Every overlay runs on one platform layer, and every list-shaped surface shares the
  listbox option model. Roving focus is one engine (`engines/roving.ts`) for the eight
  groups that can express their contract as "a flat list of items"; the grid-shaped ones
  (calendar, tree, table, tree-grid, menu) still carry their own arrow handling, which is
  the next consolidation — it is not one engine yet, whatever an earlier draft of this
  line said.

## What is genuinely left

1. **examples and docs** — an example per component in `examples/`, and the docs app
   rendering them (the app exists and is generated from examples, so this is content,
   not architecture).
2. **adapters** — `@ui-kit/react` covers the component instance; custom elements and
   the other framework bindings are not written.
3. **adapter packages for library breadth** — `@ui-kit/date-fns` (token engine),
   layout animation (FLIP), which is the one `absent` capability a component would
   notice.
4. **table/tree-grid, breadcrumb** — not in the reference component list but usually
   expected; the primitives (tree, virtual, dnd) are in place.
## Audit results

Writing the examples audited every public API. docs/COMPONENT-BUGS.md records what came out
of it: two fixed during integration (the React adapter defeating portals; the docs API table
mapping), and a prioritised list of component bugs — covered dates in the calendar still
reachable by arrows, focusable content inside inactive carousel slides, an interactive crop
handle inside role=img, keyboard submit on a button, autocomplete stealing Home/End, and
others. None is architectural; each is small and gets a test that pins it.
## Audit fixes landed

Twenty of the findings in docs/COMPONENT-BUGS.md are fixed with tests that fail without
them: the calendar no longer lets arrows land on disabled dates, carousel slides are inert
while inactive, autocomplete only claims Home/End while open, a native submit button submits
from the keyboard, a closed popover has no dialog role, slider gained a controlled value and
an accessible name, React can now pass JSX into the twelve `Child[]` components, select can
express "controlled and empty", menu honours a controlled checked state and closes on Tab,
waterfall can scroll, virtual-list/waterfall use a correct list contract, scroll-area has no
dead tab stop, sortable has keyboard instructions and one-slot steps, date-picker syncs a
controlled open and respects disabled, resizable keeps sizes summing to 100 and reports an
achievable ARIA range, select clears from the keyboard, and listbox stops swallowing keys.

Still open: a visible autoplay pause control (WCAG 2.2.2), reference-counted carousel pausing,
accordion heading levels, controlled `switch` naming, `menu` typeahead buffering, a mouse
affordance on the date picker, generation of ids for SSR, and the `date-picker`/`command`
focus details listed in the audit.
## Closing the last four gaps

1. **Accessibility wrap-up** — carousel has a real pause/play control and reference-counted
   pausing (focus, hover and the control each hold a reason), accordion triggers are wrapped in
   a heading of a configurable level, switch/toggle take `ariaLabel`/`labelledBy` for icon-only
   use, and toast/textarea/picker names are overridable instead of hard-coded English.
2. **SSR-stable ids** — every component that owns ids takes `id`, and generated ids are only
   allocated on first use, so a server render and its hydration agree; two instances sharing an
   `id` is documented as a host error.
3. **The attaching layer** — `attach(definition, { root })` for behaviour on markup the host
   already wrote: no rendering, roles discovered through `data-<role>`, attributes and listeners
   restored on dispose. `attachedTabs` is the first behaviour on it (36 tests).
4. **Library breadth behind the contract** — `motion.layout` (FLIP: measure, run, invert,
   animate back, reduced-motion aware) moves from absent to owned; `date.tokens` moves from
   absent to adapted through the new `@ui-kit/date-fns`, which delegates to date-fns behind the
   date contract and loads it lazily.

Registry: **24 owned, 1 adapted, 8 absent** (`pnpm capabilities`).
## Drag and drop, finished

The three dnd capabilities that were listed as absent are now owned:

- **dnd.modifiers** — a modifier is a pure rect transform, so it lives next to geometry:
  `restrictToWindow`, `restrictTo`, `snapToGrid`, `axisLock`, folded by `applyModifiers`
  (order-sensitive by design) and wired into a sensor set with `withModifiers`, so collision,
  sortable order and the preview all see the constrained position.
- **dnd.multi-container** — `containerAt` (innermost wins), `insertionFor` (the same midpoint
  rule as sortable), `moveAcrossContainers` and `applyBoardMove`; the session stays
  container-agnostic and the board state is data.
- **dnd.sortable-animation** — the sortable component animates the gaps: displaced rows tween
  on the injected scheduler, a second move supersedes from the visible offset, reduced motion
  writes the final position without a frame, and `animateGaps={false}` restores the old
  instant behaviour.

Registry: **27 owned, 1 adapted, 5 absent**. Still deliberately absent: time-zone arithmetic,
virtualised headers for a table that does not exist, variant orchestration, gesture recognition
(it belongs to the sensors), and framework bindings beyond the two adapters.
## Complete

> Historical record of the batch that closed the roadmap; the counts below are that day's.
> Current numbers and gates: README.md. Current gaps: docs/GAP-ANALYSIS.md.

Every batch in this roadmap is done. The final state:

- **9 packages** — core (kernel, platform, two engines, attaching layer, 59 components),
  motion, dnd, virtual, date, date-fns, react, web, and the workspace's examples and two apps.
- **2,238 tests**, all green, and `pnpm verify` runs the four gates in order.
- **30 owned capabilities, 3 adapted, none absent**: token formatting (date-fns), framework
  bindings (the two adapters) and gesture recognition (dnd's recogniser) each name the package
  that owns them, and the registry validates that the claim matches the code.
- **40 audit findings**, all fixed or recorded as an explicit contract.
- **59 example modules** covering every component, rendered by both the docs site (whose API
  tables are generated from the components' prop schemas) and the playground.

The one thing deliberately not built: a framework binding per UI framework. Both adapters wrap
the same instance contract in about 40 lines, so a third would be a copy, not a design.