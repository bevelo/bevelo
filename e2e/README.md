# End-to-end tests

The browser gates for the three apps. Unit tests run in jsdom, which has no layout,
no module graph and no prerendered document; everything this folder asserts is a
thing jsdom cannot see:

- **docs** (`tests/docs.spec.ts`) - a component page loads with its title and its
  live examples, a checkbox example really toggles, search finds Slider, the theme
  toggle flips `data-theme` and remembers it, every route is readable with
  JavaScript disabled, and editing a component keeps typed state (true Fast
  Refresh).
- **playground** (`tests/playground.spec.ts`) - the sink renders all 115 tiles,
  the planned chip filters them down to its 34, and the schema-derived prop panel
  changes the preview DOM when `disabled` is toggled.
- **docs-next** (`tests/docs-next.spec.ts`) - the Next.js + fumadocs docs app:
  a component page's framework tabs mount a real Vue, Solid or Svelte component
  that logs its own press, `/for/vue/components/select` opens on Vue, `/llms.txt`
  and `/docs/components/button.md` are Markdown, a guide page renders with its
  sidebar entry active, the app's theme toggle flips `class="dark"` and
  `color-scheme`, and the sidebar's Forms/Overlays families expand and navigate.

## Running it

```sh
pnpm test:e2e        # builds all three apps, then runs the suite
pnpm verify:e2e      # same thing, for the verify chain (NOT part of `verify`)
```

`pnpm test:e2e` builds first because the suite runs against the built apps
(`pnpm build:apps`): the docs preview serves `apps/docs/dist` (the prerendered
pages are what the no-JavaScript test reads), the playground preview serves
`apps/playground/dist`, and the Next app's preview serves the `.next` build that
`pnpm --filter @ui-kit/docs-next build` writes. Running `pnpm exec playwright test
-c e2e/playwright.config.ts` directly skips the build and tests whatever is there.

The browser is the Chrome already on the machine (`channel: "chrome"`, the same
engine `scripts/check-browser.mjs` drives), so no browser download is needed.

## Ports

The suite starts four servers of its own, none of them the apps' dev/preview
defaults (`5320`/`5321`/`5322`), so a developer's running server neither satisfies
nor blocks it:

| server | port | why |
| --- | --- | --- |
| docs preview | 5421 | the built docs, prerendered HTML |
| playground preview | 5420 | the built playground |
| docs-next preview | 5423 | `next start` on the built Next app: pages, route handlers and rewrites |
| docs dev | 5422 | Fast Refresh needs a dev server; a build has no HMR runtime |

The Next app is not served from a static `dist`: `next start` is the only way to
run its route handlers (`/llms.txt`, the `*.md` pages through the rewrite in
`apps/docs-next/next.config.mjs`) exactly as a deployment would.

Because `build:apps` now builds the Next app, do not run another docs-next build
(or a docs-next dev server) at the same time as this suite: its generator rewrites
`apps/docs-next/src/generated`, and Next refuses a second `next build` in the same
directory ("Another next build process is already running"), so the suite fails
before it tests anything instead of racing.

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

## The Next app's own theme toggle

`apps/docs-next` has no bespoke theme script: its layout wraps every page in
fumadocs' `RootProvider`, whose theme switch (`[data-theme-toggle]`, labelled
"Toggle Theme") is the app's own toggle. The test drives that button and asserts
the two things the stylesheet depends on - the `dark`/`light` class on `<html>`
and `color-scheme` - plus that the choice survives a reload.

## Known issues found while writing these tests

The Next component page renders the React tab twice: `components/example.tsx`
prepends a React panel and also gets one from `lib/framework-live.ts#frameworkTabs`,
which maps every entry in `lib/framework-meta.ts#frameworks` (React included). The
second React tab is marked unavailable and shows "There is no React example for
this component yet", and both tabs carry the same element id, which is invalid
ARIA. The suite asserts what works - four distinct framework tabs, React first and
selected, the panels mounting for real - and addresses a framework's tab by its
first match (`.first()`). The layout itself is reported rather than patched here.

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