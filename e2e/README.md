# End-to-end tests

The browser gates for the two apps. Unit tests run in jsdom, which has no layout,
no module graph and no prerendered document; everything this folder asserts is a
thing jsdom cannot see:

- **docs** (`tests/docs.spec.ts`) - a component page loads with its title and its
  live examples, a checkbox example really toggles, search finds Slider, the theme
  toggle flips `data-theme` and remembers it, every route is readable with
  JavaScript disabled, and editing a component keeps typed state (true Fast
  Refresh).
- **playground** (`tests/playground.spec.ts`) - the sink renders all 115 tiles,
  the planned chip filters them down to its 55, and the schema-derived prop panel
  changes the preview DOM when `disabled` is toggled.

## Running it

```sh
pnpm test:e2e        # builds both apps, then runs the suite
pnpm verify:e2e      # same thing, for the verify chain (NOT part of `verify`)
```

`pnpm test:e2e` builds first because the suite runs against the built apps: the
docs preview serves `apps/docs/dist` (the prerendered pages are what the
no-JavaScript test reads), and the playground preview serves
`apps/playground/dist`. Running `pnpm exec playwright test -c
e2e/playwright.config.ts` directly skips the build and tests whatever dist is
there.

The browser is the Chrome already on the machine (`channel: "chrome"`, the same
engine `scripts/check-browser.mjs` drives), so no browser download is needed.

## Ports

The suite starts three servers of its own, none of them the apps' dev/preview
defaults (`5320`/`5321`), so a developer's running server neither satisfies nor
blocks it:

| server | port | why |
| --- | --- | --- |
| docs preview | 5421 | the built docs, prerendered HTML |
| playground preview | 5420 | the built playground |
| docs dev | 5422 | Fast Refresh needs a dev server; a build has no HMR runtime |

## Fast Refresh

`apps/docs/vite.config.ts` adds `@vitejs/plugin-react`, which supplies the React
Refresh transform and runtime; without it an edit to a `.tsx` file is a full
reload. The test proves the difference instead of assuming it: on the dev server
it types into the docs search field and the sink's filter, sets a `window`
sentinel, edits `apps/docs/src/pages/Sink.tsx` so a visible heading changes, and
asserts that the heading updated in place while both inputs kept their values and
the sentinel survived. The source is restored in a `finally` block, and the test
waits for the restored heading before finishing. The `.mdx` content boundary
(`src/hmr.ts`) is unchanged and still owns content edits.

## Coverage

```sh
pnpm coverage        # vp test run --coverage in @ui-kit/core
```

`packages/core/vite.config.ts` sets the v8 provider and the thresholds
(statements 90, branches 80, functions 90, lines 90). The suite measures about
93% statements, 86% branches, 95% functions and 93% lines, so the gate sits a few
points under the measured numbers: an ordinary edit does not fail on noise, a
whole module or branch family going untested does.

## Known issue found while writing these tests

The sink's chip row overflows its flex item at every viewport width, so the last
chips (Planned among them) sit underneath the search field and cannot be reached
with a mouse. The planned-chip test activates the chip with the keyboard
(focus + Enter), which is a real user path; the layout itself is reported rather
than patched here.

Clicking a search hit also does not navigate: `main.tsx` strips the hit's `#`
before `router.resolve()`, which then reads the component name as a path and
returns nothing, so the app navigates to `/`. The test asserts what works (the
hit, its `href`, and the sidebar the same ranking produces) and the bug is
reported.
