# MDX v2: the constructs the reference content actually uses

The pipeline compiles a documented subset. The reference content (401 files) additionally uses, by
count: imports in 328 files, exports in 189, inline brace expressions 887, multi-line JSX, block
children inside components (FrameworkContent, StyleTabs), reference links, raw HTML, MDX comments.
Close that gap for the constructs that matter, and make `.mdx` a first-class module.

## Files
- apps/docs/src/lib/mdx.ts (extend the compiler; keep everything it supports today)
- apps/docs/src/lib/mdx-runtime.ts (new: the evaluator — expression scope, module scope, imports)
- apps/docs/vite.config.ts (a small Vite plugin for `.mdx`: ?raw-free import, dev HMR on change,
  build-time compile; the plugin may import from apps/docs/src/lib/mdx.ts)
- apps/docs/src/content/*.mdx (authoring.mdx gains a section per new capability, with live examples)
- apps/docs/scripts/check-mdx.mjs (extend: report construct counts, fail on unsupported constructs)
- apps/docs/package.json (only if a script changes)

## What to support
1. **Multi-line JSX blocks** including nested JSX children:

       <Callout tone="warn">
         Text **with markdown** and <code>inline</code>.
         <ExampleRef id="button-basic" />
       </Callout>

   Children mix markdown and JSX, and a block component may take another block component.
2. **Expressions in braces** (props and inline text): literals, arrays, objects, template strings,
   member access and calls on the *scope*, e.g. `rows={guideRows}`, `count={list.length}`,
   `{items.map((x) => <li key={x}>{x}</li>)}` as an inline expression child. Evaluate with a
   **restricted scope**: a curated global object (no `window`, no `document`, no `fetch`) built from
   the components the content may use, and document the trust model (content is repo-local, compiled
   at build time, so this is an authoring convenience, not a sandbox for untrusted input).
3. **Imports and exports**: `import { X } from "./some.tsx"` (relative only) and
   `export const meta = {...}`; the module scope is available to expressions and components. Resolve
   relative imports through the Vite plugin in dev/build and through the Node loader in
   check-mdx.mjs.
4. **Framework/content tabs**: a `Tabs` block (`<Tabs items={[{id,label},…]}><TabPanel id="a">…`)
   with block children, so framework-specific content can be authored the way the reference does it.
5. **MDX comments** `{/* … */}` ignored; **reference links** (`[text][ref]` + `[ref]: url`) resolved.

## Rules
- Unsupported syntax still fails with file:line:column. Keep the list in the error message honest.
- Compile once at build time; the runtime shape stays `{ frontmatter, blocks, headings }` so the app
  and the search index do not change.
- The Vite plugin must not add a dependency, must not break the SSG prerenderer (it compiles through
  its own loader) and must keep `pnpm build` green.

## Acceptance
- `node apps/docs/scripts/check-mdx.mjs` passes and prints construct counts; a file using each new
  construct compiles; a file using something still unsupported fails with file:line.
- Dev server: editing a `.mdx` updates the page without a reload (verify over CDP: fetch the page,
  modify the file, assert the rendered text changed within a few seconds and the console has no
  errors).
- `pnpm --filter @ui-kit/docs typecheck && pnpm build` twice; screenshots of the new Authoring
  sections under /tmp/mdx2/.

Write ONLY the files listed. Report: the grammar now supported, the trust model, what still fails and
why.