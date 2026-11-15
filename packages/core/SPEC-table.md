# table — the last missing component block

Read COMPONENT-GUIDE.md, components/{tree,virtual-list,sortable}.ts and docs/PLAN-COMPLETE.md.

## Files
- packages/core/src/components/table.ts
- packages/core/test/table.test.ts  (>= 24 tests)

## API
Props: columns (list of { id, header, kind? (text|number|date|actions, default text), align?,
width?, sortable? (false), cell? (fn (row) => Child[] | string) }), rows (list of records: a
list of Child[] | string per column? no: rows is `readonly Row[]` where Row = { id, cells:
readonly (Child[] | string)[] , disabled?: boolean }), rowIds? -> use row.id.
sortedBy (string), sortDirection (choice asc|desc), onSortChange (fn ({ id, direction }) |
(undefined)), selection (choice none|single|multiple, default none), selected (list of ids),
onSelectionChange (fn (ids)), emptyLabel (text, default "No rows"), label (text, required
accessible name), caption (text), stickyHeader (boolean, default true), onActivate (fn (id)) for
double click / Enter.

Markup: <table role="table"|grid> with thead>tr>th[scope=col][aria-sort=ascending|descending|none]
[data-sortable] each header a button[data-sort] when sortable; tbody>tr[aria-selected][data-
selected][tabindex roving]><td>; an empty state row/region when rows is empty (role=status).
Selection column: when selection !== none render a leading th[scope=col][data-selection] with a
select-all checkbox (aria-checked, indeterminate via data-indeterminate) and a per-row
checkbox (role=checkbox or a real input? use role=checkbox on a span, matching the kit's
checkbox component style: aria-checked, data-state).

Keyboard: Up/Down move the focused row, Home/End first/last, PageUp/PageDown by 10, Space
toggles selection (multiple) or selects (single), Enter activates, and header buttons respond to
Enter/Space/ArrowDown. Roving tabindex: exactly one row has tabindex=0 (the focused one, else
the first selected, else the first row). Disabled rows are skipped and cannot be selected.

Sorting: a click or Enter on a sortable header cycles asc -> desc -> none and reports through
onSortChange; the component does NOT sort (the host does), and aria-sort reflects the props.

## Tests
Render with headers and cells; aria-sort per direction; sort cycle reports asc/desc/undefined;
non-sortable header is a static th; single and multiple selection report; Space toggles;
select-all reports every enabled id and indeterminate state; keyboard movement including
PageUp/Down and Home/End; disabled rows skipped; Enter activates; empty state; caption and label
render; sticky header attribute; roving tabindex rules (focused/selected/first); rows update
re-render; a cell that returns Child[] renders elements.

Write ONLY the files listed. Never edit package.json, root configs, src/index.ts, capabilities.json,
or another agent's files. No new dependencies. A hanging test is your bug. No console/process
debug output in committed code. Verify with the command below and run it twice.
Report: files, tests, decisions, deviations, what you could not do and why.