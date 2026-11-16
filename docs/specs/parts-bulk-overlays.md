# Bulk-port the remaining parts

Read /Users/milo/work/ui-sdk-repo freely (the reference source; live site https://ui-sdk.dev). The scoreboard is `node scripts/check-parts.mjs --dom` (it needs the docs site on 5321; if it is down, start it with `pnpm run docs`). Write only your files.

The reference's stylesheets address parts by `[data-slot="<component>-<part>"]`. We have ported all 54
stylesheets; the last gap is the elements themselves. `node scripts/check-parts.mjs --dom` lists them
per component (see `docs/selector-coverage.json`). This is a mechanical port: for each missing name,
read the reference's implementation of that part and the CSS rule that targets it, then add the same
element to our component - **same position, same role, same content** - renaming identifiers to ours.

Rules:
- One element per name, emitted always (or under the documented opt-in if the reference's part is
  optional), carrying `data-slot` (the reference name) and `data-part` (our name, single lowercase word).
- Roles/aria must be real: a title is the element that labels the dialog, a close button closes it, a
  handle is draggable, an indicator reflects state. Never an empty div added only to match a selector.
- Names that belong to the *example demo* rather than the component (a layout wrapper, a demo-only
  badge) are not parts: list them for me instead of inventing elements.
- Keep existing behaviour and tests green; re-run the scoreboard for your components and report the
  before/after counts.

## Groups:

**Overlays**: drawer (`drawer-backdrop`, `-close`, `-content`, `-description`, `-handle`, `-outlet`,
`-title`), alert-dialog (`-content`, `-description`, `-title`), menu (`menu-item`,
`menu-checkbox-item`, `menu-radio-item`, `menu-context-trigger`, `menu-item-indicator`),
trigger-menu (`-content`, `-hint`, `-input`, `-item`, `-item-icon`, `-status`), navigation-menu
(`-link`, `-link-icon`, `-viewport`).

## Files (yours)
- packages/core/src/components/{dialog,drawer,alert-dialog,menu,menubar,trigger-menu,navigation-menu}.ts
- packages/core/src/components/*.css is not yours; the ported stylesheets are already right.
- packages/core/test/parts-complete.test.ts (new)