<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/logo-light.svg" />
    <img alt="Bevelo" src="./docs/assets/logo-light.svg" width="210" />
  </picture>
</p>

<p align="center">
  <strong>Headless UI components and interaction engines, defined once and rendered in five frameworks.</strong>
</p>

<p align="center">
  React 19 · Vue 3 · SolidJS · Svelte 5 · Web Components · TypeScript
</p>

---

Bevelo (`@bevelo/*`) keeps each component's state, keyboard behavior, ARIA and DOM wiring in a framework-free core, and renders it through thin adapters. The same 85 components ship for React, Vue, Solid, Svelte and as custom elements, unstyled, with optional tokens and a base stylesheet keyed off data attributes.

Bevelo is based on [UI SDK](https://github.com/vercel-labs/ui) and builds on its ideas; see [Origin and license](#origin-and-license).

> **Status:** 0.1.0, pre-release. Modules are tagged `@stable` or `@experimental` (see [Stability](#stability)); during 0.x a breaking change to a stable module ships in a minor release with a changelog entry.

## Packages

| Package | What it is | Stability |
| --- | --- | --- |
| [`@bevelo/core`](./packages/core) | Kernel (`definePrimitive`, `PropSchema`, signals, `bindPart`) and the 85 component state machines | stable; agent surface experimental |
| [`@bevelo/react`](./packages/react) | React 19 components with compound parts | stable; `/parts` experimental |
| [`@bevelo/vue`](./packages/vue) | Vue 3 components with `v-model`, typed emits and slots | stable; `/parts` experimental |
| [`@bevelo/solid`](./packages/solid) | SolidJS components | stable; `/parts` experimental |
| [`@bevelo/svelte`](./packages/svelte) | Svelte 5 components with typed props and `bind:` | stable |
| [`@bevelo/web`](./packages/web) | Custom elements (`<bevelo-*>`), form-associated controls, typed events | stable |
| [`@bevelo/styles`](./packages/styles) | Design tokens and an optional base layer (`@layer bevelo`) | stable |
| [`@bevelo/runtime`](./packages/runtime) | Frame scheduler, measurement cache, environment signals | stable |
| [`@bevelo/dom`](./packages/dom) | The kit's DOM layer: layers, dismissal, focus, inert, portals | experimental |
| [`@bevelo/virtual`](./packages/virtual) | Variable-size virtual lists and grids with scroll anchoring | stable |
| [`@bevelo/query`](./packages/query) | Async server-state caching, deduplication, retry, persistence and cross-tab sync | experimental |
| [`@bevelo/dnd`](./packages/dnd) | Drag-and-drop geometry, sensors, collision and sorting | stable pure layer; live controller experimental |
| [`@bevelo/motion`](./packages/motion) | Springs, keyframes, easing; layout animation and gestures | stable pure layer; live layer experimental |
| [`@bevelo/canvas`](./packages/canvas) | Canvas editing engine: camera, culling, hit testing, connectors | experimental |
| [`@bevelo/date`](./packages/date) | Integer civil dates, calendar grids, Intl formatting | stable |
| [`@bevelo/shortcuts`](./packages/shortcuts) | Layer-aware keyboard shortcuts | experimental |
| [`@bevelo/icons`](./packages/icons) | Icons as framework-free path data | stable |
| [`@bevelo/testing`](./packages/testing) | `mount`, `checkAria`, `checkPattern`, `checkDirection`, `checkServer` | stable |

The engines (`virtual`, `query`, `dnd`, `motion`, `canvas`, `date`) have no dependency on the component kernel and can be used on their own.

## Install

```sh
pnpm add @bevelo/react @bevelo/styles   # or @bevelo/vue, @bevelo/solid, @bevelo/svelte, @bevelo/web
```

Each adapter depends on `@bevelo/core`. `@bevelo/styles` is optional.

## Usage

React:

```tsx
import "@bevelo/styles/tokens.css";
import "@bevelo/styles/base.css";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@bevelo/react";

export function Share() {
  return (
    <Dialog>
      <DialogTrigger>Share</DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>Share link</DialogTitle>
        <DialogClose>Done</DialogClose>
      </DialogContent>
    </Dialog>
  );
}
```

Vue:

```vue
<script setup lang="ts">
import { ref } from "vue";
import { Switch } from "@bevelo/vue";
const checked = ref(false);
</script>

<template>
  <Switch label="Send usage data" v-model="checked" />
</template>
```

Svelte:

```svelte
<script lang="ts">
  import { Switch } from "@bevelo/svelte";
  let checked = $state(false);
</script>

<Switch label="Send usage data" bind:checked />
```

Web Components:

```html
<script type="module">
  import "@bevelo/web/elements/switch";
</script>
<form>
  <bevelo-switch name="usage" label="Send usage data"></bevelo-switch>
</form>
```

## Styling

Components render no classes. They emit `data-part` and state attributes (`data-state`, `data-disabled`, …), so a theme is a token override and a variant is one selector. `@bevelo/styles` provides tokens (using `light-dark()`) and a base stylesheet in `@layer bevelo`, which your own styles override without specificity fights.

## Stability

- `@stable`: covered by the changelog. During 0.x a breaking change ships in a minor release; from 1.0 it follows semver.
- `@experimental`: may change in any release.

The tag sits in each module's header and `pnpm check:stability` enforces it.

## Development

```sh
pnpm install
pnpm typecheck        # every package and app
pnpm test             # unit tests
pnpm build:packages   # build every package to dist/
pnpm docs             # docs site (apps/docs)
pnpm playground       # fixture workbench (apps/playground)
pnpm verify           # the full CI chain
```

See [CONTRIBUTING.md](./CONTRIBUTING.md), [CONVENTIONS.md](./CONVENTIONS.md) and [ARCHITECTURE.md](./ARCHITECTURE.md).

## Origin and license

Bevelo is based on **[UI SDK](https://github.com/vercel-labs/ui)** (Copyright 2026 Vercel, Inc., Apache License 2.0). It keeps UI SDK's core idea, a framework-free core that declares each component once and thin renderers per framework, and builds on it with:

- an independent implementation of the kernel and all library packages, licensed MIT;
- standalone engines for motion, drag and drop, virtualization, canvas editing, dates and shortcuts;
- a per-document runtime for layers, focus, inert regions and measurement;
- idiomatic adapters: compound components in React, `v-model` in Vue, `bind:` in Svelte, form-associated custom elements.

Licensing:

- `packages/` and everything outside the two directories below: [MIT](./LICENSE).
- `apps/docs` and `examples`: these contain material adapted from UI SDK and are licensed under the Apache License 2.0 ([apps/docs/LICENSE](./apps/docs/LICENSE), [examples/LICENSE](./examples/LICENSE)). Each adapted file says so in its header.

The full UI SDK license is in [LICENSES/UI-SDK-Apache-2.0.txt](./LICENSES/UI-SDK-Apache-2.0.txt), and [NOTICE](./NOTICE) describes what was taken and what changed. UI SDK and Vercel are names of their respective owners; their use here describes the origin of this work and does not imply endorsement.
