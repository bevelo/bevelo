# Menu polish (audit items 30, 32, 33)

## Files
- packages/core/src/components/command.ts, test/command.test.ts
- packages/core/src/components/menu.ts, test/menu.test.ts
- packages/core/src/components/trigger-menu.ts, test/trigger-menu.test.ts

## 1. command — outside press closes, and focus is trapped while open (bug #30)
While open, the palette must be a modal-ish surface: a press outside the panel closes it
(through the platform's `bindDismissals`, like popover), and Tab cycles inside the panel instead
of leaving it while it is visible (trap the panel; Escape still closes). Closing (any reason)
returns focus to whatever was focused before it opened, when there was such an element.
Tests: outside press closes; Tab from the last focusable wraps to the first; Escape closes and
restores focus; a palette opened with no previous focus does not throw.

## 2. menu — multi-character typeahead (bug #29 second half)
Accumulate characters into a prefix buffer: a new character extends the buffer while a match
exists; if the extended prefix matches nothing, the buffer restarts with that character. The
buffer resets after a short interval **through an injected `schedule` prop** (do not read a
clock), default 500 ms via the same helper tooltip uses. Tests: "ab" matches "About" (not just
"b"), a non-matching extension falls back to the single character, the buffer expires through
the injected scheduler, arrows clear it.

## 3. trigger-menu — forward the menu props it hard-codes (bug #33)
Add `closeOnSelect` (default true), `hoverDelay`, `schedule` and `disabled` (on the trigger)
props and pass them through to the menu instance; a disabled trigger does not open and reports
`aria-disabled`. Tests: closeOnSelect false keeps the panel open after a choice; a disabled
trigger does not open; hoverDelay is forwarded (assert the menu's behaviour with the injected
scheduler).

Write ONLY the files listed (plus, where a spec says so, examples/src/styles.css). Never edit
package.json, root configs, core src/index.ts, capabilities.json, or another agent's files.
No new dependencies. A hanging test is your bug. No console/process debug output.
Report: files, tests added, decisions, deviations, anything you could not do and why.