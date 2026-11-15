# Vue, Solid and Svelte adapters

IMPORTANT: the machine HAS network access (verified: registry returns 200, npm view works). The
earlier 'offline' assumption in the docs is wrong - do NOT pass --offline, and install what you
need with `pnpm add` inside the package you own. Run `pnpm install` at the repo root only if a
shared dependency must be linked; if the lockfile conflicts with a sibling agent, re-run.

The kit's instance contract (`{ element, api, update, dispose }`) is host-agnostic; React and the web
adapter proved it. Now that the frameworks are installable, add the three remaining adapters, each a
thin wrapper that places the element and forwards props - the same shape as packages/react.

## Files
- packages/vue/src/{component.ts,index.ts,use-component.ts} + packages/vue/test/*.test.ts + tsconfig/vite config
- packages/solid/src/{component.tsx,index.ts} + tests + config
- packages/svelte/src/{component.ts,index.ts} + tests + config

`vue`, `@vue/test-utils`, `solid-js` and `svelte` are already installed in those packages.

## What each adapter must do
- Accept the factory, place `instance.element` in a container the framework owns, update props on
  change, dispose on unmount.
- Typed props: derive from the schema (`PropsOf<typeof button>`) and export a `<Name>Props` type per
  component, exactly like the React adapter; export every component plus the core ones we ship
  (start with a complete set - generate the wrapper files with a script, do not hand-write 61 x 3).
- Children: a component that takes `children: Child[]` should accept the framework's own nodes where
  that is possible (Vue slots, Solid children, Svelte snippets) by placing them into the content slot
  (`instance.slots.content`) - the same mechanism the React adapter uses. If a framework cannot do it
  without a real DOM at render time, document the limit and pass the description channel instead.
- Events: map the framework's idiomatic event props (`onClick`, `onChange`) onto the schema props the
  way the React adapter's `events` option does.

## Tests (per package, using the real framework)
- mount a Button, click it, assert the press reported (Vue: `@vue/test-utils`; Solid: `render` from
  `solid-js/web` into jsdom; Svelte: `mount` from `svelte` with the jsdom environment).
- a controlled input updates when the host writes the prop back; dispose removes listeners.
- children/portal: one test per framework for a component with a content slot (Button with an icon).

## Acceptance
- `pnpm --filter @ui-kit/{vue,solid,svelte} typecheck` and their suites pass; the workspace
  `pnpm typecheck` includes them.
- Report: files generated, how children/events were mapped, what each framework forced you to do
  differently.