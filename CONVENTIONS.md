# Conventions — how every package in this repo is built

These are not style preferences. Each rule exists because breaking it produces a
class of bug that tests cannot see.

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

## 7. No dependencies

The workspace has no runtime dependencies, and that stays true: a package that
needs a browser API uses it behind a layer that can be faked.
