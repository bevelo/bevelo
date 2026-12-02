<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo-light.svg" />
    <img alt="Bevelo" src="./docs/assets/logo-light.svg" width="210" />
  </picture>
</p>

<p align="center">
  <strong>A cross-framework headless UI kit and interaction engine suite built on one pure primitive kernel.</strong>
</p>

<p align="center">
  React 19 · Vue 3 · SolidJS · Svelte 5 · Web Components · TypeScript · MIT License
</p>

---

**Bevelo** (`@bevelo/*`) separates component state machines, accessibility contracts, and DOM interactions from rendering frameworks. You author or consume a component once via `definePrimitive` + `PropSchema` + `bindPart`, and ship thin, idiomatic wrappers across **React 19**, **Vue 3**, **SolidJS**, **Svelte 5**, and **Web Components**, backed by standalone engines for motion, drag-and-drop, virtualization, canvas editing, civil dates, and scoped shortcuts.

## Why Bevelo

- **One Headless Kernel, Five Frameworks**: Full 85-component export parity across `@bevelo/react`, `@bevelo/vue`, `@bevelo/solid`, `@bevelo/svelte`, and `@bevelo/web`, plus composable `-parts` surfaces and strict custom elements.
- **Zero-Allocation Hot Paths & Document Isolation**: Unified `DocumentRuntime` (read/compute/write frame batching, cached rects, reduced-motion signals), per-document layer stacks/focus traps/inert management, Shadow DOM traversal, and tree-shakeable subpaths.
- **Standalone Production Engines**:
  - `@bevelo/motion`: Closed-form springs, FLIP layout scenes, WAAPI/View Transitions, presence, gesture recognition, and timelines.
  - `@bevelo/dnd`: Pure collision geometry, multi-container sorting, auto-scroll, pointer/keyboard sensors, and `@dnd-kit` compatibility shims.
  - `@bevelo/virtual`: Fenwick-tree variable height indexing, anchored scrolling, bidirectional lists, and 2D grids.
  - `@bevelo/canvas`: Spatial-indexed scene graph (`memory` / `structure`), orthogonal/curved obstacle-avoiding connectors, CRDT ordering keys, dirty-rect rendering, and CJK text layout.
- **Agent-Ready & Strictly Verified**: Built-in decoupled `snapshot` / `act` / `observe` hooks (`/agent` subpath), 367 SSR & WCAG accessibility checks, Chrome DevTools real-layout gates, Playwright E2E coverage, and gzipped subpath size budgets.

## Packages

All 19 library packages live under the `@bevelo/*` npm scope with strict unidirectional dependency tiers (`0 -> 5`) and explicit `@stable` / `@experimental` stability tags:

| Package | Version | Tier | Description |
| --- | --- | --- | --- |
| [`@bevelo/core`](./packages/core) | `0.1.0` | 2 | Signals, `PropSchema` primitives, `bindPart` kernel, headless component machines |
| [`@bevelo/runtime`](./packages/runtime) | `0.1.0` | 0 | Per-document frame scheduler, measurement cache, environment signals, pointer tracking |
| [`@bevelo/dom`](./packages/dom) | `0.1.0` | 1 | Layer stack, dismissal arbitration, focus trap, inert manager, roving focus, live announcer |
| [`@bevelo/react`](./packages/react) | `0.1.0` | 4 | React 19 adapter (headless, compound parts, `Stage` motion) |
| [`@bevelo/react-compat`](./packages/react-compat) | `0.1.0` | 5 | framer-motion (`/motion`) and dnd-kit (`/dnd-kit`) shaped APIs over the engines |
| [`@bevelo/vue`](./packages/vue) | `0.1.0` | 4 | Vue 3 adapter (components, `usePrimitive`, `Teleport` layers, SSR support) |
| [`@bevelo/solid`](./packages/solid) | `0.1.0` | 4 | SolidJS adapter (fine-grained signal parts, controllers, SSR support) |
| [`@bevelo/svelte`](./packages/svelte) | `0.1.0` | 4 | Svelte 5 runes adapter (`use:bindPartAction`, `use:portal`, SSR support) |
| [`@bevelo/web`](./packages/web) | `0.1.0` | 3 | Web Components (`defineStrictElement`, attribute/property codecs, LIS DOM renderer) |
| [`@bevelo/motion`](./packages/motion) | `0.1.0` | 1 | Clocked animation engine, springs, FLIP layout scenes, View Transitions, gestures |
| [`@bevelo/dnd`](./packages/dnd) | `0.1.0` | 1 | Drag-and-drop geometry, sensors, modifiers, multi-container and sortable engines |
| [`@bevelo/virtual`](./packages/virtual) | `0.1.0` | 1 | Virtualized 1D lists, sticky headers, and 2D grids with Fenwick size trees |
| [`@bevelo/canvas`](./packages/canvas) | `0.1.0` | 3 | Interactive whiteboard/canvas engine, spatial hash, connectors, tools, text & export |
| [`@bevelo/date`](./packages/date) | `0.1.0` | 0 | Integer civil dates, calendar grids, ranges, Intl formatting, timezone helpers |
| [`@bevelo/date-fns`](./packages/date-fns) | `0.1.0` | 1 | `date-fns` token formatting/parsing bridge for `@bevelo/date` |
| [`@bevelo/shortcuts`](./packages/shortcuts) | `0.1.0` | 3 | Layer-aware scoped keyboard shortcuts with platform chords and `aria-keyshortcuts` |
| [`@bevelo/styles`](./packages/styles) | `0.1.0` | 0 | Design tokens (`light-dark()`) and attribute-keyed base CSS layer (`@layer ui-kit`) |
| [`@bevelo/icons`](./packages/icons) | `0.1.0` | 0 | Framework-free geometric icon descriptions |
| [`@bevelo/testing`](./packages/testing) | `0.1.0` | 3 | Contract test helpers (`mount`, `checkAria`, `checkPattern`, `checkDirection`, `checkServer`) |

