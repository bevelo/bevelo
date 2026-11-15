# Changelog

## Working tree (uncommitted): server rendering, the agent surface, and three gates

The four things the previous pass listed as "not fixed" were reopened:

- **Real SSR.** Core gained `describe(definition, props)` (one render's description with no DOM) and
  `toMarkup(description)` (the string renderer). The React adapter renders that description as React
  elements on its server pass and during hydration, so `renderToString` returns the component's own
  markup and hydration agrees with it. `pnpm check:ssr` renders all 277 examples in a process with no
  `document`. Two structural limits documented in the README: host React children are client-only
  (they arrive through a portal), and a component that generates ids needs `id` passed.
- **The agent surface.** `@ui-kit/core` exports `snapshot()`, `act()` and `resetAgentRefs()`: roles,
  names, ARIA state, values, focus and a text outline, plus click/focus/press/type actions that
  dispatch the events the components already handle. Accessible name and role moved from
  `@ui-kit/testing` into core so the agent and the checker cannot disagree.
- **A browser gate.** `pnpm check:browser` drives real Chrome over the DevTools protocol (no
  Playwright: not installable offline) against the built docs and asserts the four things jsdom
  cannot: an SVG paints a real box, a pointer drag moves a slider, a modal makes the page `inert` and
  locks scroll, Escape closes it and returns focus.
- **The capability registry verifies itself.** `pnpm capabilities` now loads each package and fails
  when a capability names an export that is not there. It immediately caught one false claim
  (`dnd.sortable-animation` naming a `sortable` export dnd does not have — the animation is the
  component's, in core). The registry also gained the seven core capabilities it never described.

### Parity pass on the two surfaces the reference sells

- **`@ui-kit/testing` now has the reference's four checks**, and each one is used:
  `mount` (unchanged), `checkAria` (the repo-wide gate), `checkPattern` (APG sequences for tabs,
  accordion and listbox, now able to assert `aria-activedescendant`), **`checkDirection`** (mounts a
  component in both reading directions and requires the mirrored arrow to do the same thing — six
  components covered, and a direction-blind control is a test fixture that proves it fails), and
  **`checkServer`** (traps `document`, `window`, observers, `Date.now` and `Math.random`, renders, and
  names the global a component reached for; it is only possible because core now has a render pass with
  no DOM).
- **The agent surface grew the parts a model needs beyond `snapshot`/`act`:** `query` (find by words,
  kind, or inside a node), addressing by `target` ("Open settings") as well as by `ref`, batches that
  stop at the first refusal, per-node `component` + `actions` from a live-instance registry, the
  `data-agent-confirm` / `data-agent-secret` / `data-agent-ignore` policy, and `agentTools` as JSON
  Schema.
- **The three agent items that were still behind are in.** `act` returns `changes` (value, checked,
  selected, expanded, pressed, disabled, focus, added, removed) from the same described tree a snapshot
  walks; `act({ kind: "invoke", action, args })` calls one of the api methods the node lists, so a model
  can set a value in one step like the reference; and a component that leaves the page becomes an
  `offPage` record with the state it had (bounded to twenty, cleared by `resetAgentRefs`), acting on
  which answers `off-page`. Only `registerTools` (WebMCP) is left, and it cannot be tested here.

Still blocked, and now by evidence rather than assumption: vue/solid/svelte and
`@vitest/coverage-v8` are not in the offline store (`pnpm add --offline` fails for all four). The
roving engine consolidation remains a refactor rather than a fix: eight flat groups run on
`engines/roving.ts`, and the grid-shaped ones still own their arrow handling, which the roadmap now
says instead of claiming one engine.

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
