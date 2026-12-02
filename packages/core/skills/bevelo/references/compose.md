# Compose components

Every framework adapter exposes the same components under the same names. React: `import { Button, Dialog } from "@bevelo/react"` or per-component `@bevelo/react/button`. Vue/Svelte/Solid mirror it; `@bevelo/web` ships `bevelo-*` custom elements (`<bevelo-button>`).

## The one shape

- **Props are the core props.** `value`/`defaultValue`, `onChange` (Vue `v-model`, Svelte `bind:`, web properties/events). `details` on change callbacks carries `reason`, `source`, `cancel()`.
- **Parts are named surfaces.** Compound components expose their internals as `<Component><Name>Part` exports: `ItemSwipeRowPart`, `ItemSwipeContentPart`. React serves them from `@bevelo/react/<component>/parts`; Vue and Solid export them from the package root. A part keeps the host's tag, children and attributes — the component's contract projects onto it.
- **Slots are children.** Where a component renders host content (item regions, dialog body, card content), children/slots fill them — never props named after internals.
- **State is attributes.** `data-state`, `data-disabled`, `data-open`, `aria-*`, and per-component CSS variables. Style those; never inline styles for state.

## Styling

- `@bevelo/styles` ships `tokens.css`, `base.css`, `index.css` — import what the design needs; `data-part` and `data-slot` hooks are stable.
- Direction: no provider — components read `dir` from the page per element.

## When a component is missing

Check the exports list of `@bevelo/core` (each component has a subpath like `@bevelo/core/number-input`) before building — the library is broad (90+ components across forms, overlays, data, media). If it truly doesn't exist, [behaviors.md](behaviors.md) is the layer to compose it from.
