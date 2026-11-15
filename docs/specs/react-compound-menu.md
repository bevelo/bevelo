# A compound Menu for React, matching the idiom hosts expect

Today the only way to render a menu from React is to hand `menu` an `items` array and an anchor
element. The reference kit's React API is compound:

    <Menu onAction={(value) => log(value)}>
      <MenuTrigger>Open menu</MenuTrigger>
      <MenuContent>
        <MenuGroup label="Project">
          <MenuItem value="overview">Overview</MenuItem>
          <MenuItem value="members" disabled>Members</MenuItem>
        </MenuGroup>
        <MenuSeparator />
        <MenuSub>
          <MenuSubTrigger value="help">Help</MenuSubTrigger>
          <MenuSubContent>
            <MenuItem value="docs">Documentation</MenuItem>
          </MenuSubContent>
        </MenuSub>
      </MenuContent>
    </Menu>

## Files
- packages/react/src/compound/menu.tsx (new: the whole family; do not touch the generated menu.tsx)
- packages/react/src/index.ts (edit: export the family — the generated `Menu` keeps its name, so
  export the compound one as `Menu` and the data-driven one as `MenuData`; the lead will fix the
  barrel if it conflicts, so list exactly what you export in your report)
- packages/react/test/compound-menu.test.tsx (new, >= 16 tests)

Read packages/core/src/components/menu.ts (the data model: items, kinds, submenus, groups, the
anchor/placement props) and packages/react/src/component.tsx.

## How it works
Parts are markers: none of them renders a kit element. The root walks its React children once
(recursively through fragments and arrays) and builds the `items` array the `menu` component takes:

| part | builds |
|---|---|
| `MenuItem` | `{ id: value, label, kind: "item", shortcut?, icon?, disabled? }` |
| `MenuItem kind="checkbox" checked` | `{ kind: "checkbox", checked }` |
| `MenuItem kind="radio" checked` | `{ kind: "radio", checked }` |
| `MenuSeparator` | `{ kind: "separator" }` |
| `MenuGroup label` | `{ kind: "group", label, children: [...] }` |
| `MenuSub` | `{ kind: "submenu", id, label (from MenuSubTrigger), icon?, children: [...] }` |

- `MenuTrigger` renders a real `button[aria-haspopup=menu][aria-expanded]` (the same markup the
  data-driven trigger-menu renders), forwards its props (className, disabled, onClick is chained
  after the toggle), and hands its element to the root as the menu's `anchor`.
- The root renders the trigger, then `menu` with `items` + `anchor` + `open`/`defaultOpen` +
  `onOpenChange`, and maps `onAction(value)` from the component's `onSelect`.
- Label text inside `MenuItem`/`MenuGroupLabel` may be a string or JSX: convert with `toChildren`
  and remember `label` in the data model is text — so a JSX label is flattened to its text (state
  that plainly, or accept `Child[]` if core allows; it does not — labels are text).
- Unknown children (a stray `<div>`) are ignored with a dev-time warning? No: ignore silently and
  document that only the parts are read.

## Also export
- `MenuItem`, `MenuItemGroup`, `MenuSeparator`, `MenuSub`, `MenuSubTrigger`, `MenuSubContent`,
  `MenuGroup`, `MenuGroupLabel`, `MenuContent`, `MenuTrigger`, `Menu`.
- `MenuProps` and the part props types.

## Tests
Renders a trigger and an open panel; the built items match the tree (group label, separator, two
items); `onAction` fires with the value and the menu closes; a disabled item cannot be activated;
submenu opens on the trigger and its items are present; checkbox/radio items report their kind;
controlled `open` works; a trigger's own onClick still runs; `defaultOpen` renders the panel without
interaction; no parts leak DOM (only the trigger and the panel exist).

Write ONLY the files listed. Never edit core or other packages. Report: files, exact exports, tests,
and anything you could not do.