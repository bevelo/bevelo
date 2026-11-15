# A real MDX pipeline, without Next.js

## What is actually possible here (measured)

- The reference docs depend on Next.js 16, fumadocs, tailwind, MDX and lucide. None are in the
  offline store, and the reference repo itself has no node_modules (du -sh = 0), so nothing can be
  copied from it either. A literal runtime port is impossible in this environment.
- What the reference content actually uses: 407 .mdx files whose body is markdown plus a small set
  of block components (ComponentExample, TypeTable, DataAttributes, StateTable, SpecList,
  ReasonTable, CssVariables), imported from the docs app and handed data as literal props.

So: support the mechanism, not their runtime. That means (a) a real MDX pipeline that compiles those
files, and (b) static page generation so each route has HTML (the part RSC/SSG gives them).

## Files
- apps/docs/src/lib/mdx.ts (new: the compiler)
- apps/docs/src/content/*.mdx (the six guides become six .mdx files with their current text)
- apps/docs/scripts/check-mdx.mjs (new: compiles every .mdx, fails with file:line, prints a summary;
  add a `check:mdx` script to the root package.json and to pnpm verify)
- apps/docs/src/pages/Authoring.tsx (new page: the supported subset, with live-rendered examples)
- apps/docs/src/main.tsx (guides come from the compiled MDX; authoring route)
- apps/docs/src/styles.css (only what the new blocks need)

## The compiler: compileMdx(source, scope) -> { frontmatter, blocks, headings }

Support exactly this subset and document it on the Authoring page:
- frontmatter (a --- block of key: value pairs) as data,
- ATX headings, paragraphs, bullet and ordered lists, blockquotes, fenced code with a language,
  horizontal rules, GFM pipe tables,
- inline code, bold, italic, links, wrapped lines,
- JSX block components on their own line: <Name prop=text flag count={3} items={[a,b]} /> resolved
  from the scope map. Prop values may be a double-quoted string, a JSON literal inside braces, or a
  bare identifier from the scope. One-line children are supported for a component that takes them,
  with the children text parsed as inline markdown.
- Everything else is an error with file, line and column - never silently dropped.

The docs scope maps the block names the content uses: Callout, SpecList, TypeTable, DataAttributes,
ComponentGrid, ExampleRef (renders the live example by id), KeyTable, Code. Keep each small; the
point is that content is authored in MDX and compiled at build time.

## Validation script
check-mdx.mjs compiles every .mdx with the real compiler, fails with file:line on an error, and
prints a summary (files, blocks by kind). Add check:mdx to the root scripts and to pnpm verify.

## Acceptance
- All six guides live as .mdx, render identically (same slugs, same text), and the docs build.
- node apps/docs/scripts/check-mdx.mjs passes; a deliberately broken file fails with file:line.
- The Authoring page renders each supported block live.
- pnpm --filter @ui-kit/docs typecheck && pnpm build twice, plus screenshots in /tmp/mdx/.

Write ONLY the files listed. Report: the grammar implemented, what the reference content uses that
the subset does not cover, and anything you could not do.