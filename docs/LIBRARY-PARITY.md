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

Where the surface is the same, the names are the same on purpose: a host that moves from
`useVirtualizer` should change an import, not a component.

| TanStack Virtual | here | notes |
|---|---|---|
| `computeRange`, variable sizes, overscan, clamping | same, plus a Fenwick index | O(log n) `offsetOf`/`indexAt`; a measurement costs the same at 1k and 20k rows (asserted, `perf.test.ts`) |
| `getVirtualItems`, `getTotalSize`, `scrollToIndex(align)`, `measureElement`, `measure` | same | `start`/`size`/`key`/`lane` per item |
| `getItemKey` (measured by key) | same | a height follows its item through insert, delete, sort and filter |
| `horizontal` | same | one `Axis` object, so a horizontal list cannot window on one axis and scroll on the other |
| `scrollMargin` | same | item offsets stay **list-relative** rather than including the margin, so a renderer never subtracts it |
| `scrollPaddingStart` / `scrollPaddingEnd` | same | affects `scrollToIndex` only; the window is unchanged, so rows under translucent chrome stay mounted |
| `rangeExtractor` | same shape, `{ range, count }` | answers are normalised (in-range, ascending, de-duplicated); `withStickyIndices([0])` is the pinned-header policy |
| `useWindowVirtualizer` | same | binds to `document.scrollingElement`, so it is the same engine path, not a second one |
| `measureElement` per-element `ResizeObserver` bookkeeping | inlined in the engine | one observer per element, reused across re-renders |
| — | **`gridWindow`** | both axes windowed independently, with frozen rows/columns reported separately |
| — | **`columnWindowFromIndex`** | the horizontal window over a live index, for a sheet with tens of thousands of columns |
| — | **`offsetOf` / `indexAt` / `scrollToOffset`** | the seam for a scroll indicator, a minimap, or hit-testing a pointer to a row |
| — | **`gridCells`** | a lazy generator over a 2D band, so a host that clips stops early |
| RTL direction handling | not implemented | the range maths is direction-agnostic; RTL is a renderer's coordinate flip and belongs to the component layer |
| smooth scrolling | not implemented | `scrollToOffset` writes the offset; animating it is `@ui-kit/motion`'s job, deliberately not duplicated here |

**Surpassing, specifically.** `lanes` (items per row) and the two-axis grid are not in the
reference: it windows one axis and leaves the other to the host, so a 20,000 × 500 sheet is a
row window whose every row holds 500 cells. `gridWindow` windows both, from the same range
maths, and the browser gate proves it: the sheet experiment holds **105–120 cells in the DOM
out of 10,000,000** at every scroll position, with the header and the index column pinned,
measured in Chrome rather than asserted in jsdom. Two engine defects were found by that gate
and fixed: `lanes` used to report a mid-row item's offset as if it were a row start, and a
measured element wrote its height against the row instead of recomputing the row.

Verdict: replaces TanStack Virtual inside this kit, including the 2D case it does not cover.
As a drop-in for an existing TanStack app the remaining work is RTL and smooth scrolling;
neither is virtualisation.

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
| "Can I delete TanStack Virtual?" | Yes for this kit, and for the 2D case it does not cover. Every option a host writes has a counterpart, `useWindowVirtualizer` is the same engine bound to the document, and `gridWindow` windows both axes. Remaining for a literal drop-in: RTL and smooth scrolling. |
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