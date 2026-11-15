# Component polish: icon slots, form association, and the stylesheet gaps (audit items 12, 24,
31, 40)

## Files
- packages/core/src/components/toggle-group.ts, test/toggle-group.test.ts
- packages/core/src/components/switch.ts, test/switch.test.ts
- examples/src/styles.css  (this file is YOURS for this batch; no other agent touches it)

## 1. toggle-group — an icon slot (bug #24)
Add `icon` to `ToggleGroupItem` (a `Child[]`, like toolbar's icons) rendered inside the item
before the label, `aria-hidden` so the accessible name stays the label. Tests: an icon renders
before the label and is aria-hidden; an item with an icon and no label still has the icon
hidden and keeps its label attribute behaviour.

## 2. switch — form association (bug #11)
`name` and `value` are currently dead props (written to a `type=button` element, which does not
submit). Render a hidden `input[type=checkbox][name][value][checked]` inside the control when
`name` is given (and not inside a wrapping label that would double-fire). Tests: a named switch
submits its value when checked and nothing when unchecked (assert the hidden input's checked
and value); an unnamed switch renders no hidden input; the visible control is still the
`role=switch` element.

## 3. The stylesheet gaps the examples reported
In examples/src/styles.css add the rules the components' attributes promise and the file lacks:
- vertical toolbar/menubar: `[role=toolbar][aria-orientation=vertical]` and
  `[role=menubar][aria-orientation=vertical]` as columns;
- waterfall: `[data-part=container]` as a positioned block and
  `[data-part=item]` as an absolutely positioned card;
- scroll-area: `[data-part=viewport]` overflow behaviour, `[data-part=scrollbar]` as a thin
  track on the right/bottom, `[data-part=thumb]` as the draggable bar, with the hidden state
  honoured;
- separator: a visible rule with a `data-orientation` variant;
- sortable/slider/meter/progress values already read `data-percent`, so do not change those;
  add `[data-size]`/`[data-variant]` only where a component emits them.
Keep the file organised by component and comment why a state rule exists. The examples app must
still typecheck and build (styles are not typechecked, but do not break the syntax).

Write ONLY the files listed (plus, where a spec says so, examples/src/styles.css). Never edit
package.json, root configs, core src/index.ts, capabilities.json, or another agent's files.
No new dependencies. A hanging test is your bug. No console/process debug output.
Report: files, tests added, decisions, deviations, anything you could not do and why.