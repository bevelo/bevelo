# New component: mention-menu (the reference's trigger-menu)

Read /Users/milo/work/ui-sdk-repo freely (reference source; live site https://ui-sdk.dev). Sibling agents edit other files; write only yours. Adding a component touches: core component + barrel/subpath, capabilities.json, a React wrapper (the Vue/Solid/Svelte wrappers are generated from it by scripts/generate-framework-adapters.mjs), examples/src/components/<name>.tsx + generated variant files, a docs page (generated from the registry) and llms.txt (regenerated). Do those steps for your component and say what you skipped.

The reference's `trigger-menu` is a **text-trigger suggestion menu**: a text field (usually a
textarea) where typing `/` or `@` at a caret opens a menu of suggestions anchored to the caret; the
menu filters as you type, inserts the chosen item's text, and reports the inserted range. Its
stylesheet (already ported) addresses `trigger-menu-content`, `-input`, `-item`, `-item-icon`, `-hint`,
`-status`, `-group-label`, `-list`, `-separator`, `-empty`.

Our kit has no such component (our `trigger-menu` is a button that opens a menu). Build it as a new
component named **`mentionMenu`** (`@ui-kit/core/mention-menu`, React `MentionMenu`) - do not rename the
existing `trigger-menu`.

## Files (yours)
- packages/core/src/components/mention-menu.ts + packages/core/test/mention-menu.test.ts
- packages/core/src/index.ts (barrel), packages/core/package.json (subpath)
- capabilities.json (one entry)
- packages/react/src/mention-menu.tsx (+ barrel/subpath)
- examples/src/components/mention-menu.tsx (3-4 variants) + run `node examples/scripts/split.mjs`
- regeneration: `node scripts/generate-framework-adapters.mjs`, `node apps/docs/scripts/check-llms.mjs`

## Behaviour
- `text` + `onTextChange` (controlled) or `defaultText` (uncontrolled); a `trigger` character
  (default `"@"`, allow `/`), an `items` list (id, label, description, icon?, keywords?), `onSelect`
  with `{ item, text, range }` (the text after insertion and the replaced range).
- Opens when the trigger character is typed at a word boundary, filters by the text between trigger
  and caret, closes on Escape / outside press / a space or the caret leaving the trigger word; the
  menu is positioned under the caret (a mirror element is the cheapest honest way in a textarea).
- Keyboard: arrows move, Enter/Tab accept, Escape closes, Home/End within the list; the field keeps
  focus while the menu is open (aria-activedescendant on the field, per the combobox pattern).
- ARIA: field is a combobox over a listbox, `aria-expanded`/`-controls`/`-activedescendant`, the menu
  is the `trigger-menu-content` element with `role=listbox`.

## Acceptance
- Tests: trigger opens, filter, keyboard accept inserts and reports the range, Escape closes without
  inserting, caret leaving the word closes, ARIA wiring, disabled/empty states.
- The component appears in the docs (its page renders with live examples, four framework tabs), the
  scoreboard's `trigger-menu-*` names are now painted by *this* component instead of being dead.
- `pnpm --filter @ui-kit/core test`, `@ui-kit/react test`, docs build; report the scoreboard delta and
  which parts are host-composed.