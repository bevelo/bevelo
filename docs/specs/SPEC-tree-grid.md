# tree-grid — a tree with a column grid over it

Read COMPONENT-GUIDE.md, components/{tree,table}.ts. tree.ts has the flattening and the roving
keyboard contract; table.ts (being written in parallel, same batch) has the column grid — read
it before starting so the two agree on cells and headers. Do NOT edit tree.ts or table.ts.

## Files
- packages/core/src/components/tree-grid.ts
- packages/core/test/tree-grid.test.ts  (>= 18 tests)

## API
Props: columns (same shape as table's), items (the tree items: { id, label, children?, disabled?,
expanded? }), expanded (list of ids), defaultExpanded, selection (none|single|multiple), selected
(list of ids), onExpandedChange, onSelectionChange, label, caption, stickyHeader (true).

Markup: table[role=treegrid] > thead (headers as in table) > tbody > tr[role=row][aria-level]
[aria-expanded when it has children][aria-selected][data-expanded][tabindex roving] with a
leading toggle button in the first cell (button[aria-label="Expand"/"Collapse"] or
aria-expanded on the cell button) and the tree label in the first column; other columns come
from rows' cells. Flatten the visible rows from items+expanded (reuse tree's flatten semantics,
re-implemented locally if tree does not export it — check first).

Keyboard: Up/Down across visible rows, Right expands or moves to the first child, Left collapses
or moves to the parent, Home/End, Space toggles selection, Enter activates/expands. Roving
tabindex: focused row, else first selected, else first visible row; disabled rows skipped.

## Tests
Renders headers and visible rows; aria-level per depth; expand/collapse toggles and reports;
Right/Left semantics; Up/Down skip disabled; selection single/multiple; roving tabindex rules;
empty state; caption; sticky header; controlled expanded wins over item-level expanded; a
collapsed branch's rows are absent.

Write ONLY the files listed. Never edit package.json, root configs, src/index.ts, capabilities.json,
or another agent's files. No new dependencies. A hanging test is your bug. No console/process
debug output in committed code. Verify with the command below and run it twice.
Report: files, tests, decisions, deviations, what you could not do and why.