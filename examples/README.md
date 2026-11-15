# Examples

This package holds the runnable examples that the playground and the docs site
render. The layout is the reference kit's, as far as this stack allows.

    examples/
      src/components/<name>.tsx            the authored module: prose + every variant
      src/styles.css                       the shared layout classes (row, stack, ...)
      src/index.ts                         generated registry: one list, 61 components
      components/variant.ts                generated: the variant look-up
      components/<name>/react/<variant>.tsx generated: one file per variant (277)
      components/<name>/<name>.css         generated stub, only when a variant needs
                                          component-local CSS
      mount/react.ts, mount/web.ts         the adapters' mount helpers
      prerender/react.ts                   the React prerender module
      shortcuts/react.ts                   the shortcuts example module
      styles/tokens.css, styles/base.css   re-exports of @ui-kit/styles
      scripts/split.mjs                    generates the tree above
      scripts/registry.mjs                 generates src/index.ts
      scripts/prerender.mjs                generates apps/docs/src/prerendered.json

## The one rule

**A variant is authored in `src/components/<name>.tsx` and referenced from
`components/<name>/react/<variant>.tsx`. Never in both.**

The generated file is a reference, not a copy: it imports the module's `doc`
and asks for the variant by id.

    // components/button/react/basic.tsx (generated)
    import { doc } from "../../../src/components/button";
    import { variantOf } from "../../variant";

    export const Example = variantOf(doc, "button-basic");

So there is one place a variant's code lives — the authored module — and the
per-variant file exists so the docs' source panel can open a single variant
instead of the whole module. Editing a generated file is editing something that
`node scripts/split.mjs` will overwrite.

Why the indirection: the reference kit writes each variant's code in the
generated file, which works when the variant file is the source. Here the
registry (`src/index.ts`) is what the docs, the playground and the prerender
step all read, and the registry is generated from `src/components`. A second
copy of the code in `components/` would be a copy that the registry does not
see, and the two would drift the first time someone edits one of them.

## Generating

    cd /Users/milo/work/ui-next
    node examples/scripts/split.mjs

The script reads every module in `src/components` with the TypeScript parser
(no import, no React, no DOM), writes a file per variant, then runs
`scripts/registry.mjs` so `src/index.ts` stays generated rather than
hand-maintained. It is idempotent: a second run writes nothing, and a file the
modules no longer produce is removed.

It refuses to guess. A module with no examples, an id that does not start with
`<name>-`, or two variants that would land in the same file is an error.

## Component stylesheets

The reference kit keeps one stylesheet next to each component's variants. A
generated `<name>.css` appears here only when a module names a class that
`src/styles.css` does not define — that is the case where there is
component-local CSS to write, and the generator emits a stub listing the classes.
Today every module uses only the shared layout classes (`row`, `stack`,
`muted`, `stage-row`, `grid-2`, `sr-only`), so there are no per-component
stylesheets and the generator prints `0 component stylesheets`. This is the
deliberate difference from the reference: its markup carries its own
`data-slot` structure and needs a sheet per component; ours is styled by
`@ui-kit/styles` through attributes, and an empty sheet would be dead CSS.

## Writing a new variant

1. Add it to `examples/src/components/<name>.tsx` following
   [EXAMPLES-GUIDE.md](./EXAMPLES-GUIDE.md).
2. Run `node examples/scripts/split.mjs`.
3. Verify with `pnpm --filter @ui-kit/examples typecheck` and `pnpm prerender` at
   the repo root. The typecheck includes the generated tree, so a reference file
   that names a variant the module does not declare fails there.

## What the ports cover

- `mount/react.ts` — the reference's ExampleRoot, adapted: this kit's examples
  render their own log, so no log context is threaded. It also exposes `mount`,
  which the reference leaves to React.
- `mount/web.ts` — the reference's web mount helper: run a module's own
  `mount(host)` and clear the host on teardown.
- `prerender/react.ts` — the reference's React prerender module (a glob over the
  generated tree plus `render` via react-dom/server). The build's prerender runs
  `scripts/prerender.mjs` instead: this kit's components build their DOM in a
  layout effect, so server rendering returns the empty container and only a
  jsdom mount produces markup.
- `shortcuts/react.ts` — the reference's two shortcuts examples, adapted to
  `@ui-kit/shortcuts` (no hooks there; an instance in an effect).
