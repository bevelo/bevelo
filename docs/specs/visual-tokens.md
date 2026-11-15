# Bring the design language up to the reference kit's

Ours is a neutral system that was never designed as a whole: greys mixed from `currentColor`, no
shadow scale, sizes picked per component. The reference kit has a coherent one — a warm near-black
paper `#141413`, light-dark pairs, a four-step shadow scale with line rings, four radii, three
control sizes and a 20px leading. Adopt its **values** while keeping our token names (base.css is
3,200 lines of rules written against them).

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
- packages/styles/src/tokens.css — rewrite the values against the table, keep the existing
  `--ui-*` names, add the missing groups (`--ui-color-ink|paper|surface-1..3|tint|line-faint|
  `--ui-color-line-disabled`, `--ui-color-halo`, `--ui-color-backdrop`, `--ui-shadow-drop|drop-pressed|
  `--ui-shadow-float|2|3`, `--ui-size-sm|lg|item|icon`, `--ui-text-md|lg`, `--ui-leading`) and keep
  the old names as aliases so anything referencing them keeps working. Use `light-dark()` for every
  colour pair and set `color-scheme` accordingly.
- packages/styles/src/base.css — use the new scale: control heights from the size tokens, focus ring
  as `0 0 0 3px var(--ui-color-halo)` on focus-visible (instead of an outline offset), surfaces with
  the shadow scale instead of ad-hoc borders, radii from the four radius tokens, transitions at
  `var(--ui-duration)`. Popups get `--ui-shadow-2`, dialogs `--ui-shadow-3`.
- packages/styles/README.md — document the token table and the two themes.

## Verification (visual, this is the point)
Generate a fixture from real component markup (same jsdom preamble as examples/scripts/prerender.mjs),
screenshot it in headless Chrome light and dark at 1280 and 2x DPR, and inspect. Keep the before/after
images under /tmp/visual-tokens/ and list them in the report. Assert with computed styles: control
height 34px for a default button, 38px for a large one, focus ring 3px halo, dialog shadow uses the
3-step value, radii resolve to 7/8/10/12.

Write ONLY the files listed. Verify: node scripts/check-css.mjs && pnpm build. Report: the token table
you shipped, rules changed, screenshots, measurements.