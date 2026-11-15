# MDX v3: the rest of the standard syntax

The pipeline supports what the reference content needs. This round closes the remaining
markdown/JSX gaps so content authored anywhere compiles, and keeps the honest error messages for
what stays out of scope.

## Files
- apps/docs/src/lib/mdx.ts (extend the document parser and renderer)
- apps/docs/src/lib/mdx-runtime.ts (extend the expression evaluator)
- apps/docs/src/content/authoring.mdx (a live section per new construct)
- apps/docs/scripts/check-mdx.mjs (fixtures: one positive per construct, one negative per what
  still fails)

## Markdown constructs to add
- nested lists (bullet and ordered, any depth; a continuation line under an item),
- images `![alt](src)` (rendered as an img with the alt as its name; relative srcs resolved by the
  loader, absolute/remote left as an attribute),
- strikethrough `~~text~~`, backslash escapes (`\*`, `\`` and friends),
- indented code blocks (4 spaces) when not inside a list item,
- setext headings (`===` / `---` under a line),
- raw HTML: allow a documented whitelist (`<br>`, `<kbd>`, `<sup>`, `<sub>`, `<small>`, `<mark>`,
  `<span>` with a class, `<div>` with a class) and escape or reject everything else with file:line,
- footnotes (`[^1]` references + `[^1]: text` definitions) rendered at the end of the document.

## JSX / expressions to add
- `export default` (an exported object or component, usable by the document),
- imports from workspace packages (`@ui-kit/core`, `@ui-kit/icons`, …) alongside relative ones,
- `new`, `typeof`, optional chaining `?.`, spread in arrays/objects/calls, `async`/`await` is NOT
  supported (state it), `void`, `in`/`instanceof`, regex literals, and JSX fragments `<>…</>`,
- conditional children: nothing new needed, but assert `<A>{cond && <B/>}</A>` works.

## Rules
- Everything still compiles at build time to the same `{ frontmatter, blocks, headings }` shape.
- Errors stay `file:line:column` and name the construct.
- No new dependency; the evaluator still walks the tree (no eval).

## Acceptance
- `node apps/docs/scripts/check-mdx.mjs` passes and prints the construct counts (the new ones must
  appear); each negative fixture fails with a line and column.
- `pnpm --filter @ui-kit/docs typecheck && pnpm build` twice; the Authoring page renders each new
  construct with 0 console errors; screenshots under /tmp/mdx3/.

Write ONLY the files listed. Report: constructs added, fixtures, what still fails and why.