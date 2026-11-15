# Emit the reference's data-slot names

Read /Users/milo/work/ui-sdk-repo freely (no node_modules; read source). Network works for pnpm add. Dev servers on 5320/5321/5322 are for the user; do not kill them.

The reference's example stylesheets target `[data-slot="..."]` (`avatar`, `avatar-image`,
`avatar-fallback`, `color-picker`, `color-picker-area`, `color-picker-area-canvas`, ...). Our components
emit `data-part` names instead, so those stylesheets match nothing and the examples look broken.

Add a `data-slot` attribute to the elements our components already create, using the reference's names
for the same element. This is an alias layer: `data-part` stays as it is (our contract), `data-slot` is
the compatibility name the ported stylesheets need.

## Files (yours)
- packages/core/src/components/*.ts (add `data-slot` where the element exists)
- packages/core/test/slots.test.ts (new): for every component with a slot name, assert the element
  exists and is the documented one

## How to derive the names
1. For each component, list the selectors in `ui-sdk-repo/examples/components/<name>/<name>.css` and
   `ui-sdk-repo/examples/styles/base.css`.
2. Map each slot name to the element in our DOM that plays that role (read the reference's React
   adapter and its primitive description for the same component). If our DOM has no such element, do
   NOT invent one - record the gap in your report (another agent needs the list).
3. Emit the slot name on the matched element, lowercase and hyphenated exactly like the reference's.

## Rules
- No new DOM nodes, no class changes, no role/aria changes, no CSS in this batch.
- Names are a separate namespace from `data-part`: an element can carry both.

## Acceptance
- `packages/core/test/slots.test.ts` pins the mapping (component -> slot names -> element role/aria
  hook), and existing suites stay green; core coverage gate passes.
- Report: the full mapping table, and every slot name the reference styles that our DOM cannot supply.