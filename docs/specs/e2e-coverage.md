# End-to-end tests, coverage, and true Fast Refresh

IMPORTANT: the machine HAS network access (verified). Earlier 'offline' claims were wrong; install
what you need with `pnpm add` (no --offline). `playwright` and `react-refresh` + `@vitejs/plugin-react`
are already installed at the root.

## Files
- e2e/ (new workspace folder at the repo root): playwright.config.ts, tests/{docs,playground}.spec.ts,
  README.md
- package.json (root: `test:e2e` script; include it in a new `verify:e2e` script - NOT in `verify`,
  which must stay fast)
- vitest/coverage: a `coverage` script per package or one root script that runs `vp test run --coverage`
  for core at least, plus a threshold in a config file; document it
- apps/docs/vite.config.ts + apps/docs/src/main.tsx (only what true Fast Refresh needs: add
  @vitejs/plugin-react so component state survives edits; keep the content boundary that already works)

## What the e2e suite must prove (the things unit tests cannot)
- docs: `/components/button` loads with its title and examples, a checkbox example toggles on click,
  search finds Slider, the theme toggle flips `data-theme`, and the same page works with JavaScript
  disabled (static HTML).
- playground: the sink renders, a planned chip filters, and the prop panel toggling `disabled`
  changes the preview DOM (you can reuse the CDP assertions that already exist as a starting point).
- Run headlessly against the built apps (playwright's webServer with `pnpm --filter ... preview` or a
  static server on dist).

## Fast Refresh
- With @vitejs/plugin-react, editing a component (.tsx) in the docs app should preserve state. Prove
  it over CDP: mount a page, type into an input, edit a source file, assert the input keeps its text
  and no reload happened.

## Acceptance
- `pnpm test:e2e` passes locally (report the test list and timings).
- Coverage: `pnpm coverage` prints a table and enforces a threshold (state the number).
- Fast Refresh proven with the CDP check.

Write ONLY the files listed (plus e2e/ config). Report: tests, coverage numbers, the HMR evidence.