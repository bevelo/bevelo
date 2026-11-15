# End-to-end tests

The browser gates for the apps. Unit tests run in jsdom, which has no layout, no
module graph and no prerendered document; everything this folder asserts is a thing
jsdom cannot see.

The docs site is **apps/docs-next** (see [docs/README.md](../docs/README.md)), so two
of the four projects below point at it. apps/docs is the older Vite docs app, kept
as a preview/test surface; only its Fast Refresh is still tested.

- **docs** (`tests/docs.spec.ts`) - the docs site as a reader meets it: a component
  page is a readable prerendered document with JavaScript disabled, the four
  reference pages generated from source (tokens with both halves of each
  `light-dark()` pair, the data-attribute families with the generated parts table,
  the web-elements adapter table, the changelog rendered from `CHANGELOG.md`), the
  reference entries in the sidebar navigating, and the search index answering for a
  component page and a reference page.
- **playground** (`tests/playground.spec.ts`) - the sink renders all 115 tiles, the
  planned chip filters them down to its 34, and the schema-derived prop panel
  changes the preview DOM when `disabled` is toggled.
- **docs-next** (`tests/docs-next.spec.ts`) - the Next.js + fumadocs mechanics: a
  component page's framework tabs mount a real Vue, Solid or Svelte component that
  logs its own press, `/for/vue/components/select` opens on Vue, `/llms.txt` and
  `/docs/components/button.md` are Markdown, a guide page renders with its sidebar
  entry active, the app's theme toggle flips `class="dark"` and `color-scheme`, and
  the sidebar's Forms/Overlays families expand and navigate.
- **docs-vite** (`tests/docs-vite.spec.ts`) - Fast Refresh on the Vite docs app: an
  edit to `apps/docs/src/pages/Sink.tsx` re-renders in place without a reload, and
  typed state survives. This is the one property only a Vite dev server has, and it
  is why the Vite project is still here.

## Running it

```sh
pnpm test:e2e        # builds the apps, then runs the suite
pnpm verify:e2e      # same thing, for the verify chain (NOT part of `verify`)
```

`pnpm test:e2e` builds first because the suite runs against built output
(`pnpm build:apps`): the playground preview serves `apps/playground/dist`, and the
docs preview serves the `.next` build that `pnpm --filter @ui-kit/docs-next build`
writes. Running `pnpm exec playwright test -c e2e/playwright.config.ts` directly
skips the build and tests whatever is there.

`build:apps` also builds the Vite docs app, because `pnpm check:llms`,
`pnpm check:mdx` and `pnpm prerender` still run its scripts; the e2e suite itself
does not serve its build (the Fast Refresh test needs the dev server).

The browser is the Chrome already on the machine (`channel: "chrome"`, the same
engine `scripts/check-browser.mjs` drives), so no browser download is needed.

## Ports

The suite starts three servers of its own, none of them the apps' dev/preview
defaults (`5320`/`5321`/`5323`), so a developer's running server neither satisfies
nor blocks it:

| server | port | why |
| --- | --- | --- |
| playground preview | 5420 | the built playground |
| docs preview | 5423 | `next start` on the built docs site: pages, route handlers and rewrites |
| docs dev | 5422 | Fast Refresh needs a dev server; a build has no HMR runtime |

The docs site is not served from a static `dist`: `next start` is the only way to
run its route handlers (`/llms.txt`, the `*.md` pages through the rewrite in
`apps/docs-next/next.config.mjs`, `/api/search`) exactly as a deployment would.

Because `build:apps` now builds the Next app, do not run another docs-next build
(or a docs-next dev server) at the same time as this suite: its generators rewrite
`apps/docs-next/src/generated` and `src/content/docs/changelog.mdx`, and Next
refuses a second `next build` in the same directory ("Another next build process is
already running"), so the suite fails before it tests anything instead of racing.

## Fast Refresh

`apps/docs/vite.config.ts` adds `@vitejs/plugin-react`, which supplies the React
Refresh transform and runtime; without it an edit to a `.tsx` file is a full reload.
The `docs-vite` test proves the difference instead of assuming it (see above). The
source is restored in a `finally` block, and the test waits for the restored heading
before finishing. The `.mdx` content boundary (`src/hmr.ts`) is unchanged and still
owns content edits.

## Coverage

```sh
pnpm coverage        # vp test run --coverage in @ui-kit/core
```

`packages/core/vite.config.ts` sets the v8 provider and the thresholds
(statements 90, branches 80, functions 90, lines 90). The suite measures about
93% statements, 86% branches, 95% functions and 93% lines, so the gate sits a few
points under the measured numbers: an ordinary edit does not fail on noise, a
whole module or branch family going untested does.

## The docs site's own theme toggle

`apps/docs-next` has no bespoke theme script: its layout wraps every page in
fumadocs' `RootProvider`, whose theme switch (`[data-theme-toggle]`, labelled
"Toggle Theme") is the app's own toggle. The test drives that button and asserts the
two things the stylesheet depends on - the `dark`/`light` class on `<html>` and
`color-scheme` - plus that the choice survives a reload.

## Known issues found while writing these tests

The Next component page renders the React tab twice: `components/example.tsx`
prepends a React panel and also gets one from `lib/framework-live.ts#frameworkTabs`,
which maps every entry in `lib/framework-meta.ts#frameworks` (React included). The
second React tab is marked unavailable and shows "There is no React example for this
component yet", and both tabs carry the same element id, which is invalid ARIA. The
suite asserts what works - four distinct framework tabs, React first and selected,
the panels mounting for real - and addresses a framework's tab by its first match
(`.first()`). The layout itself is reported rather than patched here.

The sink's chip row overflows its flex item at every viewport width, so the last
chips (Planned among them) sit underneath the search field and cannot be reached
with a mouse. The planned-chip test activates the chip with the keyboard (focus +
Enter), which is a real user path; the layout itself is reported rather than patched
here.

Clicking a search hit in the Vite docs app does not navigate: `main.tsx` strips the
hit's `#` before `router.resolve()`, which then reads the component name as a path
and returns nothing, so the app navigates to `/`. That app is the legacy surface now;
the docs site's search is fumadocs' own dialog over `/api/search`.
