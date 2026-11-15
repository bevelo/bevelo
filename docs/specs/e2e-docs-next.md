# A Playwright project for the Next.js docs

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

`e2e/` covers the Vite docs and the playground. The Next docs app (331 pages, live framework
tabs) has no committed browser test.

## Files
- e2e/playwright.config.ts (add a third preview project for docs-next: `next start` on its port,
  built by the script)
- e2e/tests/docs-next.spec.ts (new, >= 8 tests)
- package.json (root: `build:apps` gains the Next build; `test:e2e` unchanged in shape;
  `verify:full` already exists - keep it accurate)
- e2e/README.md (the new project, what it covers)

## Tests to write
1. `/docs/components/button` loads: title, React example present, 4 framework tabs.
2. Switching to the Vue tab mounts a real Vue component (`[data-live-status="mounted"]`,
   `[data-framework="vue"]`) and its button logs a press into that tab's own log.
3. Same for Solid and Svelte (one test each, or one parameterised).
4. `/for/vue/components/select` opens with the Vue tab active and mounted.
5. `/llms.txt` returns text/markdown and lists components.
6. `/docs/components/button.md` returns markdown containing the component's title.
7. A guide page (`/docs/styling`) renders its prose and its sidebar entry is active.
8. Theme: `next-themes`-less toggle flips `class="dark"` and `color-scheme` (the app's own toggle).
9. Sidebar family grouping: Forms/Overlays folders expand and navigate.

## Acceptance
- `pnpm test:e2e` runs all projects green (report counts and timings); `pnpm verify:full` works.
- Report: tests, timings, anything about the Next app that could not be asserted.