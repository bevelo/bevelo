# End-to-end tests

The browser gates for the apps. Unit tests run in jsdom, which has no layout, no
module graph and no prerendered document; everything this folder asserts is a thing
jsdom cannot see.

The docs site is **apps/docs** (see [apps/docs/README.md](../apps/docs/README.md)),
so two of the three projects below point at it.

- **docs** (`tests/docs.spec.ts`) - the docs site as a reader meets it: a component
  page is a readable server-rendered document with JavaScript disabled, the four API
  reference pages generated from source (tokens with both halves of each
  `light-dark()` pair, the data-attribute families with the generated parts table,
  the web-elements adapter table, the changelog rendered from `CHANGELOG.md`), the
  API reference entries in the sidebar navigating, and the search index answering
  for a component page and an API reference page.
- **playground** (`tests/playground.spec.ts`) - the fixture index lists every
  fixture the example tree publishes, a sample of fixtures mounts in React, Vue,
  Solid and Svelte, and a React fixture hydrates its server-rendered markup.
- **docs-app** (`tests/docs-app.spec.ts`) - the TanStack Start + fumadocs
  mechanics: each framework's component page mounts that adapter's own example,
  the Code tab and Reset work, `/docs/components/<name>` redirects to the React
  page, `/llms.txt` and the `*.md` pages are Markdown, a guide page renders with its
  sidebar entry active, and the theme toggle flips `color-scheme` and survives a
  reload.

## Running it

```sh
pnpm test:e2e        # builds the apps, then runs the suite
pnpm verify:full     # pnpm verify, then the suite (the suite is not part of `verify`)
```

`pnpm test:e2e` builds first because the suite runs against built output
(`pnpm build:apps`): the playground preview serves `apps/playground/dist`, and the
docs preview serves the `dist/` that `pnpm --filter @bevelo/docs build` writes,
through the app's own `server.mjs`. Running
`pnpm exec playwright test -c e2e/playwright.config.ts` directly skips the build
and tests whatever is there.

The browser is the Chrome already on the machine (`channel: "chrome"`, the same
engine `scripts/check-browser.mjs` drives), so no browser download is needed.

## Ports

The suite starts two servers of its own, none of them the apps' dev/preview
defaults (`5320`/`5322`), so a developer's running server neither satisfies
nor blocks it:

| server | port | why |
| --- | --- | --- |
| playground preview | 5420 | the built playground |
| docs preview | 5422 | the docs app's own server on its `dist/`: pages, route handlers and rewrites |

The docs site is not served as a directory of files: the app's `server.mjs` is the
only way to run its route handlers (`/llms.txt`, the `*.md` pages through the
rewrite in `apps/docs/src/server.ts`, `/api/search`, the OG images)
exactly as a deployment would.

Because `build:apps` builds the docs app, do not run another docs build (or a docs
dev server) at the same time as this suite: its generators rewrite
`apps/docs/src/generated` and `src/content/docs/changelog.mdx` while the
suite's server is serving the same tree, so a concurrent build races the pages it is
being tested on.
