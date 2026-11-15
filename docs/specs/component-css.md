# Port the 61 per-component example stylesheets

Read /Users/milo/work/ui-sdk-repo (the reference kit) freely - it has no node_modules, read its source. Network works for pnpm add. Dev servers on 5320/5321/5322 are for the user to look at; do not kill them (a build may restart them, that is fine).

`ui-sdk-repo/examples/components/<name>/<name>.css` - 61 files, each scoped `@scope ([data-example])`
and keyed on `[data-slot="..."]`. They are the reason the reference's demos look designed. Port them.

## Files (yours)
- examples/styles/components/<name>.css (61 files, copied and adapted)
- examples/styles/components/index.css (imports every one)

## Rules
- Copy the file, then adapt selectors: the reference's slot names are `<component>` and
  `<component>-<part>` (avatar, avatar-image, avatar-fallback; color-picker,
  color-picker-area, color-picker-area-canvas, ...). Another agent is adding those `data-slot` names to
  the core components, so keep the selectors as they are wherever our DOM can match them, and record a
  `/* adapted: ... */` comment for each selector you have to change.
- Variables come from `examples/styles/tokens.css` (the other agent's file): use them, do not define
  duplicates.
- Do not edit packages/core, packages/styles, apps/**. If a component cannot match a selector, list it
  for me instead.

## Acceptance
- The CSS parses (`node scripts/check-css.mjs` covers @ui-kit/styles only, so also run a parse of these
  files - add `examples/styles/*/**` to whatever check is cheapest, and say which).
- Screenshots (light+dark) of every component page's first example after the layer lands, under
  /tmp/component-css/, and a list of components whose example still looks wrong, with the selector
  that does not match.