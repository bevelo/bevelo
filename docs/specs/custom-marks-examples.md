# Prove the custom marks: examples and fixtures

`radio.indicator`, `checkbox.indicator` and `switch.indicator` exist and typecheck, with no example
and no visual proof. This batch closes that.

## Files
- examples/src/components/radio.tsx (edit: a custom-indicator variant using icons)
- examples/src/components/switch.tsx (edit: a custom-indicator variant, e.g. a moon/sun mark)
- examples/src/components/checkbox.tsx (edit: a custom-indicator variant, e.g. a star mark)
- packages/styles/src/base.css (edit: any rule the new marks need — the indicator wrapper must
  centre arbitrary content and keep the control's size)

## What to show
- Each variant: the default mark replaced by `icon(...)` descriptions, one checked and one
  unchecked, and a note that the mark is `aria-hidden` and the label remains the accessible name.
- Radio: a group-wide indicator (icons) plus an item-level `icon` before the label.
- Switch: a custom indicator that reads as two states (e.g. sun/moon), still 24×40 with the travel.

## Verify visually, not just by eye
1. Generate a fixture page with **the real rendered markup** (same jsdom preamble as
   `examples/scripts/prerender.mjs`; mount the three components with custom indicators), screenshot
   it in headless Chrome, light and dark, and inspect the images.
2. Assert geometry with the fixture: indicator box is 16×16 for checkbox/radio, switch is 40×24 with
   the mark inside, nothing overflows its row, and the label sits on the control's baseline.
3. Report screenshot paths and the measurement you asserted.

After the edits: `node examples/scripts/registry.mjs` and `pnpm --filter @ui-kit/examples prerender`
so the docs pick the variants up.

Verify: cd /Users/milo/work/ui-next && pnpm --filter @ui-kit/examples typecheck && node
scripts/check-css.mjs && pnpm prerender

Write ONLY the files listed (temporary fixtures under /tmp). Report: variants added, measurements,
screenshot paths, CSS rules changed.