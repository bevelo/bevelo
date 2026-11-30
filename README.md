# ui-next

A cross-framework headless component kit built on `@ui-kit/core`'s `definePrimitive` + `PropSchema` + `bindPart` contract, shipping thin adapters for React, Vue, Solid, Svelte, and Web Components.

```
packages/core       @ui-kit/core       signals, PropSchema primitives, kernel/bind, bindings, agent
packages/dom        @ui-kit/dom        layer stack, dismissals, focus traps, roving/drag DOM helpers
packages/motion     @ui-kit/motion     clock, easing, closed-form springs, keyframes, presence
packages/dnd        @ui-kit/dnd        geometry, collision, sensors, drag session, sortable math
packages/virtual    @ui-kit/virtual    range math, Fenwick size index, anchoring, scroll binding
packages/date       @ui-kit/date       integer civil dates, calendars, ranges, Intl formatting
packages/date-fns   @ui-kit/date-fns   date-fns token format/parse adapter
packages/react      @ui-kit/react      React 19 headless + compound + parts adapter
packages/vue        @ui-kit/vue        Vue 3 adapter
packages/solid      @ui-kit/solid      SolidJS adapter
packages/svelte     @ui-kit/svelte     Svelte 5 adapter
packages/web        @ui-kit/web        Custom Elements (`defineElement`, SSR + LIS DOM renderer)
packages/shortcuts  @ui-kit/shortcuts  layer-aware scoped keyboard shortcuts
packages/testing    @ui-kit/testing    mount, checkAria, checkPattern, checkDirection, checkServer
packages/styles     @ui-kit/styles     design tokens and base styles, light/dark
packages/icons      @ui-kit/icons      plain Description icon data
examples            @ui-kit/examples   cross-framework examples
apps/playground     interactive example workbench
apps/docs-tanstack  TanStack Start documentation site
```

## Quick start

```sh
pnpm install
pnpm typecheck     # all workspace packages and apps
pnpm test          # run all test suites
pnpm build         # build packages
pnpm verify        # run all static, SSR, a11y, browser, and coverage gates
```

## Primitive Authoring (`@ui-kit/core`)

Primitives declare typed options with `PropSchema`, reactive `state`, optional `live` attributes for zero-rerender DOM updates, `selects` per slot for fine-grained adapter updates, and shared `slot.bind` hooks:

```ts
import { definePrimitive } from "@ui-kit/core";

export const badgePrimitive = definePrimitive({
  name: "badge",
  options: {
    label: { kind: "string", default: "" },
    tone: { kind: "string", default: "neutral" },
  },
  state: (options) => ({ label: options.label, tone: options.tone }),
  slots: () => ({
    root: {
      tag: "span",
      attrs: (state) => ({ "data-tone": state.tone }),
    },
  }),
});
```

More architectural detail is documented in [ARCHITECTURE.md](./ARCHITECTURE.md) and [docs/FOUNDATIONS.md](./docs/FOUNDATIONS.md).
