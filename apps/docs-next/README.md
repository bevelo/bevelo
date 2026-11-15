# @ui-kit/docs-next

The docs site: Next.js 16 + fumadocs, one prerendered page per route.

```sh
pnpm run docs          # from the repo root: the docs site on http://localhost:5321
pnpm --filter @ui-kit/docs-next dev    # the same app, from here
pnpm --filter @ui-kit/docs-next build  # generate content, then next build
```

`dev` and `build` both run the three generators first, so a generated page can
never be older than the source it came from:

| script | writes | from |
| --- | --- | --- |
| `scripts/generate-content.mjs` | `src/content/docs/components/*.mdx`, `src/generated/registry.json` | `@ui-kit/examples`, `@ui-kit/core` |
| `scripts/generate-framework-examples.mjs` | `src/generated/framework-examples/**` | `examples/components/**` |
| `scripts/generate-reference.mjs` | `src/generated/reference/*.json`, `src/content/docs/changelog.mdx` | `packages/styles/src/tokens.css`, `apps/docs/src/lib/data-attributes.ts`, `CHANGELOG.md` |

Content is MDX in `src/content/docs`; the sidebar is fumadocs' page tree over that
folder (`src/lib/section-tree.ts` groups the component pages into families). A new
reference page is a generator or a file plus an entry in `src/content/docs/meta.json`.

The app is what `pnpm docs` serves and what the `docs` and `docs-next` e2e projects
drive. [../../docs/README.md](../../docs/README.md) explains why this app - and not
the Vite one in `apps/docs` - is the docs site, what moved, and the one surface the
Vite app still owns.
