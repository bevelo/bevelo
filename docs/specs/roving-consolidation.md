# Spec: one focus engine for every group

Status: **not started**. This is the last item of the third audit that is a refactor
rather than a fix, written down so the claim in the docs and the code can stop
disagreeing in either direction.

## Where it stands (measured)

| fact | count |
|---|---|
| components | 61 |
| components whose arrows come from `engines/roving.ts` | 8 — checkbox-group, menu, menubar, navigation-menu, pagination, segmented-control, token-input, toolbar |
| components with their own `keydown` handler | 43 |
| components holding their own `Map<key, element>` just to move focus before a patch | 11, 13 maps — accordion, calendar, menu, navigation-menu, radio, sortable, table, tabs, toggle-group, tree, tree-grid |

The roadmap used to say "every roving group runs on one engine". It did not, and
saying so hid the real shape:

- **Flat groups** (a list of items, arrows move one axis) fit the engine exactly.
- **Grid groups** (calendar, table, tree-grid) need two axes, a row/column model,
  and a key that sometimes means "move" and sometimes "activate".
- **Tree groups** (tree, tree-grid) need expand/collapse as a first-class key
  result, not a side effect.
- **Menus** need the engine plus a submenu layer, which is why menu already uses the
  engine for its items and still owns a keydown for typeahead and Escape.

So the engine is not wrong, it is narrow. The duplication is in the two bookkeeping
jobs every group repeats: "which element belongs to this item key" and "which key
owns the tab stop".

## The plan

### 1. `createItemRegistry<Key>()` in `engines/`

```ts
const items = createItemRegistry<string>();
items.set("billing", element);   // from a ref
items.delete("billing");
items.focus("billing");          // only if still connected; returns whether it did
items.get("billing");
```

Replaces 13 copies of the same six lines. No behaviour change, so tabs, accordion,
toggle-group, radio and sortable can move over with their existing tests as the
acceptance criteria.

### 2. `createGridFocus(container, options)` in `engines/`

```ts
createGridFocus(grid, {
  rowSelector: '[role="row"]',
  itemSelector: '[role="gridcell"], [role="columnheader"]',
  orientation: "horizontal",   // which arrow pair moves inside a row
  loop: false,
  isDisabled: (item) => …,     // skipped, not focused
});
```

Adds up/down as a row step, Home/End as row ends, Ctrl+Home/Ctrl+End as grid
ends, and reports the move so a component can select or announce. Migration order,
each one a separate change with its own tests:

1. `table` (arrows over cells, no selection on move)
2. `calendar` (skip disabled dates — the predicate is already in the component)
3. `tree-grid`
4. `tree` (adds expand/collapse through the engine's `onKey` hook)
5. `menu`/`navigation-menu` (submenu layer stays the component's)

`toggle-group`, `radio`, `sortable`, `tabs` and `accordion` move to the item
registry only: their arrow handling already *is* the flat contract and should be
expressed through the engine if it fits their selection coupling.

### 3. What "done" means

- No component holds a `Map<key, element>` for focus.
- No component has a keydown handler that moves focus by hand, except where the
  key means something other than movement (typeahead, Escape, expand/collapse).
- `engines/roving.ts` and `engines/grid.ts` have the only copies of arrow-key
  semantics, tested without a component.
- Every component's existing suite passes unchanged. That is the whole safety net:
  these tests were written against behaviour, not against the implementation.

## Why it was not done in the audit pass

It touches 13 components, each with a keyboard contract that users depend on, and
its failure mode is subtle (a tab stop in the wrong place, a skipped-but-focusable
cell). Bundling it with the fixes that *were* defects would have made the diff
unreviewable and the regressions unattributable. The audit's honest output was to
correct the claim and write this down.
