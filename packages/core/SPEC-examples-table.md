# Examples for the table family and the row-renderer seam (Phase 5)

Read examples/EXAMPLES-GUIDE.md first — it is the contract — then the components:
packages/core/src/components/{table,tree-grid,virtual-list,input}.ts, and
examples/src/components/{tree,virtual-list,input}.tsx as style references.

## Files (only these)
- examples/src/components/table.tsx (new, 4-5 variants)
- examples/src/components/tree-grid.tsx (new, 4-5 variants)
- examples/src/components/input.tsx (edit: the clearable prose is stale)
- examples/src/components/virtual-list.tsx (edit: add a renderRow variant now that the
  seam exists — the component takes a function of the index, and the React adapter converts
  what it returns)

## What to show
table: sortable columns (host-owned order, aria-sort reflecting it), multiple selection with
a select-all that preserves a disabled row, an actions column with real buttons, and an empty
state.
tree-grid: a small file tree with two columns, expansion controlled by the host, selection,
and a disabled branch.
input: the new wrapper root (clearable toggled after mount now works) — show the toggle.
virtual-list: a row renderer returning JSX (with a formatted label and a data attribute),
noting that rows are still keyed by index.

Rule 4 of the guide still applies (only row/stack/muted classes), except where a table needs a
width: use inline style on the host wrapper sparingly and say why in the notes.

Verify: cd /Users/milo/work/ui-next/examples && ../node_modules/.bin/tsc -p tsconfig.json
then re-run the registry: node scripts/registry.mjs (it is generated, and the docs app picks the
new files up automatically).

Write ONLY the files listed (the registry script rewrites src/index.ts — that is allowed, and
expected). Never edit components, apps, styles, or another agent's files. Report: files,
variants per component, and anything you could not show honestly.