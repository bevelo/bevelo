# Changelog

## 0.1.0 (unreleased) — first public release

The first public release of Bevelo: a headless UI kit whose components are defined once in a framework-neutral kernel and rendered by thin adapters for five frameworks.

### Packages

- **Kernel.** `@bevelo/core` holds signals, `PropSchema`, `definePrimitive`, `bindPart` and the headless state machines for 85 components. `@bevelo/runtime` and `@bevelo/dom` supply the frame loop, measurement cache, layers, dismissal, focus management and portals.
- **Adapters.** `@bevelo/react` (React 19), `@bevelo/vue` (Vue 3), `@bevelo/solid` (SolidJS), `@bevelo/svelte` (Svelte 5) and `@bevelo/web` (custom elements) export the same 85 components. Vue components support `v-model` and emit typed events; Svelte components have typed props and `bind:` on their controlled state; form controls in `@bevelo/web` are form-associated custom elements. A lower-level headless parts layer is published at `<component>/parts` (experimental).
- **Engines.** `@bevelo/motion` (springs, keyframes, layout animation, presence, gestures), `@bevelo/dnd` (sensors, collision, sorting), `@bevelo/virtual` (variable-size lists and grids), `@bevelo/query` (async server-state caching, deduplication, retry, hydration, persistence and cross-tab sync), `@bevelo/canvas` (camera, culling, dirty-rect paint, connectors), `@bevelo/date` (civil dates, calendars, formatting) and `@bevelo/shortcuts` (scoped, layer-aware keyboard shortcuts).
- **Styling and tooling.** `@bevelo/styles` (design tokens and an optional base layer keyed off data attributes), `@bevelo/icons` (icons as path data) and `@bevelo/testing` (`mount`, `checkAria`, `checkPattern`, `checkDirection`, `checkServer`).

### Capabilities

- **Accessibility.** Components follow the WAI-ARIA Authoring Practices for roles, states and keyboard interaction, and work in both reading directions.
- **Server rendering.** Core renders a component's markup as a string with no DOM (`toMarkup`), and the React adapter's server markup matches what hydration produces.
- **Agent surface.** `snapshot()`, `query()` and `act()` describe a mounted interface by role, name and state, and drive it through the same events a person would.
- **Styling.** Components emit `data-part` and state attributes instead of classes, so a theme is a token override and a variant is one selector.
- **Hybrid popups.** Menus can render inline inside a host popover, so strict command rows can compose with product controls while the host owns placement, dismissal and focus handoff.
- **Verification.** Examples are checked for accessibility, server rendering and keyboard patterns, with browser layout checks, end-to-end tests and per-subpath size budgets.

### Type contracts

- Overlay placement inputs (`side`, `align`, `padding`, `boundary`, `anchor` and `arrow`) are typed as the values the positioning engine accepts instead of `unknown`. Dialog-family dismissal reasons are modeled as shared base reasons plus component-specific extensions, so the core and React adapters no longer rely on `as never` at those boundaries. Solid composition uses explicit opaque handle/render boundary types, and its combobox and sortable props name the value and root-state types they transport. Vue composition types optional popup props without present-`undefined` values, names the text-or-object change values emitted by date and time inputs, and uses the kernel's `Child` descriptions for menu and toggle-group icons instead of opaque arrays. Paged query functions now use an `InfiniteQueryFnContext` with a required page parameter instead of encoding that distinction through a conditional `never` type, and query/testing sources are covered by the type-escape guard. Svelte primitive handles now expose an opaque typed instance transport for binding and updates instead of `never` inputs. Web strict compositions now distinguish renderer-owned `StrictTreeChild`/`StrictElementDescription` trees from the kernel's DOM-free `Child` descriptions, overlay controller requests are generic over the element api they control, and date-picker placement and value inputs use explicit core types instead of `never` erasures. Strict part composition returns a nullable `StrictPartDescription`, so missing optional parts and scalar attribute contracts are representable; explicit part keys now stay renderer metadata instead of becoming DOM attributes.
