# Changelog

## Working tree (uncommitted): the third audit pass

Three defects the gates could not see, and the gate that now catches their class:

- **StrictMode killed every React component.** The instance was created during render and disposed
  in an effect cleanup; StrictMode runs that cleanup and then the effect again, so the instance
  React still held was dead (presses did nothing, props stopped applying). Disposal is now
  deferred one microtask and cancelled by the re-arm, and the adapter rebuilds an instance that a
  previous lifetime released. Pinned by `packages/react/test/strict-mode.test.tsx`.
- **A server render threw.** `renderToString` of any component raised
  `ReferenceError: document is not defined`, and with a jsdom in scope it raised "Portals are not
  currently supported by the server renderer" instead. The adapter now asks React for its server
  snapshot (`useIsClient`), so a server pass builds nothing and renders nothing portalled, and the
  component appears on the client render after hydration. Pinned by
  `packages/react/test/server.test.tsx` and `hydration.test.tsx`. This is not SSR: the kit has no
  server renderer, and the README says so.
- **SVG descriptions were built in the HTML namespace.** `create()` used `document.createElement`,
  so the icon descriptions `@ui-kit/icons` produces (and any `icon` prop on a component) painted
  nothing. The renderer now picks the namespace by tag and inherits it down the subtree.

Accessibility, found by mounting all 277 examples and checking the live document rather than a
prerendered string:

- `aria-controls` no longer names a panel that is not mounted (accordion, collapsible, tabs,
  combobox, autocomplete, token-input). Tabs now mount every panel by default, which is what the
  pattern expects; `mountAllPanels={false}` restores the lazy behaviour and drops the reference.
- `image-cropper`: `role="img"` moved from the viewport to the `<img>`, so the crop slider is not a
  focusable control inside a role whose children are presentational (the audit's finding #3).
- `table`: each row's selection checkbox is named after its row (`selectionLabel` overrides).
- `slider`: the examples name it, and the gate fails a `role="slider"` with no accessible name.

Contract and consistency:

- One id implementation (`core/src/id.ts`): host `id` wins, generated ids are
  `ui-kit-<component>-<n>`, allocation is lazy. `id` props added to dialog, autocomplete, command,
  navigation-menu, trigger-menu, scroll-area, listbox, select, combobox.
- `document.activeElement` reads moved into the platform layer (`activeElement`, `isFocused`).
- `pagination` gained `defaultPage`; `textarea` renders a stable wrapper, so `clearable` and
  `showCount` can be turned on after creation.
- `@ui-kit/testing` is now used: `checkAria` runs over every example in `pnpm verify`, and
  `checkPattern` runs real APG sequences for tabs, accordion and listbox (it learned to check
  `aria-activedescendant`, without which a listbox sequence could not be expressed).

Written from the git history, newest last, grouped by the milestone each commit closed.
Versions are not tagged yet: the packages are workspace-internal and every consumer is in
this repository.

- `4b2f32e` (2026-11-14) feat: ui-next monorepo — core, react adapter, examples, playground, docs
- `a5238d9` (2026-11-14) feat: four foundation domains — motion, dnd, virtual, date
- `3e61c75` (2026-11-15) feat: components over the domains, and conformance suites for all four
- `d678d77` (2026-11-15) feat: platform layer and 23 components (forms, disclosure, navigation, display)
- `46f73dd` (2026-11-15) feat: overlays, specialised inputs, date family and layout (17 components)
- `283098d` (2026-11-15) feat: menus, selection surfaces, media and token inputs — component set complete
- `d7190e6` (2026-11-15) feat(docs): examples for all 57 components, and a docs site generated from them
- `f50b33b` (2026-11-15) docs: extend the component audit with what the remaining examples found
- `8fed532` (2026-11-15) feat: custom element adapter, React composition, and 20 audit fixes
- `dc96ea6` (2026-11-15) docs(examples): a dialog authored with JSX, now that children convert
- `c13bcec` (2026-11-15) feat: attaching layer, layout animation, date-fns adapter, a11y and SSR ids
- `8ba8e8e` (2026-11-15) feat(dnd): modifiers, multi-container, animated gaps, and menu polish
- `ca5806a` (2026-11-15) feat: table family, virtual headers, timezone, orchestration, row-renderer seam
- `3fd1067` (2026-11-15) feat(docs): examples for the table family, table styles, and the release gate
- `c2020f8` (2026-11-15) docs: collect the batch specs under docs/specs
- `d242147` (2026-11-15) docs: record the completed state in the roadmap
- `7bbc2d9` (2026-11-15) feat: gesture recognition, swipe in the carousel and the drawer, docs search
