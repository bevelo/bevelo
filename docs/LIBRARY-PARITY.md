# Library parity: can these replace date-fns, TanStack Virtual, dnd-kit, framer-motion?

Short answer: **no, and they should not be presented as if they could.** What exists
now is four *foundation cores* — the decisions a component kit has to own — not four
library clones. This document says exactly what is covered, what is missing, and how
the architecture makes "use the library here, ours there" a configuration decision
instead of a rewrite.

## 1. Where each one stands

> **Superseded for motion and dnd.** The two tables in this section predate `layout`, `orchestration`,
> `modifiers`, `multi-container` and `spatial` landing, and they judge the packages as libraries
> rather than as decision cores. The current position — measured gap, the missing live layer, the
> architecture and the phases that close it — is
> [MOTION-DND-ARCHITECTURE.md](./MOTION-DND-ARCHITECTURE.md).

### `@ui-kit/date` vs date-fns

| covered | missing |
|---|---|
| civil-date arithmetic (add days/months/years with clamp), day/week/month/year boundaries, comparisons, differences | token-based format and parse engine (`format(date, "yyyy-MM-dd HH:mm")`, `parse` with `referenceDate`) |
| month/year grids, ISO week numbers, weekday names, week-start configuration | locale *data* (`date-fns/locale/*): month and weekday names for `locale` come from `Intl` here, but `date-fns` supports custom locales without ICU |
| inclusive ranges: normalize, contains, overlap, intersect, merge, clamp, length, iterate | interval algebra on *durations*, `eachWeekOfInterval` style helpers, business-day maths |
| `Intl` formatting, relative time, ISO in/out, tolerant parsing | time-zone-aware arithmetic through an IANA database; DST policy is documented but the store is the host's |

Verdict: replaces date-fns for what a calendar, date picker, range picker and a
schedule UI need. Does not replace it as a general date library.

### `@ui-kit/virtual` vs TanStack Virtual

| covered | missing |
|---|---|
| pure range math: window, offset, total, overscan, clamping; variable sizes via a Fenwick index (O(log n) lookups) | framework adapters (TanStack ships React/Vue/Svelte/Solid bindings) |
| scroll anchoring that survives late measurement and prepends | dynamic measurement *loop* wired to a renderer (measure → re-window → measure) |
| bidirectional growth (chat/log), `scrollToIndex(start/center/end)`, rAF-batched scroll through an injected scheduler | sticky/grouped headers, horizontal + RTL windowing, smooth scrolling |
| a jsdom-tested DOM binding | grid/window (2D) virtualisation |

Verdict: replaces TanStack Virtual *inside this kit* once the component layer
(measurement loop + our renderer) is added. Does not replace it as a drop-in for a
React app today.

### `@ui-kit/dnd` vs dnd-kit

| covered | missing |
|---|---|
| rect geometry, five collision strategies with deterministic tie-breaks | multiple containers and cross-container dragging |
| pointer and keyboard **sensors as pure reducers** — one machine, so a keyboard drag is the same code path | modifiers (restrict to window, rect, grid snap, axis lock) — owned
| drag session machine (idle → pending → dragging → settling) with activation distance and long-press on an injected clock | transform animation of siblings (needs `@ui-kit/motion` wired into a sortable component) |
| sortable permutation, autoscroll policy, DOM measurement helpers, announcements hook | droppable *zones*/file drops, framework adapters, full a11y announcement text |

Verdict: replaces dnd-kit's *decision layer* and is easier to test than dnd-kit, but
the component surface (sortable list with animated gaps, multi-container boards (containerAt/insertionFor/moveAcrossContainers/applyBoardMove) — owned
not there yet.

### `@ui-kit/motion` vs framer-motion

| covered | missing |
|---|---|
| injected clock, nine easings, cubic-bezier solver | gesture-driven motion (`drag`, `whileHover`, `whileTap`) |
| closed-form springs (under/critical/overdamped) with computed settling time | layout animation / FLIP (measuring before/after and animating the delta) |
| keyframe sampling, one animation driver, reduced-motion policy | variants, stagger/orchestration, timeline composition |
| presence state machine that cannot hang on a cancelled CSS transition | React bindings, SVG path animation, WAAPI/scroll-linked motion |

Verdict: replaces framer-motion for UI transitions and enter/exit presence, and is
more deterministic than it for springs. Does not replace it for layout animation or
gesture orchestration.

## 2. Why "not yet" is the honest position

Every one of those libraries is a decade of edge cases. A kit that claims parity on
day one ships invisible regressions: a date range that is off by one across DST, a
virtualised list that jumps when an image loads, a drag that loses the pointer on a
touch device, an exit animation that never fires because the parent was hidden.

So the goal is not "clone the library". The goal is:

1. **Own the semantics that are ours** — civil dates, ranges, sorting, collision,
   time. These are where a library's generic defaults are wrong for a component kit.
2. **Borrow the breadth** — format tokens, layout animation, framework bindings —
   behind an interface, so the borrowing is one file, not a rewrite.
3. **Never depend on a library directly in a component.** A component depends on our
   contract; which implementation sits behind it is a packaging decision.

## 3. The architecture that makes replacement possible

```
component ──▶ contract (interfaces only, no behaviour)
                  ▲
                  ├── @ui-kit/date          our implementation (default)
                  ├── @ui-kit/date-fns      adapter: delegates the gaps to date-fns
                  └── any implementation that passes the conformance suite
```

Three pieces, all testable:

### 3.1 A contract module per domain

Each domain package exposes its **interfaces** separately from its implementation
(`src/contract.ts`, re-exported as `@ui-kit/motion/contract`). A component imports
types from the contract, never from a submodule of an implementation.

### 3.2 A conformance suite per domain

One shared suite (`test/conformance.ts`) that any implementation must pass:
`runMotionConformance(createMotion)`, `runVirtualConformance(createVirtualizer)`,
`runDndConformance(createSession)`, `runDateConformance(dateApi)`. Our implementation
runs it in CI; an adapter runs the same file against itself. "Can we swap this for a
library?" then has an executable answer instead of an opinion.

### 3.3 Adapters, not forks

An adapter package (`@ui-kit/date-fns`, `@ui-kit/framer-motion-layout` …) implements
the contract by delegating. It is allowed to be thin and it must pass conformance.
That is how a missing 20% (token parsing, layout animation) gets covered without
coupling a component to a library.

### 3.4 The registry and its gate

`capabilities.json` at the repo root lists every domain capability with a status:

| status | meaning |
|---|---|
| `owned` | implemented here, covered by tests, safe for components to use |
| `adapted` | provided through an adapter package; the contract is ours, the breadth is the library's |
| `absent` | not provided — and the entry must say why, so a gap is a recorded decision |

`pnpm capabilities` prints the matrix and **fails** on a malformed registry (an
`owned` entry without the exports that provide it, a non-`owned` entry without a
note, a duplicate or mis-namespaced id). That is the machine-checkable half of the
rule in §3: a component may only reach for a capability whose status is `owned` or
`adapted`.

Today: **23 owned, 0 adapted, 10 absent** — the absent ones are listed in §1 as the
gaps each library covers, which is exactly the list an adapter would have to
implement.

## 4. What this buys, concretely

| question | answer today |
|---|---|
| "Can I delete date-fns?" | For the components in this kit: yes, for civil dates and calendars. For token formatting: not yet — add `@ui-kit/date-fns` adapter behind the contract. |
| "Can I delete TanStack Virtual?" | Not yet: the range math is ours and better tested, but the measurement loop + framework binding are the library's real value. Ours lands with the virtual list component. |
| "Can I delete dnd-kit?" | For the decision layer: yes. For multi-container boards and modifier chains: not yet. |
| "Can I delete framer-motion?" | For enter/exit and springs: yes. For layout animation and gestures: not yet. |

The rule going forward is the one in §2: own the semantics, borrow the breadth,
and prove the seam with a conformance suite rather than a promise.
## Final position

Nothing is listed as absent any more. Three capabilities are adapted, and the registry names the
package for each so the claim is checkable:

| capability | who owns it | why there |
|---|---|---|
| date.tokens | @ui-kit/date-fns | token formatting is a data/algorithm problem date-fns already solved; the adapter loads it lazily |
| virtual.framework-bindings | @ui-kit/react, @ui-kit/web | a binding is 40 lines over the instance contract; a per-framework virtualiser hook would duplicate windowing that no adapter has |
| motion.gesture | @ui-kit/dnd | recognising a gesture is a reduction over pointer events, which is dnd's job; motion consumes the values |

That is the honest shape of the claim: the kit owns the semantics and the seams, and borrows the
breadth where borrowing is cheaper than owning — naming the borrower in every case.