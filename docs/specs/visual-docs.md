# Make the docs and playground look like the reference site

Behaviour is right; the pages are a plain documentation layout. The reference site has: a full-width
max-1920 container with a sticky header, a component grid on the home page, example frames with a
title bar and a code toggle, and quiet, dense typography.

## The reference design language (measured from the reference kit's tokens.css)

| group | values |
|---|---|
| ink / paper | `--ink: light-dark(#171717, #dedcd7)`, `--paper: light-dark(#fff, #141413)` |
| surfaces | `surface-1: light-dark(#fff, #1a1a19)`, `surface-2: light-dark(#fff, #212120)`, `surface-3: light-dark(#fff, #282827)` |
| lines | `line: light-dark(#a2a2a0, #6f6e6b)`, `line-faint: light-dark(#e2e2e0, #3a3937)`, `line-disabled: light-dark(#a8a8a6, #5f5e5b)` |
| tint / muted | `tint: light-dark(#f4f4f3, #262625)`, `muted: light-dark(#6f6f6c, #9a9893)` |
| danger | `danger: light-dark(#d60020, #ec7a72)` |
| accent | `accent: var(--ink)`, `halo: color-mix(in oklab, accent 22%, transparent)` |
| shadows | `drop: 0 2px 3px -1px (16% ink / #0009)`, `drop-pressed: 0 1px 1px -1px …`, `float: 0 2px 4px -1px 6%, 0 9px 22px -6px 16%`, `2: 0 0 0 1px line + float`, `3: 0 0 0 1px line + 0 4px 8px -2px 6% + 0 22px 46px -12px 26%` |
| radii | `row 7px`, `control 8px`, `surface 10px`, `popup 12px` |
| space | `4 / 8 / 12 / 16 / 24 / 32` |
| sizes | controls `28 / 34 / 38`, `item 32`, `icon 16` |
| type | `12 / 13 / 14 / 16`, `leading 20px`, mono stack `ui-monospace, SF Mono, Menlo, monospace` |
| motion | `duration 0.15s`, `0s` under prefers-reduced-motion |

## Files
- apps/docs/src/styles.css (the bulk of the work)
- apps/docs/src/main.tsx (structure: container, header, home grid, example frame head)
- apps/playground/src/styles.css and apps/playground/src/main.tsx (the same language, simpler)

Do not touch packages/styles or the components: another agent is changing the tokens; use
`--ui-*` tokens where a value exists and fall back to the table above where it does not.

## What to build
1. **Header**: 52px tall, sticky, full-width with a `max-inline-size` container, brand on the left,
   search in the middle, theme toggle on the right, hairline bottom border, `backdrop-filter: blur`
   with a translucent paper background.
2. **Home (Overview)**: a component **grid** of cards (auto-fill, min 220px) with the title, the
   subpath in mono, and a one-line description; a short intro block above it; counts as a quiet meta
   row. This is the page a reader lands on — make it look deliberate.
3. **Component page**: a two-column layout (sidebar 240px + content), content `max-inline-size: 920px`,
   hero with the title at `--text-lg`-scale (32px), a hairline separator, examples spaced with the
   reference's rhythm (24px between frame and next heading), each example framed: a head row with the
   title and an example id in mono, the stage with `--ui-color-surface-1` and `--ui-shadow-1`,
   and a footer row with the SOURCE toggle and the file path.
4. **Code**: a mono block on `--ui-color-tint`, 12px/20px, max-height with scroll, a copy button in the
   top-right corner of the block (not the head row).
5. **Dark mode**: identical hierarchy; no pure-black surfaces, paper `#141413`, hairlines visible.
6. **Playground**: the same card language, one column, sticky nav.

## Verification
`pnpm --filter @ui-kit/docs typecheck && pnpm build` twice, plus headless Chrome screenshots of the
Overview, a component page, and a guide in light and dark (2x DPR), kept under /tmp/visual-docs/ and
listed in the report. Assert via CDP: header height 52, sidebar 240, content max width 920, the
example frame has a shadow, and the copy button works.

Write ONLY the files listed. Report: what changed, screenshots, measurements.