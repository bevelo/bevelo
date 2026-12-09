# End-to-end tests

The browser gates for the apps. Unit tests run in jsdom, which has no layout, no
module graph and no prerendered document; everything this folder asserts is a thing
jsdom cannot see.

The docs site is **apps/docs** (see [apps/docs/README.md](../apps/docs/README.md)),
so two of the five projects below point at it.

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
- **engines** (`tests/dnd.spec.ts`, `tests/virtual.spec.ts`, `tests/presence.spec.ts`,
  `tests/components.spec.ts`) - the interaction engines and the components built on
  them, driven with real `page.mouse` and `page.keyboard` input:
  - dnd through each adapter's hooks (React, Vue, Solid, Svelte): list reorder by
    pointer and keyboard, Escape cancel, drag handle, board card across columns, Alt
    copy, multi-select, tree nesting by travel and by arrow, autoscroll, and a virtual
    column whose dragged row stays mounted when it scrolls away. Each test checks the
    committed order, the live-region text, focus after the drop, and that nothing the
    drag wrote (`data-drag-*`, `--bevelo-drag-*`, inline transforms, the preview clone)
    is left once it settles.
  - virtual: a 10,001-row window, End and Home, `scrollToIndex` start, center and end
    under a sticky header, rows the estimate got wrong, and the chat cases (prepend
    keeps the visible message, growth follows only a reader at the bottom).
  - presence: CSS enter and exit, a reopen that reverses the exit, the group's `sync`,
    `wait` and `popLayout` modes, and reduced motion.
  - components: Sortable, the sortable board, VirtualList, dialog, popover and menu
    presence, the menu's focus return (Escape, a chosen row, a press outside), and the
    select's close, in React, Vue, Solid, Svelte and the web elements; the core tree
    reorder binding without a framework.
- **conformance** (`conformance/specs`) - the per-component interaction contract ported
  from UI SDK and driven against the React conformance fixtures: accessibility names
  and states, keyboard and pointer behavior, focus, dismissal, forms, right-to-left
  layout and component enhancements.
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

The suite runs files across four workers because the conformance project is too
large for one worker to finish inside CI's budget. Tests in one file still run in
order. Do not run a second Playwright invocation against the same checkout while
one is running: the invocations share the preview servers and `test-results` output.

The browser is the Chrome already on the machine (`channel: "chrome"`, the same
engine `scripts/check-browser.mjs` drives), so no browser download is needed.

## Scenario pages

The engines project drives pages under `apps/playground/src/e2e`, addressed as
`/?e2e=<scenario>&framework=<react|vue|solid|svelte|web>`. A scenario is a directory
with one module per framework that exports `mount(root)`. Every framework's module
renders the same DOM contract (`apps/playground/src/e2e/shared.ts`): a drop zone is
`[data-zone]`, its items are `[data-key]` children, a grip is `[data-handle]`, and
`output[data-state-text]` prints the committed data. One spec then runs per framework.

To cover a new interaction:

1. Add the behaviour to a scenario (or a new directory) in every framework that has the
   feature. Keep the data fixed and start no timers the test does not measure.
2. Drive it with `page.mouse` and `page.keyboard`. Use `page.touchscreen` or CDP input
   only for input Playwright's mouse cannot express.
3. Wait on state (`expect.poll`, `toHaveText`, attributes), never on a fixed timeout.
4. Break the code path once and watch the test fail before you commit it.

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
