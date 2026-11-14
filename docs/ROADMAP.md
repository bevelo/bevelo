# Roadmap: what is left, and in what order

Target capability set: the 51 components of the reference kit (ui-sdk), plus the
foundations they need. Progress is tracked by batch, and a batch lands only when its
components are typed, accessible, tested and exported.

| batch | components | needs | state |
|---|---|---|---|
| 1 — foundations | signal, machine, render, component, react adapter | — | done |
| 2 — domains | motion, dnd, virtual, date (+ conformance suites) | — | done |
| 3 — data components | button, slider, calendar, sortable, virtual-list | domains | done |
| 4 — platform | layer stack, dismissal, focus trap, inert, scroll lock, announcer, portal | — | in progress |
| 5 — forms | input, textarea, checkbox, radio, switch, field, label | — | in progress |
| 6 — disclosure | accordion, collapsible, tabs, toggle, toggle-group | roving | in progress |
| 7 — navigation | roving engine, toolbar, menubar, pagination, segmented-control | — | in progress |
| 8 — display | avatar, separator, progress, meter, rating, timeline | — | in progress |
| 9 — overlays | dialog, alert-dialog, drawer, popover, tooltip, hover-card, toast | platform + motion | blocked on 4 |
| 10 — menus and picking | menu, select, combobox, autocomplete, command, trigger-menu | platform + dnd | blocked on 4 |
| 11 — date family | date-picker, date-input, time-input, calendar range | date + platform | blocked on 4 |
| 12 — numbers and tokens | number-input, otp-input, password-input, token-input, file-input, color-picker | forms | blocked on 5 |
| 13 — layout | scroll-area, resizable, carousel, waterfall, tree, table/tree-grid | virtual + dnd + motion | blocked on 2 |
| 14 — navigation surfaces | navigation-menu, breadcrumb-style page nav | overlays | blocked on 9 |
| 15 — docs and examples | examples per component, playground, docs site, API reference from types | all | ongoing |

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