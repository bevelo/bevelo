# disclosure batch — accordion, collapsible, tabs, toggle, toggle-group

Read COMPONENT-GUIDE.md and packages/core/src/components/calendar.ts (roving tabindex,
id wiring) + its tests. Build all five.

## Files (only these)
packages/core/src/components/{accordion,collapsible,tabs,toggle,toggle-group}.ts
packages/core/test/{accordion,collapsible,tabs,toggle,toggle-group}.test.ts

Each >= 12 tests (tabs and accordion >= 16).

## accordion
Props: value (list of open item values), defaultValue, type (choice single|multiple),
collapsible (true), disabled, onValueChange (fn (values: string[]) => void), items
(list of { value, label, disabled?, content?: Child[] }).
Renders div[data-orientation] with one item per entry: a button[aria-expanded]
trigger (id `<id>-trigger-<value>`) and a div[role=region][aria-labelledby] panel
(id `<id>-panel-<value>`), panel present only when open (or hidden when the host passes
keepMounted). Trigger roving tabindex (Up/Down/Home/End), Enter/Space toggles, single
mode closes others and respects collapsible=false (cannot close the last open one),
disabled items are skipped and cannot toggle.

## collapsible
Props: open, defaultOpen, disabled, onOpenChange, label. A single trigger + panel pair
with the same id wiring; button[aria-expanded][aria-controls]. The simplest correct
disclosure.

## tabs
Props: value, defaultValue, orientation (horizontal|vertical), activationMode
(automatic|manual), mountAllPanels (false), disabled, onValueChange, items (list of
{ value, label, disabled?, content?: Child[] }).
Renders div > div[role=tablist][aria-orientation] with button[role=tab][aria-selected]
[aria-controls][tabindex roving] and div[role=tabpanel][aria-labelledby][tabindex=0].
Arrows move (automatic also selects), manual activation selects on Enter/Space, Home/
End, disabled tabs skipped and not selectable, RTL follows reading direction for
horizontal; panels are removed unless mountAllPanels, and hidden ones get `hidden`.

## toggle
Props: pressed, defaultPressed, disabled, label, icon (Child[]), onPressedChange.
button[aria-pressed][data-state=on|off]; click toggles; Space/Enter come from the
native button; disabled refuses.

## toggle-group
Props: value (list of pressed values), defaultValue, type (single|multiple),
orientation, disabled, onValueChange, items (list of { value, label, disabled? }).
Renders div[role=group][aria-orientation] containing button[aria-pressed] items with
roving tabindex; Space/Enter toggles; single mode keeps at most one pressed; disabled
items skipped. Document that single-select toggle groups are NOT radio groups (aria-
pressed, not aria-checked).