# verdeln integration: what has to be true before this kit replaces its UI layer

Measured on 2026-11-17 against `/Users/milo/work/verdeln` (140 packages, apps: desktop/web/mobile/tui).

## What verdeln uses today

| dependency | files importing it | what it does | our replacement |
|---|---|---|---|
| `@dnd-kit/core` + `/sortable` + `/utilities` | **88** | every drag surface: lists, boards, reorder | **`@ui-kit/dnd` + `@ui-kit/react/compat`** — the compat bridge already exposes `DndContext`, `useDraggable`, `useDroppable`, `useSortable`, `SortableContext`, `DragOverlay` in dnd-kit's shapes |
| `@base-ui/react` + `@shadcn/react` | **64** | the primitives under `packages/ui/src/components/ui` (126 files) | `@ui-kit/core` components + `@ui-kit/react` surface |
| `tw-animate-css` | 13 | entrance/exit classes | `@ui-kit/motion` (presence + stage) |
| `cmdk` | — | command palette | `command` |
| `react-day-picker` | — | calendar/date picker | `calendar`, `date-picker` |
| `use-stick-to-bottom` | — | chat scroll pinning | `foundation/lists` `stickToBottom` + `@ui-kit/virtual` |
| `@verdeln/drag-core` | — | their own drag helper | superseded by `@ui-kit/dnd` |

## The order the migration has to happen in

1. **dnd-kit first.** It is a leaf dependency with a compat surface already written, so verdeln switches
   imports (`@dnd-kit/core` → `@ui-kit/react/compat`) file by file and deletes the dependency when the last
   one moves. 88 files, but each is mechanical and the bridge was built for exactly this.
2. **Animations second.** `tw-animate-css` classes become `<Stage>`/`useStage` intents; the presence list
   replaces "animate-in/animate-out" utility pairs, and `AnimatePresence` covers the exit half.
3. **Primitives third, most-used first.** Each `packages/ui/src/components/ui/*` file either moves onto a
   `@ui-kit/core` component or becomes a thin wrapper over one. This is where the kit's missing structural
   primitives matter (see below), and where Base UI's semantics must be matched case by case.
4. **Base UI and shadcn last** — a single cutover per component once (3) is complete for that component.

## What the kit still needs for verdeln (and is now being built)

| gap | why verdeln needs it | wave |
|---|---|---|
| **sheet family** (bottom/side sheet with drag-to-dismiss and scroll-snap) | `ui/sheet.tsx` and `ui/drawer.tsx` are used across the app shell and every panel | popups |
| **async options, scroll picker, tree collection (flatten/expand) and tri-state checks** | `ui/combobox.tsx`, `ui/select.tsx`, `ui/select-popup.tsx`, and the `collection-view`/`grid-navigation` packages | lists |
| **caret maths, fuzzy match, input history, accessible-name** | `ui/prompt-input.tsx`, `ui/command.tsx`, `ui/mention`-like pickers | text |
| **custom-elements distribution (`@ui-kit/web`)** | the desktop shell embeds kit components in non-React surfaces, and `apps/mobile`/embedding need elements | web |
| **structural primitives**: card, badge, alert, breadcrumb, skeleton, spinner/loader, kbd, empty/error state, aspect-ratio, item, input-group, icon-button, native-select, context-menu, sidebar, steps, direction (RTL), image | 69 verdeln UI modules have no same-named component here; the generic ones must exist before their wrappers can move | primitives |
| **framework adapters (vue/solid/svelte)** | not needed: verdeln is React only | **skipped by request** |

## What verdeln gets that it does not have today

- One frame loop with an asserted read/compute/write order instead of four libraries each scheduling work.
- Layout animation (`scene`), segment acceleration (`createWaapiDriver` with lane ownership), scroll-linked
  values, SVG drawing, gestures and presence from one model instead of `tw-animate-css` plus ad-hoc CSS.
- A drag engine with a plan (per-item offsets from measured slots) instead of dnd-kit's strategy functions —
  the kanban and the sortable list in verdeln currently fight the library for exactly this.
- The same foundation maths (colour with oklch/gamut, number formatting, date/week policy, popup solving,
  focus/selection/ARIA policy) shared between the kit and the app, instead of each `ui/*` file carrying its own.

## Risks, named

- **Tailwind v4 + their stylex pilot**: verdeln has `stylex-classname-compose` tests, so some components are
  half-migrated to StyleX. The kit's components are class-based; a Stylex component cannot wrap one without a
  boundary decision.
