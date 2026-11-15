Context: docs/COMPONENT-BUGS.md lists bugs found while writing examples. Your job is the
fixes assigned below — nothing else. For each fix: write the failing test first (or add to
the component's existing test file), then fix the component. Keep the component's public API
backwards compatible unless the fix says otherwise; document any API addition in the
component's header and in the test.

Rules: write ONLY the component and test files listed. Never edit shared files
(src/index.ts, package.json, configs, kernel/platform/render) or another agent's files.
Run: cd /Users/milo/work/ui-next/packages/core && ../../node_modules/.bin/vp test run <files>
--testTimeout=8000 and pnpm --filter @ui-kit/core typecheck.
Report: per fix — the test that pins it, what changed, anything you could not fix and why.
# Accessibility structure fixes

## Files (components + their tests only)
- components/virtual-list.ts, test/virtual-list.test.ts
- components/waterfall.ts, test/waterfall.test.ts
- components/scroll-area.ts, test/scroll-area.test.ts
- components/sortable.ts, test/sortable.test.ts
- components/carousel.ts, test/carousel.test.ts

## 1. virtual-list — stop misusing role=list (bug #25)
`aria-rowcount` is only valid on table/grid/treegrid. Use a list-semantics contract that a
screen reader can actually follow: root keeps `role=list`, rows become `role=listitem` with
`aria-setsize` (count) and `aria-posinset` (index + 1), and the spacer element must NOT sit
between the list and its items — move the spacer outside the list element or make the visible
rows direct children of the list root. Update the tests that assert `aria-rowcount`; add a
test that every rendered row is a listitem with a valid posinset and that the spacer is not
a child of the list.

## 2. waterfall — same list contract, plus a height that can scroll (bugs #25, #23)
Rows become listitems with setsize/posinset, the spacer leaves the list's child list, and the
component gains a `height` prop (number, default 0 = content height) so the root can be a
scroll container of its own; with height > 0 the root scrolls and `onVisibleChange` fires.
Tests: list semantics; height 0 does not scroll; height > 0 with many items scrolls and
reports a visible set on scroll.

## 3. scroll-area — no dead tab stop (bug #26)
The region is only focusable (`tabindex=0`) when the content overflows on the scrollable
axis; when nothing overflows it has no tabindex. Test both, and that toggling content size
changes it.

## 4. sortable — keyboard instructions and one-slot steps (bug #27)
Add a hidden instructions element (id + `aria-describedby` on the list and each item) that
states the keyboard contract in the host's words, overridable with a `keyboardInstructions`
prop (text, default a sensible English sentence). Keyboard movement must move by one slot
(the measured row size) instead of a fixed 20px, falling back to 20px when nothing is
measured. Tests: the instructions element exists and is referenced; a keyboard drag lands on
the next slot in one press (stub rects so the slot size is known).

## 5. carousel — inactive slides must not be tabbable (bug #2, first half)
An inactive slide is `inert` (attribute) in addition to `aria-hidden`; the active one is
neither. Add a test that a focusable element inside an inactive slide is not reachable by
Tab in jsdom (assert the slide has `inert`), and that the active slide never does.