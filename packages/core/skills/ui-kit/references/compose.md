# Compose components

Every framework adapter exposes the same components under the same names. React: `import { Button, Dialog } from "@ui-kit/react"` or per-component `@ui-kit/react/button`. Vue/Svelte/Solid mirror it; web components ship custom elements.

## The one shape

- **Props are the core props.** `value`/`defaultValue`, `onValueChange` (Vue `v-model`, Svelte `bind:`, web properties/events). `details` on change callbacks carries `reason`, `source`, `cancel()`.
- **Parts are named surfaces.** Compound components expose their internals as parts: `Item.SwipeRow`, `Item.SwipeContent` in React; the same names in every framework (generated `*-parts` files). A part keeps the host's tag, children and attributes — the component's contract projects onto it.
- **Slots are children.** Where a component renders host content (item regions, dialog body, card content), children/slots fill them — never props named after internals.
- **State is attributes.** `data-state`, `data-disabled`, `data-open`, `aria-*`, and per-component CSS variables. Style those; never inline styles for state.

## Styling

- `@ui-kit/styles` ships `tokens.css`, `base.css`, `index.css` — import what the design needs; `data-slot` hooks are stable.
- Direction: no provider — components read `dir` from the page per element.

## When a component is missing

Check the exports list of `@ui-kit/core` (each component has a subpath like `@ui-kit/core/number-input`) before building — the library is broad (90+ components across forms, overlays, data, media). If it truly doesn't exist, [behaviors.md](behaviors.md) is the layer to compose it from.
