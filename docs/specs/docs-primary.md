# Make the fumadocs app the docs site

Read /Users/milo/work/ui-sdk-repo freely. Network works for pnpm add. Running agents: panel-slots (core), react-parts-api (react examples/components/color-picker+slider+tabs), control-shape (core switch/checkbox/radio/color-picker DOM). Do not edit their files.

The reference has exactly one docs app: Next.js + fumadocs. We have two: our own Vite site
(apps/docs) and the fumadocs port (apps/docs-next, 331 routes). The fumadocs one becomes the docs
site; the Vite one goes away (or becomes a test/preview surface only).

## Files (yours)
- package.json (root): `docs` runs the fumadocs app; `docs:vite` keeps the old one for now if it is
  still needed by the prerender/e2e (check e2e/playwright.config.ts, which builds both)
- apps/docs-next/** (only where the switch needs it: ports, scripts, README)
- e2e/playwright.config.ts + e2e/tests/docs.spec.ts (repoint the docs project to the fumadocs app;
  keep a Vite-docs project only if something unique depends on it, and say why)
- README.md + docs/README.md (document which app is the docs site and why)

## Requirements
- `pnpm docs` starts the fumadocs app on 5321 (the port the README and e2e expect), `pnpm docs:vite`
  starts the old one on its own port if kept.
- The fumadocs app must cover what the Vite one does for a reader: component pages with live examples,
  guides, tokens, data attributes (including the generated parts table), web elements, changelog, and
  the sink gallery. List anything that exists only in the Vite app, and either port it or report it as
  the one gap.
- e2e must stay green (`pnpm test:e2e`), which means whatever the specs assert still exists.

## Acceptance
- `pnpm --filter @ui-kit/docs-next build` twice; `pnpm test:e2e` green; `pnpm docs` serves the fumadocs
  app (report the URL).
- Report: what moved, what the Vite app still owns (if anything), the gaps.