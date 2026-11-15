# The styling truth: one stylesheet, verified against the real markup

The docs look unstyled, and the reason is now visible: there are two competing stylesheets.
`@ui-kit/styles/base.css` is written against the components' attributes, and
`examples/src/styles.css` is a legacy demo sheet written before those attributes existed
(generic `button`, `[role=group]`, `[role=checkbox]` rules). The apps import base.css first and the
legacy sheet second, so the legacy sheet wins: the checkbox floats away from its label, labels
wrap into a narrow column, and stages are mostly empty. Screenshot evidence:
/tmp/docs-checkbox.png.

Fix it by having one source of truth, then verifying that source against what the components
actually render.

## Files
- examples/src/styles.css — **rewrite to layout only**: `.row`, `.stack`, `.muted`, `.stage-row`,
  `.grid-2`, `.sr-only`, and nothing that styles a kit component. Delete every rule that targets
  button/input/[role=*]/[data-*] of the kit.
- packages/styles/src/base.css — fix what the screenshots show is wrong, and fill the gaps the
  components expose (checkbox/radio/switch indicator geometry including the native-input shape,
  label/field layout, tabs, menus and submenus, dialogs/drawers/toasts, table/tree-grid, slider
  track/thumb, progress/meter, avatar, timeline, calendar grid, select/combobox, tooltip,
  scroll-area, virtual-list, carousel, resizable, tree, pagination, segmented control, rating).
- packages/styles/README.md — a short "how the base layer is verified" section pointing at this
  spec's method.

## Method (this is the point of the batch)
1. Build a fixture page (`/tmp/fixture.html`) that loads `packages/styles/src/index.css` and
   contains **real markup rendered by the components**, not hand-written HTML: use the same jsdom
   preamble as `examples/scripts/prerender.mjs` to mount one example per component and serialize
   the markup, then embed all fragments in the fixture.
2. Screenshot the fixture in headless Chrome at 1280 wide, light and dark
   (`--force-dark-mode` or a `data-theme="dark"` wrapper), and inspect the images.
3. Fix base.css until: every component has a visible, sensible shape; labels sit next to their
   controls; indicators are 16px boxes/24px switches; menus/panels have surface + shadow + radius;
   tables have header weight and row separators; nothing overflows its container.
4. Keep the tokens-only rule (no colour literals) and the attribute-only rule (no class names
   invented for kit components).
5. Report the before/after screenshots you kept (paths) and the list of rules you had to change.

## Acceptance
- No kit-component rule remains in examples/src/styles.css.
- The fixture screenshots show every component family styled, in light and dark.
- `node scripts/check-css.mjs` passes; `pnpm build` passes.

Write ONLY the files listed (plus temporary fixture files under /tmp). Report: rules changed, what
was structurally wrong in the components' markup that the stylesheet had to work around, and the
screenshot paths.