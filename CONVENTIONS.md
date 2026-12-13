# Conventions: how every package in this repo is built

These are not style preferences. Each rule exists because breaking it produces a
class of bug that tests cannot see. [CONTRIBUTING.md](./CONTRIBUTING.md) covers
setup, the verify chain and commit style.

## 0. Where things live

```
packages/core/src/primitives/<name>.ts        a component: definePrimitive(...)
packages/core/src/primitives/<name>-logic.ts  its pure state and maths, when it has any
packages/core/src/{kernel,bindings,engines}   the kernel, shared DOM bindings, pure engines
packages/react/src/<name>.tsx                 React component; <name>-parts.tsx is its parts layer
packages/vue/src/<name>.ts                    Vue component; <name>-parts.ts
packages/solid/src/<name>.tsx                 Solid component; <name>-parts.tsx
packages/svelte/src/<name>.svelte             Svelte component
packages/web/src/elements/<name>.ts           custom element (bevelo-<name>)
packages/{runtime,dom,motion,dnd,virtual,date,...}  engines and foundations below core
examples/src/components/<name>.tsx            the component's doc module and inline variants
examples/components/<name>/<framework>/       one file per variant per framework
apps/docs/src/content/docs/<framework>/components/<name>.mdx  the docs page per framework
apps/playground                               the fixture harness
scripts/                                      the repo-wide gates in `pnpm verify`
```

[ARCHITECTURE.md](./ARCHITECTURE.md) explains the dependency tiers; `pnpm check:deps`
enforces them.

## 1. Layers, and what each may touch

```
pure logic      no DOM, no globals, no time, no randomness          testable with plain values
binding layer   reads the DOM, owns listeners; takes its policy      testable with jsdom
adapter         turns the above into a framework's components        thin, no logic
component       declares attributes, events and content              no policy
```

A module that mixes two layers is split. If a pure function needs `Date.now()`,
`Math.random()` or `requestAnimationFrame`, the value is **passed in**.

## Part markers: data-slot styles, data-part identifies

Every rendered part carries two markers, and they are not redundant:

- `data-slot` is the **styling hook**: namespaced per component (`alert-title`,
  `accordion-trigger`) so a selector never hits another component's part.
- `data-part` is the **identity hook**: the part's local name (`trigger`, `item`,
  `content`), uniform across components. The base stylesheet's reset selects
  `[data-part]` globally, tests and `checkServer` query it, and behavior wiring
  (`[data-part="trigger"]` in strict elements) depends on it. A part missing
  `data-part` escapes the reset — that is a bug, not a choice.

New primitives write both. The marker names a part is queried by come from the
primitive's slot attrs, not from the composition layer.

## 2. Time, randomness and frame rate are inputs

```ts
// wrong: the test cannot run it deterministically
const now = performance.now();

// right: the driver is injected, the test passes a fake one
export function createPlayer(driver: Driver): Player
```

Every animation, debounce, long-press or autoscroll takes a driver or a clock.

## 3. Types are the contract

- No `any` in exported signatures; `unknown` at boundaries, narrowed by a guard.
- Discriminated unions for variants, never optional-field bags.
- `readonly` on data that leaves the module; the package never mutates a caller's
  array or object.
- Options with defaults are one declaration: the default, the runtime kind and
  the TypeScript type must not be written twice.
- `tsc` runs with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax`. If an index is not found, the code says what happens.

## 4. Public surface

- Everything a consumer may use is exported from `src/index.ts`; anything else is
  private to the package. No deep imports from other packages.
- An exported name is a decision: it is documented with JSDoc, and a comment above
  it says what it exists for, not what it does.
- Half-finished things are not exported. A `@experimental` tag is a promise to
  change, not an excuse to be vague.

## 5. Tests

- Pure modules: table-driven cases including boundaries (empty, one, zero-size,
  negative, huge, NaN).
- Binding modules: jsdom, asserting the seam (what the DOM shows, what events do).
- Every bug found gets a test that fails before the fix.
- `pnpm --filter <pkg> test` must pass; `pnpm typecheck` runs across the workspace.

## 6. Comments

Explain **why**, and name the alternative that was rejected when a choice is not
obvious. A comment that restates the code is deleted.

Comments and docs describe the code as it is now. Plan ids, design-document
section numbers, "used to" and "no longer" notes, and stories of how a file got
here belong in git history, not in the tree. `pnpm check:hygiene` fails on the
common markers.

## 7. No third-party runtime dependencies

Packages depend only on each other and on their framework peer (`react`, `vue`,
`solid-js`, `svelte`), and that stays true: a package that needs a browser API
uses it behind a layer that can be faked.

## 8. Adding a component

A component ships in every adapter at once; the gates fail on a partial one.

1. **Core.** Write `packages/core/src/primitives/<name>.ts` with
   `definePrimitive(...)`, and put DOM-free state and maths in `<name>-logic.ts`.
   Add the subpath to `packages/core/package.json` and re-export it from
   `src/index.ts` (`pnpm check:exports`).
2. **Adapters.** Add the component to `@bevelo/react`, `@bevelo/vue`,
   `@bevelo/solid`, `@bevelo/svelte` and `@bevelo/web` (see section 0), each with
   its package subpath and root re-export (`pnpm check:framework-exports`). A
   composable component gets a parts layer; `pnpm parts` writes the generated
   ones and `pnpm check:parts` checks the hand-written ones.
3. **Stability.** Open each new module with `@stable` or `@experimental`
   (`pnpm check:stability`).
4. **Examples.** Write `examples/src/components/<name>.tsx` (`pnpm check:parity`
   requires it; the SSR and a11y gates mount it) and the per-framework variants
   under `examples/components/<name>/`. See
   [examples/README.md](./examples/README.md).
5. **Docs.** Add a page per framework under
   `apps/docs/src/content/docs/<framework>/components/`; the docs build fails when
   a registry component has no page.
6. **Size.** If the component adds a subpath worth guarding, add an entry to
   `size-budget.json` with the domains it must not pull in.
7. Run `pnpm verify`.
