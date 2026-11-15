# Writing examples for a component

The reference kit keeps one folder per component with one file per variant per
framework (`examples/components/<name>/<framework>/<variant>.tsx`) plus a
stylesheet. We keep the React side as one authored module per component, because
that module is the source the registry, the docs and the playground all read; the
Vue, Solid and Svelte trees are ports of the curated React variants and live in
`components/<name>/{vue,solid,svelte}/` (see [README.md](./README.md#framework-ports)):

    examples/src/components/<name>.tsx     one ComponentDoc: prose, keyboard, variants
    examples/src/styles.css                one stylesheet: the look of every state

The docs site and the playground both render these modules, and the docs site
generates its API table from the component's own prop schema — so an example
cannot document a prop the component does not have.

## The shape

```tsx
import { useState } from "react";
import { Button } from "@ui-kit/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "button",              // the package subpath, same as the file name
  title: "Button",             // human title
  description: "…",            // what it is and when to use it: 2-3 sentences
  spec: "APG: Button",         // the pattern it follows, if any
  keyboard: [{ keys: "Enter", does: "…" }],
  notes: ["…"],                // behaviour or accessibility a user must know
  examples: [
    {
      id: "button-basic",      // <component>-<variant>
      title: "Basic",
      description: "…",
      render() { return <Button label="Save" />; },
    },
  ],
};
```

## Rules

1. **Read the real component first**: `packages/core/src/components/<name>.ts`. The
   props in your examples must be the props it declares, with the defaults it
   documents. The React wrapper is the same name in PascalCase from `@ui-kit/react`.
2. **3 to 5 variants per component.** Always include: the common case; the state
   that changes behaviour (disabled / readOnly / invalid / loading / empty);
   and one edge or interaction case (controlled, RTL, error, keyboard path).
   A variant that needs state uses `useState` inside `render()` — that is a React
   component, so hooks are fine.
3. **Every variant must run.** No placeholder text, no `TODO`. If a component
   needs a callback, wire it to visible state (a `<p data-log>`, a value, a
   toast) so the reader sees the result.
4. **Layout classes only**: `row`, `stack`, `muted`. Never write CSS in an
   example beyond that; the look of a component state lives in `src/styles.css`
   through its data/aria attributes.
5. **Keyboard table from the code**: read the component's keydown handling and
   list what it actually implements, in discovery order. Omit the table only if
   there is no keyboard interaction at all.
6. **Notes say what is surprising**: controlled/uncontrolled, what it does not
   do (and which layer does), reduced motion, RTL, ids it owns.
7. British/plain English, no marketing, no emoji. Comments only where a decision
   is not obvious.
8. Write ONLY `examples/src/components/<name>.tsx` for the components assigned to
   you. Do not edit `src/index.ts` (generated), `src/types.ts`, `src/styles.css`,
   any app, or any other package.

## Verify

```sh
cd /Users/milo/work/ui-next/examples && npx tsc -p tsconfig.json --noEmit
```

Typecheck is the gate: a wrong prop name fails it, which is exactly the point —
examples are a compile-time test of the public API.
