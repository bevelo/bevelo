# Docs parity: guides, llms.txt, API pages, theme

The reference docs have guides, a per-component API reference, an `llms.txt` (so an agent can read
the kit), and a theme toggle. Ours has component pages only. This batch adds the rest — the
content has to be *derived* where it can be, and written where it cannot.

## Files
- apps/docs/src/main.tsx (edit: routes/sections)
- apps/docs/src/guides.tsx (new: the written guides)
- apps/docs/src/theme.tsx (new: the theme toggle and persisted preference)
- apps/docs/src/styles.css (edit)
- apps/docs/public/llms.txt (new) — and a script step that checks it lists every component
- apps/docs/scripts/check-llms.mjs (new)
- apps/docs/package.json (edit: scripts)

## The guides (write them properly, ~40 lines each, no marketing)
1. **Getting started** — install the workspace packages, the two ways to use a component (own DOM
   vs the attaching layer), and a 15-line example.
2. **Keyboard and focus model** — roving tabindex, one tab stop per group, the platform layer's
   dismissal, why Escape is top-layer-only.
3. **Styling** — the attributes are the API (`aria-*`, `data-*`), `@ui-kit/styles` tokens, theming
   with `data-theme`.
4. **Server rendering and prerendering** — what the kit does and does not promise (components own
   their DOM and create it on mount; the docs site prerenders examples at build time — say it
   plainly, with the limitation).
5. **Accessibility** — the APG patterns followed per component family, the audit document, the
   keyboard table on every component page.

## API pages
A per-component API page is already most of the component page: keep the inline API table, and add
an "API" entry in the sidebar that deep-links to it (`#<name>/api`). If that is simpler as an
anchor plus a scroll-to, do that and say so; do not build a second renderer for the same table.

## llms.txt
A plain-text map for an agent: what the kit is, the package list with one line each, the component
list with the subpath and one-line description (from the registry), the keyboard model in three
lines, and pointers to the docs pages. Generate it with a script from `@ui-kit/examples`' registry so
it cannot drift, write it to `public/llms.txt`, and add `check-llms.mjs` that fails when the file is
stale (`--check` mode compares the generated text with the committed file).

## Theme
`theme.tsx`: `system | light | dark` in a `data-theme` attribute on `<html>`, persisted in
`localStorage` under `ui-kit-theme`, defaulting to system, with a three-state toggle in the header.
Do not use `@ui-kit/styles` in this batch (another agent owns that package); set the local CSS
variables the docs already uses.

## Acceptance
`pnpm --filter @ui-kit/docs typecheck`, `pnpm build`, `node apps/docs/scripts/check-llms.mjs` after
generating, and a headless check that the theme toggle flips `data-theme` and survives a reload
(jsdom or CDP, whichever is quickest).

Write ONLY the files listed. Report: files, what each guide says, how llms.txt is generated, and
anything you could not do.