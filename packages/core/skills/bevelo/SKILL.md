---
name: bevelo
description: Builds interfaces with Bevelo (@bevelo/*) in React, Vue, Svelte, Solid or web components. Covers composing the shipped components and their parts surfaces, reaching for the interaction behaviors (@bevelo/core/interactions) on custom surfaces, making an interface usable by agents through snapshot/act/observe, and testing with @bevelo/testing. Use whenever a project has @bevelo/* installed or the user mentions Bevelo or bevelo.
---

# Build with Bevelo

Bevelo (`@bevelo/*`) is a component library with the behavior layer exposed: every component renders a description tree patched by identity, every gesture is a reusable `{state, api, bind, dispose}` object, and the same contract renders on the server and in five frameworks. `@bevelo/styles` carries the optional default look.

## Read first

- `node_modules/@bevelo/<framework>/README.md` or the package's `docs/` for the installed version — it matches the project, not the latest docs online.
- Component props are the core component's props, minus framework idioms (`v-model` in Vue, `bind:` in Svelte, properties/events on the `bevelo-*` custom elements). When the types don't answer, write a small test that tries it — don't read compiled `dist/`.

## Pick your path

1. **Compose shipped components** — most interfaces: [references/compose.md](references/compose.md).
2. **Custom surface needing a gesture** (swipe row, colour pad, stepper hold, cell range, lasso, free drag): [references/behaviors.md](references/behaviors.md).
3. **Agent-operable interface**: [references/agent-ready.md](references/agent-ready.md).
4. **Tests**: [references/testing.md](references/testing.md).

## Rules for every path

- **Import from entries.** `@bevelo/react/button`, `@bevelo/core/interactions` — never a package root for internals, never `@bevelo/core/internal/*`.
- **State shows as attributes.** Style `data-part`, `data-slot`, `data-state`, `data-disabled`, `aria-*` — never inline styles for state, never generated ids.
- **SSR is free.** Rendering a description never touches the DOM; behaviors install listeners only in `mount()`/`attach()`/connect. Importing core on a server installs nothing.
- **RTL needs no provider** — `isRtl(element)` resolves per element at bind time.
- **Comments are rare** — a browser quirk, an APG rule or a trade-off, in one or two lines.
- **Don't hand-roll what ships.** A `div` with `role="listbox"`, `"menu"`, `"dialog"`, `"tablist"`, `"switch"`, `"slider"` next to an installed Bevelo package is almost always a bug: look for the component first.

## When you're done

1. **Typecheck** the app's own tsconfig (`tsc -b` for project references).
2. **Run the touched tests** — every task gets tests; interfaces get at least the agent test.
3. **Report** commands run with exit codes, and anything the docs or types got wrong.
