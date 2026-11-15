# Restructure the examples to the reference layout

IMPORTANT CONTEXT (measured, not assumed): the reference docs app runs Next.js 16 + fumadocs +
tailwind + lucide + phosphor, and **none of those packages exist in the offline store**
(verified with `pnpm add next --offline`, `@mdx-js/mdx`, `markdown-it`, `react-router-dom`,
`fuse.js` — all missing). A literal copy of `apps/docs` cannot build here. What CAN be ported is
the substance: the pure-TypeScript libs, the page features, and the content. Port those into the
existing Vite app, keeping the reference's structure and naming as closely as the stack allows.
Read the reference files at /Users/milo/work/ui-sdk-repo/apps/docs (lib/, components/, app/,
content/) before writing, and say in your report which file each port came from.

The reference keeps examples as `examples/components/<name>/<framework>/<variant>.tsx` plus shared
per-framework helpers, `mount/`, `prerender/`, `shortcuts/`, `styles/`, `core/`, and one
`<name>.css` per component. Ours is one module per component with variants inline, which is why the
docs cannot show per-variant source or framework tabs.

## Files
- examples/scripts/split.mjs (new: the generator; reads the current modules and writes the reference
  layout, then rewrites `examples/src/index.ts` imports through the existing registry script)
- examples/components/<name>/react/<variant>.tsx (generated: one file per variant, `export const
  Example`, importing from `../../../src/components/<name>` the module's own render via the registry
  so there is exactly one source of truth — the file is the *reference* to the variant, not a copy)
- examples/components/<name>/<name>.css (generated stub only where the variant needs component-local
  CSS; otherwise absent)
- examples/src/components/<name>.tsx (keep: it is the authored source; the generator derives from it)
- examples/mount/{react,web}.ts (port of the reference mount helpers for the two adapters we have)
- examples/prerender/react.ts (port of the reference prerender module; the docs' prerender script
  then imports it)
- examples/shortcuts/react.ts (port of the reference shortcuts example module, using
  @ui-kit/shortcuts)
- examples/styles/{tokens.css,base.css} (thin re-export of @ui-kit/styles, the reference's shape)
- examples/README.md (the layout, and the rule that a variant is authored in src/components and
  referenced from components/<name>/react/)

## Acceptance
- `node examples/scripts/split.mjs` generates one file per variant (277) and is idempotent.
- `pnpm --filter @ui-kit/examples typecheck` passes; the registry still lists 61 components and the
  same variant ids; `pnpm prerender` still renders 277/277.
- The docs' source panel can load a single variant's file instead of the whole module (wire that in
  apps/docs/src/sources.ts: expose `sourceForVariant(component, variantId)` and the docs' example
  frame shows the variant file when it exists, falling back to the module).

Write ONLY the files listed (plus the generated tree). Report: file counts, what the generator does,
what still does not match the reference layout and why.