Workspace apps & examples:
- [`@bevelo/examples`](./examples): Cross-framework example registry (367 examples)
- [`apps/playground`](./apps/playground): Interactive fixture workbench
- [`apps/docs`](./apps/docs): TanStack Start + Fumadocs documentation site

## Installation

Install `@bevelo/core`, your framework adapter, and optionally `@bevelo/styles`:

```sh
# React 19
pnpm add @bevelo/core @bevelo/react @bevelo/styles

# Vue 3
pnpm add @bevelo/core @bevelo/vue @bevelo/styles

# SolidJS
pnpm add @bevelo/core @bevelo/solid @bevelo/styles

# Svelte 5
pnpm add @bevelo/core @bevelo/svelte @bevelo/styles

# Web Components
pnpm add @bevelo/core @bevelo/web @bevelo/styles
```

## Quick Start

Import tree-shakeable component subpaths (recommended) or from the package root:

```tsx
import "@bevelo/styles/tokens.css";
import "@bevelo/styles/base.css";
import { Button } from "@bevelo/react/button";
import { Dialog } from "@bevelo/react/dialog";

export function Example() {
  return (
    <Dialog label="Preferences">
      <Button variant="primary" label="Save changes" />
    </Dialog>
  );
}
```

### Primitive Authoring (`@bevelo/core`)

Primitives declare typed options with `PropSchema`, reactive `state`, optional `live` attributes for zero-rerender DOM updates, `selects` per slot for fine-grained adapter updates, and shared `slot.bind` hooks:

```ts
import { definePrimitive } from "@bevelo/core";

export const badgePrimitive = definePrimitive({
  name: "badge",
  options: {
    label: "string",
    tone: "string",
  },
  defaults: {
    label: "",
    tone: "neutral",
  },
  state: (options) => ({ label: options.label ?? "", tone: options.tone ?? "neutral" }),
  slots: (state) => ({
    root: {
      tag: "span",
      attrs: () => ({ "data-tone": state.tone }),
    },
  }),
});
```

## Origin & Acknowledgments

Bevelo evolved from and is inspired by **UI SDK (`ui-sdk`)** (`definePrimitive` kernel, description renderers, framework example architecture, and token/attribute design). Building on that foundation, Bevelo re-architected the runtime and engine stack for standalone open-source production use:

- Renamed and scoped all 18 packages under `@bevelo/*` (`0.1.0`) with `publishConfig` ESM + `.d.ts` distributions so they publish cleanly to npm without colliding with upstream scopes.
- Unified `@bevelo/runtime` (`DocumentRuntime`) and multi-document `@bevelo/dom` layer/focus/inert/announcer coordination with Shadow DOM traversal and reduced-motion fast paths.
- Hardened `@bevelo/virtual`, `@bevelo/dnd`, `@bevelo/motion`, and `@bevelo/canvas` (spatial hash indexing, incremental connector routing, dirty-rect alignment, CJK text wrapping, and FLIP counter-scale/nested ancestor corrections).
- Decoupled optional `/agent` introspection hooks from core component subpaths to minimize consumer bundle sizes.
- Closed all component parity gaps across React, Vue, Solid, Svelte, and Web Components, including fixing `StrictElement` prototype property shadowing on native DOM elements.

## Development & Verification

```sh
pnpm install                  # install workspace dependencies
pnpm typecheck                # typecheck all 20 packages and apps
pnpm build:packages           # build all 16 TS packages to dist/ (ESM + .d.ts) and validate publishConfig.exports
pnpm test                     # run unit test suites (use --concurrency-limit 1 on loaded machines)
pnpm coverage                 # enforce per-package V8 coverage + Chromium browser tests
pnpm test:e2e                 # build apps and run Playwright E2E tests (docs, playground, docs-app)
pnpm verify                   # run the full CI verification pipeline
```

Further documentation:
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [COMPONENT-GUIDE.md](./COMPONENT-GUIDE.md)
- [CONVENTIONS.md](./CONVENTIONS.md)
- [docs/FOUNDATIONS.md](./docs/FOUNDATIONS.md)
- [docs/MOTION-DND-ARCHITECTURE.md](./docs/MOTION-DND-ARCHITECTURE.md)

## License

[MIT](./LICENSE)
