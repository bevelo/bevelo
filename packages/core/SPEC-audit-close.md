# Closing the remaining audit defects

docs/COMPONENT-BUGS.md lists what is still open. Fix these, each with a test that fails without
it. Read the audit entry for context before changing code.

## Files: components + their tests only
- components/input.ts, test/input.test.ts   (#12 clearable latched at creation)
- components/trigger-menu.ts, test/trigger-menu.test.ts  (defaultOpen focus on first mount)
- components/rating.ts, test/rating.test.ts  (#14 a tenth star is unreachable by the 1..9 shortcut)
- components/date-picker.ts, test/date-picker.test.ts  (#31 no mouse affordance to open)
- components/popover.ts, test/popover.test.ts  (closed panel keeps its accessible name — check
  what is actually still true after the last round, and fix it if the role/label leak remains)

## 1. input/textarea clearable (#12)
The root shape is decided at creation because the clear button would change the root tag. Fix
without changing the root tag: always render the wrapper when `clearable` is present **at any
time** by making the root a stable wrapper element whose inner element is the input — document
that the root is a wrapper, update the affected tests, and keep existing call sites working
(the component must still satisfy: one input, Escape clears when clearable, a clear button with
an accessible name). Test: toggling `clearable` from false to true after mount adds the button
and Escape starts clearing; toggling it off removes them.

## 2. trigger-menu defaultOpen focus
A menu mounted with `defaultOpen: true` loses focus because its element is moved into the
wrapper after creation. Fix: place the element before the menu applies its initial focus (or
re-assert focus once after the first patch). Test: mount with defaultOpen and assert the first
menu item is focused.

## 3. rating tenth star (#14)
`max` can be 10 but the digit shortcuts only reach 9; `0` is ambiguous with clearing. Decide and
implement: digits 1..9 set the rating, `0` clears, and for max >= 10 a second digit typed within
the house's existing typeahead pattern (no clock; a buffer with a reset on timeout through an
injected scheduler is overkill) — simplest correct: digits set min(digit, max) and the last
digit of a two-digit entry is reachable through ArrowUp. Document the choice and test: max=10
reaches 10 via arrows/End; digit 9 sets 9 when max is 10; `0` clears.

## 4. date-picker mouse affordance (#31)
Clicking the field's picker button must open the panel (today only keyboard opens it). The
button already exists for the date-input-style affordance; make it open the panel and keep
Escape returning focus to it. Test: a click on the button opens the dialog and focus returns on
Escape.

Write ONLY the component files and tests listed. Never edit shared files (core src/index.ts,
package.json, configs, capabilities.json) or another agent's files. No new dependencies.
A hanging test is your bug. No console/process debug output. Report: files, tests, decisions.