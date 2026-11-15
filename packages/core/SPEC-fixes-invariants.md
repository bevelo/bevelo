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
# Invariant fixes

## Files (components + their tests only)
- components/resizable.ts, test/resizable.test.ts
- components/select.ts, test/select.test.ts
- components/calendar.ts, test/calendar.test.ts
- components/menu.ts, test/menu.test.ts
- components/listbox.ts, test/listbox.test.ts

## 1. resizable — sizes must still sum to 100 when limits clamp (bug #35)
Today two panels capped at 40% report [40, 40]. Fix: when a transfer cannot be absorbed by
the neighbour, redistribute the residual across the panels that still have room; if nobody
has room, the gesture is refused entirely (no change) rather than leaving a gap. Assert the
sum is 100 (within float tolerance) after every reported gesture, including the clamped case.

## 2. resizable — the separator's ARIA range must be achievable (bug #36)
`aria-valuemin`/`aria-valuemax` must describe what the separator can actually reach: compute
them from the pair's limits (the achievable interval for that separator), not from one
panel's min/max. Test a separator whose reachable interval is narrower than the panel range.

## 3. select — controlled empty selection (bug #20)
`value` present means controlled, even when it is `undefined`... which the prop schema cannot
currently express. Fix by making the intent explicit: add a `controlled` behaviour where the
host passes `value` (string | string[] | null) and `undefined` means uncontrolled, and treat
`null` as "controlled and empty" (single) / `[]` (multiple). Update the clear path so a
controlled select with `null` reports and renders empty without dropping control. Tests:
`value: null` renders nothing selected and stays controlled (an internal write is refused);
`clear()` on a controlled `value: "a"` reports `null` and keeps the reported value until the
host updates; uncontrolled clear still works. Also fix `aria-controls` to point at the listbox
only while open (bug #38, second half) and give the clear button a keyboard path (Delete on
the trigger — bug #38, first half).

## 4. calendar — disabled dates must be unreachable (bug #1)
Pass `isDateDisabled` into the movement helpers so arrows skip disabled dates (searching in
the arrow's direction and stopping at the grid edge), never land on one, and never make one
the roving tab stop; `resolveFocus` must fall through to an enabled date. Tests: arrowing
across a blocked run lands on the next enabled day; a fully disabled month has no tab stop;
an initially selected-but-disabled date resolves to an enabled one.

## 5. menu — Tab closes the menu (bug #29, first half), and checked state is controlled
(bug #21)
Tab (and Shift+Tab) closes the open panel and lets focus move on (do not preventDefault). A
host-supplied `checked` for a checkbox/radio item must actually win over the internal copy —
the code comment already claims it does. Tests: Tab closes the root panel; a controlled
`checked` stays false after activation when the host does not update it; radio unchecks
its siblings only when controlled state allows it.

## 6. listbox — typeahead must not swallow keys it does not handle (bug #39)
`preventDefault()` only when a match was found; otherwise leave the key alone. Test that a
non-matching printable key is not prevented.