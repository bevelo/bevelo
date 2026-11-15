# A sink page and a real playground

IMPORTANT CONTEXT (measured, not assumed): the reference docs app runs Next.js 16 + fumadocs +
tailwind + lucide + phosphor, and **none of those packages exist in the offline store**
(verified with `pnpm add next --offline`, `@mdx-js/mdx`, `markdown-it`, `react-router-dom`,
`fuse.js` — all missing). A literal copy of `apps/docs` cannot build here. What CAN be ported is
the substance: the pure-TypeScript libs, the page features, and the content. Port those into the
existing Vite app, keeping the reference's structure and naming as closely as the stack allows.
Read the reference files at /Users/milo/work/ui-sdk-repo/apps/docs (lib/, components/, app/,
content/) before writing, and say in your report which file each port came from.

The reference has a **sink** (`app/sink`: bento tiles that exercise every family at once, plus
filter/tile components) and a playground with fixtures and SSR helpers. We have neither.

## Files
- apps/playground/src/tiles.tsx (new: the bento tiles — forms, overlays, collections, motion, drag,
  language/RTL, reference — each a small real UI composed from the kit, adapted from the reference's
  app/sink/tiles/*)
- apps/playground/src/filter.tsx (port of app/sink/bento/filter.tsx: filter the tiles by family/
  keyword)
- apps/playground/src/main.tsx (playground shell: sidebar of components + a tile view, prop controls
  for the selected component: edit props as JSON with a live preview and a reset)
- apps/playground/src/props.tsx (new: the control panel — derive the editable fields from the
  component's prop schema, render the right input per kind, apply on change)
- apps/playground/src/styles.css (the reference's playground language)
- apps/docs/src/pages/Sink.tsx (the same tiles, embedded in the docs at `#sink`)
- apps/docs/src/main.tsx (a Sink entry in the nav)

## What the prop controls must do
For a component with a schema, a `<JsonControls`-style panel: one row per prop with its kind
(boolean checkbox, number input, text input, choice select, list as a comma-separated input, fn is
not editable and is shown read-only), a live preview that re-renders on every change, a Reset button,
and the JSON of the current props next to it so a reader can copy it. No eval.

## Acceptance
- `pnpm --filter @ui-kit/playground typecheck && pnpm --filter @ui-kit/docs typecheck && pnpm build` twice.
- Screenshots of the playground (tiles + prop controls) and `#sink`, light and dark, under
/tmp/sink-playground/, and a CDP assertion that toggling a boolean in the prop panel changes the
preview's DOM.

Write ONLY the files listed. Report: tiles built, how the controls derive from the schema, screenshots.