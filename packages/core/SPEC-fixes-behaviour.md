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
# Behaviour fixes

## Files (components + their tests only)
- components/slider.ts, test/slider.test.ts
- components/autocomplete.ts, test/autocomplete.test.ts
- components/button.ts, test/button.test.ts
- components/popover.ts, test/popover.test.ts
- components/date-picker.ts, test/date-picker.test.ts

## 1. slider — controlled value and an accessible name (bugs #18)
Add `value` (controlled) and `onValueChange` (fn (value: number) => void) props, plus
`label` (text). Semantics: when `value` is present it wins over internal state and every
gesture reports through `onValueChange` instead of writing state (the host decides). The
element gets `aria-label` from `label` and `aria-labelledby` from a new `labelledBy` prop
when given. Tests: controlled value renders and a drag/arrow reports without changing the
rendered value until the host updates it; uncontrolled still writes; label/labelledBy appear
on the slider element; a controlled value out of range is clamped for rendering.

## 2. autocomplete — Home/End only while the popup is open (bug #6)
While the popup is closed, Home/End must move the text caret (no preventDefault, no popup
open). While open they move the active option. Test both.

## 3. button — keyboard submit must submit (bug #7)
A native `<button type="submit">` inside a form must submit on Enter via its own click; the
component currently calls preventDefault on keydown for every root. Fix: only synthesise
activation for roots that are not a native button with type submit/reset, and never
preventDefault on those. Test: a form with a submit button dispatches `submit` on Enter
(dispatch keydown and assert the form's submit listener ran, or that defaultPrevented is
false for that case); a plain button still activates on Enter/Space exactly once.

## 4. popover — no dialog role while closed (bug #9)
A closed panel must not expose `role=dialog` or its accessible name: it keeps `hidden` and
drops the role/label/aria-modal until it opens. Test: while closed the panel has no role
attribute and `hidden`; on open the role and label appear; on close they disappear again.

## 5. date-picker — sync a controlled `open` into the machine (bug #37)
When a host sets `open`, the state graph must follow it (send the same event the internal
toggle sends), so `api`/state agree with the prop. Also do not open when `disabled` is true
even if `open` is passed (bug #31, second half). Tests: setting `open: true` on update opens
the panel and `isOpen()` is true; `open: false` closes; `disabled` + `open` stays closed.