- **Base UI semantics**: `@base-ui/react` positions and traps differently from our popups; a component that
  moves must keep its accessible name, its focus containment and its dismiss behaviour, and the kit's
  `foundation/popups` was written to make those checkable.
- **Electron/SSR**: `apps/desktop` renders in an Electron renderer and `apps/web` SSRs; the kit's stage and
  scene must stay inert on the server (they do — `present()` is the server path), and the custom-elements
  package must not assume a browser at import time.
- **Electron's older Chromium**: `createWaapiDriver` refuses `linear()` on a platform without it and demotes
  to the JS sampler, which is why that demotion is tested.

## The dnd-kit migration, symbol by symbol

Measured from verdeln's imports (excluding `dist/`): `@dnd-kit/core` 78 imports, `/sortable` 27,
`/utilities` 13. Every symbol they actually name, and where it lands:

| dnd-kit | ours | note |
|---|---|---|
| `DndContext` | `DndContext` (`@ui-kit/react/compat`) | same props for the common case; `sensors` is refused except for the keyboard |
| `useDraggable` / `useDroppable` / `useSortable` | same names | `transform` is `{x, y, scaleX, scaleY}` already |
| `SortableContext` / `items` | `SortableContext` | `strategy` is accepted and ignored: our plan comes from measured slots, not from a strategy function |
| `closestCenter`, `rectIntersection`, `pointerWithin`, `closestCorners` | same names as `collisionDetection` strings | |
| `verticalListSortingStrategy`, `rectSortingStrategy` | accepted, ignored | documented: the strategy *is* the engine |
| `arrayMove` | `arrayMove` (`@ui-kit/dnd`) | same signature |
| `CSS.Transform.toString` | `transformCss` (`@ui-kit/dnd`) | returns the same `translate3d(...) scaleX(...)` string |
| `DragStartEvent` / `DragMoveEvent` / `DragEndEvent` / `DraggableAttributes` | `DndDragEvent` / `attributes` | one event shape with `snapshot`, plus the type aliases so the imports compile unchanged |
| `KeyboardSensor` + `sortableKeyboardCoordinates` | `sensors={{ keyboard: true }}` on `DndContext` | **the one real gap**: verdeln has two files using the keyboard sensor, and the compat bridge currently refuses `sensors`. Being built now |
| `SensorDescriptor` / `SensorOptions` | `activation` | activation distance/delay is a prop, not a sensor list |

With those in place the migration is an import rewrite per file (`@dnd-kit/core` → `@ui-kit/react/compat`,
`@dnd-kit/sortable` → same, `@dnd-kit/utilities` → `@ui-kit/dnd`), and `packages/drag-core` (1,306 lines of
sensors and helpers) is deleted rather than ported.

### Where it lands in verdeln

| area | files | what changes |
|---|---|---|
| `packages/collection-view` | 38 | the big one: collection reordering, boards, grids — the plan-driven API is a better fit than strategies |
| `apps/web` | 16 | app-level drag surfaces |
| `packages/drag-core` | 11 | deleted; its sensors become `activation` props |
| `packages/ui` | 5 | the shared sortable/board wrappers |
| `packages/react-editor` | 5 | block drag, including the multiselect case (our multi-select layer answers it) |
| `packages/plugin-table` | 5 | row/column reorder |


## The codemod, and what it cannot do

`scripts/codemod-dnd-kit.mjs <checkout> [--dry] [--include <subdir>]` rewrites the imports and the two call
shapes that changed, and reports what needs a human. Dry run against verdeln, 2026-11-17:

```
would rewrite 40 file(s); dropped 15 strategy import(s)
```

Nine files need a decision, and each decision is the same shape — a dnd-kit concept the engine expresses as a
prop instead of a class:

| files | symbol | the rewrite |
|---|---|---|
| 3 | `useDndMonitor` | supported by the bridge (same hook, engine subscription behind it) |
| 2 | `MeasuringStrategy` | not modelled: the engine measures per frame; delete the prop |
| 2 | `KeyboardSensor` | `sensors={{ keyboard: true }}` on `DndContext` |
| 2 | `PointerSensor` | `activation={{ distance, delayMs }}` on `DndContext` |

The codemod deliberately does not touch test files: a test that asserts a dnd-kit strategy ran is asserting the
thing being deleted, and it should be rewritten by hand with the plan API it now observes.

