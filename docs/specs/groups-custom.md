# Checkbox groups, and customisable radio / checkbox / switch

Two gaps the React questions exposed: there is no `checkbox-group` (a radio group exists as
`radio`), and radio/checkbox/switch cannot be given custom content (an icon instead of a tick, a
card instead of a row), which is the most common thing a design system host asks for.

## Files
- packages/core/src/components/checkbox-group.ts (new)
- packages/core/test/checkbox-group.test.ts (new, >= 18 tests)
- packages/core/src/components/{checkbox,radio,switch}.ts (edit: custom content slots + indicator hook)
- packages/core/test/{checkbox,radio,switch}.test.ts (edit: add tests)
- packages/react/src/checkbox-group.tsx (new; React wrapper)
- packages/react/src/{checkbox,radio,switch}.tsx (edit: props need no change, but confirm the new props type-flow)
- packages/react/src/index.ts (edit: export CheckboxGroup/CheckboxGroupProps, and `RadioGroup` as an
  alias of `Radio`, `CheckboxGroup` of the new component — re-read the barrel before writing)

## checkbox-group
Props: `value` (string[]), `defaultValue`, `label` (required accessible name), `items` (list of
{ id, label, description?, disabled? }), `orientation` (vertical default), `disabled`,
`onValueChange` (fn (ids: string[])). Renders `div[role=group][aria-label][data-orientation]` with
one checkbox per item (reusing the checkbox's markup contract: native input shape or
`span[role=checkbox]` — choose one and say why), each with `data-value`. Space toggles the focused
box, arrow keys move between boxes with roving tabindex (reuse `engines/roving`), Home/End. Reports
the ids in item order. A group-level `disabled` disables every item. The reported array is a new
array every time, in item order (never follows click order).

## Custom content for the three controls
For `radio`, `checkbox` and `switch` add:
- `indicator` — a `Child[]` that replaces the built-in visual mark (rendered inside
  `span[data-indicator][aria-hidden=true]`), so a host can put an icon or a custom SVG there.
- `children` — already the label slot for checkbox/switch; for `radio` items add `icon` (a Child[])
  and `description` (text) to the item shape, rendered before/after the label with stable hooks
  (`data-icon`, `data-description`).
- Keep the accessible name from `label` (the visual is `aria-hidden`).

## Tests
checkbox-group: renders role/name/orientation, one checkbox per item, toggling reports item order,
controlled value renders, disabled group and disabled item, roving arrows + Home/End, Space
toggles, description rendered, orientation attribute, empty list, ids stable across updates.
Custom content: indicator replaces the mark and is aria-hidden; radio item icon/description render
with their hooks; the accessible name is unchanged; a checkbox with indicator still toggles from
the keyboard.

Write ONLY the files listed. Never edit shared files (core src/index.ts, package.json, configs).
Report: files, tests, decisions (especially the checkbox shape you chose and why).