# Foundation domains

ui-sdk keeps its domains (lists, popups, forms, motion, drag-and-drop, date, text,
number, colour, storage, preferences, image, canvas, gauge — ~38k lines) inside a
single ~@ui-sdk/core~ package, exposed through ~foundation/*~ subdirectories and
subpath exports.

This repo splits the ones we build into their own workspace packages:

    @bevelo/core     kernel + components
    @bevelo/motion   animation (clock, easing, spring, keyframes, presence)
    @bevelo/dnd      drag and drop (geometry, collision, sensors, session, sortable)
    @bevelo/virtual  windowing (range math, size index, anchoring, DOM binding)
    @bevelo/date     civil dates (arithmetic, calendars, ranges, formatting)
    @bevelo/react    the React adapter

## Why packages rather than ~core/src/foundation/*~

| | one package (ui-sdk) | separate packages (here) |
|---|---|---|
| dependency direction | convention — anything can import anything | enforced by the package graph; ~date~ cannot reach into ~dnd~ |
| test/typecheck feedback | whole core runs for one domain's edit | ~pnpm --filter @bevelo/date test~ runs one domain |
| parallel work | shared package, shared lockfile entry, overlapping typecheck | disjoint directories and processes |
| environment needs | one tsconfig / one test environment for every domain | each domain picks its own (node vs jsdom) |
| publishing | one version for everything | a domain can version independently |
| cost | one manifest | one manifest per domain |

The deciding factor is not aesthetics: a domain that can reach another domain's
internals silently stops being a domain, and a 100k-line package makes "run the
tests for the thing I changed" impossible. Subpath exports (~@bevelo/core/button~)
already give the ergonomics of one package at the import site.

Rule that keeps this honest: **a package may depend only on packages to its left**
(~core → motion/dnd/virtual/date → react~), and ~core~ depends on none of them. A
component that needs animation imports ~@bevelo/motion~; ~motion~ never imports a
component.

---

## How each capability is done differently

### Motion — closed-form, not frame integration

ui-sdk (like most kits) animates by CSS transitions and waits for ~transitionend~ to
learn that an exit finished, and springs are integrated frame by frame.

Here:
- **Time is injected.** ~Scheduler~ is an interface; the browser implementation uses
  ~requestAnimationFrame~, tests use a manual scheduler that advances frames. No
  module reads ~performance.now()~ on its own.
- **Springs are solved in closed form** (underdamped / critically damped /
  overdamped), so value at time ~t~ is a pure function: frame-rate independent, no
  drift, and the settling time is *computed* rather than observed.
- **Presence is a state machine driven by that clock**, not by DOM events: an exit
  cannot hang because a transition was cancelled, a tab was backgrounded, or a
  parent was ~display: none~.
- **Reduced motion is a policy input**, not a media query scattered through
  components.

### Drag and drop — decisions are pure functions

dnd-kit centres on React context: sensors, collision and sorting all call back into
a provider, which makes the decisions hard to test outside a browser and ties the
model to one framework.

Here:
- **Geometry, collision and sorting are pure functions over rects**
  (~closestCenter~, ~closestCorners~, ~rectIntersection~, ~pointerWithin~,
  ~closestEdge~, ~applySort~), deterministic and total.
- **One drag machine** (~idle → pending → dragging → settling~). The pointer sensor
  and the **keyboard sensor are reducers producing the same events**, so a complete
  keyboard drag is testable with no DOM — and accessibility is the same code path,
  not a second implementation.
- **Activation policy is data**: distance threshold and long-press delay, both
  measured on the injected clock.
- **Auto-scroll is a pure function** of pointer, viewport and elapsed time; the DOM
  layer only applies it.

### Virtualisation — pure range math with a size index

Conventional virtualisers window over a measured-size map, so the first paint is
wrong, a prepend jumps the viewport, and variable heights cost a scan per frame.

Here:
- **~range.ts~ is pure**: given ~{ count, scroll, viewport, overscan, estimate, ~
  ~measured }~ it returns the window, the offset and the total — no DOM, no state.
- **A prefix-sum size index with binary search** makes "which item is at offset X"
  O(log n), measured or estimated.
- **Scroll anchoring** keeps the item under the viewport's top edge in place when
  sizes are measured late or items are prepended — the failure mode users actually
  notice.
- **Bidirectional growth** is modelled explicitly (chat/log lists).
- The DOM layer batches scroll through the same injected scheduler as motion.

Three rules keep the surface honest, and each one was a defect first:

- **The unit of an index is the unit it answers in.** With ~lanes: 3~ three items share
  a row, so an item-indexed Fenwick makes item 3 look two rows lower than it is: the
  window translates by a row start nobody asked for and every lane below the first
  lands in the wrong place. The index is built over *rows* when lanes are in play, and
  the window is computed over rows and mapped back to item indices at the edges.
- **A frozen edge is reported, not folded in.** ~gridWindow~ returns ~frozenRows~ and
  ~frozenColumns~ separately from the window, because a frozen row is *not* translated
  by the window's offset. A renderer that merged them would move them with the scroll,
  which is the definition of not being frozen.
- **The margin belongs to the scroller, not to the geometry.** ~scrollMargin~ is
  subtracted from the scroll offset and never added to ~total~ or ~offset~, so a host
  placing rows inside the list never subtracts it back out — the arithmetic the
  reference makes every renderer repeat.

A 2D window is expressed in document coordinates and painted in two spaces: the grid's
rows are content-space, its header and index column are viewport-space, and the browser
gate reads both against the scroller's own box. That gate caught two versions of the
same mistake — a frozen column inside the scrolled body (scrolled away at the far
corner), and rows carrying an absolute ~top~ *and* the band's translate (positions
doubled, so nothing was visible while the sheet appeared to scroll).

### Dates — integer civil arithmetic

Most date code lets the JavaScript Date object carry local/UTC/DST ambiguity into
every operation, so "add one day" is wrong twice a year in some zones.

Here:
- **A date is three integers**, and a day number since epoch is the canonical form
  (Hinnant's algorithms, exact for any year). Every operation is pure integer math.
- **~Date~ appears only at the boundary** (~fromDate~/~toDate~), where the DST policy
  is written down: an ambiguous local time resolves to the earlier instant, a
  nonexistent one shifts forward by the gap.
- **Formatting goes through ~Intl~**, never hand-written month names, and degrades to
  ISO when ~Intl~ is missing.
- **Calendars are generated, not special-cased**: a month grid is a pure function of
  ~{ month, weekStartsOn }~, always 7 columns, 4–6 rows.

### Components — declarations over the domains

A component in this kit declares props (with defaults and their types), a machine for
its interaction, and a description of its DOM. It contains no geometry, no timing and
no keyboard bookkeeping of its own: those come from the domains above, which is what
keeps components short and their behaviour testable separately.

The renderer patches by key, and a keyed reorder moves **as few nodes as the new order
requires**. That sounds like an implementation detail and is not: the first version
compared each new position against `childNodes[index]` and inserted on every mismatch, so
one insert shifted the list and stale index made the loop re-insert the whole tail. Chrome
measured the cost — moving one row from the top to the bottom of a 1,000-row list issued
**999** `insertBefore` calls, and a 5,000-row reversal took 46ms against 2.4ms for 1,000.
The *order* was always correct, which is why 4,185 core tests passed over it.

The fix is a longest-increasing-subsequence pass: nodes whose current positions already
ascend are in the right relative order and are never touched, and the rest are inserted
right to left. One move is one insert; a reversal is n − 1. `scripts/check-reorder.mjs`
measures the insertion *counts* in Chrome as the assertion (exact: 1, n − 1, 0) and prints
the timings as evidence, because jsdom's `insertBefore` is an array splice and reports
nothing about what the browser pays.
