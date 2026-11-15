# The docs should look like a component site

Correct behaviour, plain presentation: the component pages are a title, paragraphs and a stage.
The reference kit's docs have a hero, real typography rhythm, code, and a way to copy it. Bring the
pages up to that without changing the app's structure.

## Files
- apps/docs/src/main.tsx (edit: hero, per-example anchors, source panel)
- apps/docs/src/sources.ts (new: the example sources, loaded at build time)
- apps/docs/src/styles.css (edit: the visual work)
- apps/docs/vite.config.ts (only if the raw glob needs it; say why)

## What to build
1. **Hero**: component title, the subpath badge, the one-line description, and a meta row: pattern
   (when present), number of examples, and a link to the API section. The sticky topbar keeps the
   search and theme toggle.
2. **Source**: a `<details>`/panel per example showing the code that produced it. Load the example
   modules at build time with `import.meta.glob('../examples/src/components/*.tsx', { query: '?raw',
   eager: true })` (path relative to apps/docs/src; verify it resolves) and show the **module
   source** for the component, highlighted as plain preformatted text (no syntax highlighter — no
   dependency), with a **Copy** button that copies the module text and reports "Copied" for a
   moment. Do not embed the raw source in `prerendered.json`.
3. **Typography and rhythm**: a real type scale for the prose, block spacing that reads as sections,
   a narrower measure for text and a wider one for stages, and a subtle stage surface. Dark theme
   must read as well as light: check contrast for muted text and code.
4. **Navigation polish**: the sidebar marks the active component with a stronger state, the API link
   stays aligned with its row, and the examples get `scroll-margin-top` for the sticky topbar.

## Acceptance
- `pnpm --filter @ui-kit/docs typecheck && pnpm build` twice.
- Headless Chrome screenshot of `#button` and `#table` in light and dark, kept under /tmp, and a
  short report of what changed visually. Also assert via CDP that Copy puts the module source on the
  clipboard (`navigator.clipboard.readText` after the click with clipboard permissions).

Write ONLY the files listed. Report: what changed, screenshots, and anything you could not do.