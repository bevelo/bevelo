# Accessibility wrap-up (docs/COMPONENT-BUGS.md, remaining items)

Read COMPONENT-GUIDE.md and the audit. Fix the following, each with a test that fails without it.

## Files: components + tests only
components/{carousel,accordion,switch,toggle,toast,textarea,date-input}.ts and their tests.

## 1. carousel — a real pause control (WCAG 2.2.2) and counted pausing (bugs #2b, #8)
- Add a visible play/pause button rendered whenever autoplay is configured (`autoplayMs > 0`):
  `button[data-part="autoplay"]` with `aria-label` "Pause"/"Play" and `data-state` — it must
  be reachable and toggle autoplay. When `autoplayMs` is 0 it is not rendered.
- Pausing must be reference-counted: focus, pointer hover and the button each add a reason and
  remove their own; autoplay runs only when no reason is active. Today leaving focus while the
  pointer is over the region resumes under the pointer.
- Reduced motion still disables autoplay entirely, and the button then reports paused.
Tests: button renders only with autoplay; clicking it pauses and resumes (assert the scheduled
tick does not advance while paused via the injected scheduler); hover + focus together keep it
paused until both leave; reduced motion keeps it paused.

## 2. accordion — heading levels (bug #5)
Add `headingLevel` (number, default 3, clamped 1..6). Each trigger is wrapped in a heading
element of that level (`h3` by default) containing the button, so the sections appear in
landmark navigation. Tests: default renders `h3 > button`; `headingLevel={2}` renders `h2`;
the panel keeps `aria-labelledby` pointing at the button id, not the heading.

## 3. switch — a name for icon-only switches (bug #4)
Add `ariaLabel` (text, default ""). When `label` is empty and `ariaLabel` is set, the element
gets `aria-label`; when both are empty, keep current behaviour but add a dev-time
`console.warn` only if `import.meta.env?.PROD !== true`? No: do not warn (no debug output).
Simply: `aria-label` when `ariaLabel` is non-empty, and `aria-labelledby` when `labelledBy` is
given (new prop). Tests: label empty + ariaLabel → name present; labelledBy → attribute present;
visible `label` still names it.

## 4. toggle — same naming channel (bug #4)
Add `ariaLabel` and `labelledBy` with the same semantics as switch (the visible label stays
the text content). Tests for both attributes.

## 5. toast — overridable dismiss name (bug #4)
Add `dismissLabel` (text, default "Dismiss") used for every close button's `aria-label`, and
`emptyLabel`? No — only dismissLabel. Test that a custom label reaches every button.

## 6. textarea — overridable clear name (bug #4)
Add `clearLabel` (text, default "Clear") used by the clear button and mentioned in the header.
Test the custom value.

## 7. date-input — the picker button is named from the field (bug #34)
The picker button's `aria-label` becomes "Choose date" only when no `label`; with a label it is
`\`Choose date, ${label}\`` so several fields are distinguishable. Keep a `pickerLabel` prop
override. Test both.

Write ONLY the files listed. Never edit shared files (package.json of other packages, root
configs, src/index.ts of core, capabilities.json) or another agent's files. Verify with the
commands your spec gives, running only your files. A hanging test is your bug. No console/
process debug output. Report: files, tests added, decisions, deviations.