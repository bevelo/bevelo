# Interaction behaviors

`@ui-kit/core/interactions` exports reusable gesture objects with one shape: `{ state, api, bind, dispose }`. DOM-free until `bind` — safe in SSR `describe()` and in `mount()`/`attach()`/tests. Pure decisions live in `@ui-kit/core` foundation modules; the binder owns listeners.

| Behavior | What it does | Reach for it when |
|---|---|---|
| `createSwipeActions` | Horizontal row swipe revealing action trays, full-swipe commit, keyboard open/close | List rows with trailing actions (already inside `Item` via `actionsStart`/`actionsEnd`) |
| `createArea<T>` | Press-drag mapped to a normalized `{x,y}` value, live | Colour pads, sliders-as-pads, any "position means value" surface |
| `createRepeat` | Press ticks once, hold repeats on a clock (delay/interval/accelerate), context-menu suppression | Steppers, volume rockers, scrub detents |
| `createMove` | Free 2-D drag writing `--move-dx`/`--move-dy` custom properties, `move`/`commit` split | Moving elements on a board — position, not order (that's `@ui-kit/dnd`) |
| `createCellRange` | Drag a rectangle over `[data-row][data-col]` cells; anchor/end `CellRange`, Shift extends | Grids, sheets, calendars needing rectangular selection |
| `createLasso` | Drag on empty space; `items()` rects resolved once per gesture, touch/contain modes | Canvas/board freeform selection |
| `createPreview<T>` | Candidate-vs-committed state: `begin`/`move`/`commit`/`cancel` | Scrub gestures that preview before committing |
| `createUndoStack<T>` | Bounded state history with grouped edits and injected clock (`@ui-kit/core` root) | Component-level undo — canvas documents, form drafts |

## The contract

- `bind(scope)` delegates and resolves parts lazily inside the gesture; `bind(element)` attaches directly; `press(event, target)` is the imperative door for composed parts.
- Transient gesture facts go through `AttrSink` (`data-*-dragging`, `data-repeat-holding`, `--move-*` vars) — never into `view()`, so patches can't stomp a gesture and SSR never sees it.
- `attach()` reaches behaviors on host markup through `attachable()` + `restoringAttrs()` — host attributes come back on dispose.
- Multi-select, constraints (axis/aspect/grid), modes (touch/contain) are options or host composition — the factories stay single-gesture.
