# Plan: finish the kit (complete)

**Status: every phase is done — see the markers below.**

A goal exists for this (`get_goal` in the session that owns it). This file is the plan it runs
against: every phase has a definition of done, and nothing is marked done without the gate.

## The gate (every phase ends here)

    pnpm typecheck      # 11 workspace projects
    pnpm test           # every package, no hanging test
    pnpm capabilities   # registry validates
    pnpm build          # docs + playground

plus a commit authored as Michelle <kisoua@outlook.com>. A phase that cannot pass the gate is
not done; it is reworked or split.

## Phase 1 — the table family — done

| item | definition of done |
|---|---|
| `table` | typed columns (text/number/date/actions), sort header with aria-sort, row selection (single/multiple), roving row focus, keyboard (Up/Down/Home/End/PageUp/PageDown, Space to select), empty state, >= 24 tests |
| `tree-grid` | the tree flattened into rows, column grid over it, expand/collapse with aria-expanded/aria-level, same keyboard contract as table + Right/Left, >= 18 tests |
| `virtual.headers` | sticky header band and grouped header rows computed from the same range maths, horizontal windowing for wide tables, >= 16 tests, capability owned |

## Phase 2 — framework seams — done

| item | definition of done |
|---|---|
| `virtual-list` row renderer | a `renderRow` seam in core (index -> Description), used by the React adapter to accept JSX rows through a new prop, and by the web adapter; old `data-index` filling still works |
| React | `<VirtualList renderRow={(index) => <div/>}/>` typechecks and renders; test in packages/react |
| web | an element-level `renderRow` property that returns host nodes; test in packages/web |
| docs | the seam documented in the component header and in the README's adapter section |

## Phase 3 — the last capability decisions — done

| capability | decision to implement |
|---|---|
| `date.timezone` | own it, narrowly: IANA zone offset via `Intl.DateTimeFormat` (no tz database shipped), `zonedDay`/`offsetAt`/`civilInZone`, DST edges tested |
| `motion.orchestration` | own it: `stagger`, `sequence`, `parallel` over the existing clock, cancellation and reduced motion |
| `motion.gesture` | keep absent with the note that gesture recognition belongs to the dnd sensors — but link the two in the registry so the claim is checkable |
| `virtual.framework-bindings` | mark adapted: both adapters wrap any component instance, so the bindings exist; the registry names them |

## Phase 4 — remaining audit items — done

Every open item in docs/COMPONENT-BUGS.md that is a component defect: `clearable` latching,
the trigger-menu defaultOpen focus, the popover examples' stale prose, `rating`'s unreachable tenth
star, the docs id/section fixes. Each with a test.

## Phase 5 — examples and docs for everything added — done

- examples for table, tree-grid and the new virtual header band, written by the same guide as the
  other 57 (`examples/EXAMPLES-GUIDE.md`).
- docs app picks them up through the generated registry, so no app edit should be needed — proving
  the registry design.
- README, ARCHITECTURE and CONVENTIONS updated for whatever this plan adds.

## Phase 6 — release hygiene — done

- `pnpm verify` invoking the four gate commands in order, so the gate is one command.
- a `CHANGELOG.md` from the git history, grouped by package.
- the capability registry re-validated and LIBRARY-PARITY refreshed to the truth as it stands.
- a final read of the tree: no debug output, no TODO, no unused export, no stale spec file.

## Order and parallelism

Phases 1, 3 and 4 are independent: they touch different packages and can run in parallel. Phase 2
depends on nothing but must not collide with phase 1's table files. Phase 5 follows whatever
phase 1 lands. Phase 6 is last and is mine.