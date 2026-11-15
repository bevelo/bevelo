# The reference control shape, with our label convenience kept

Read /Users/milo/work/ui-sdk-repo freely. Network works for pnpm add. Do not edit examples/styles/** (two other agents own the ported stylesheets).

The ported reference stylesheets clamp a control to its *reference* shape: `[data-slot="switch"]` is
the 38x22 track (the label lives in the host's `<label data-slot="label">`), and
`[data-slot="popover-trigger"]` holds only the swatch. Our controls put the label text (or the hex
text) inside the same element, so those rules clip the text. Fix the DOM, not the stylesheet.

## Files (yours)
- packages/core/src/components/{switch,checkbox,radio,color-picker}.ts
- packages/styles/src/base.css (only the switch/checkbox/radio/color-picker sections)
- packages/core/test/{switch,checkbox,radio,color-picker}.test.ts (add the dual-shape cases; keep the
  existing assertions working)

## The dual shape (both shapes are supported; the host picks by how it composes)

| host usage | DOM |
|---|---|
| `<Switch checked={…} onCheckedChange={…} label="Wi-Fi" />` (our convenience form) | root `<label data-slot="label">` with the text, then the control `<button role="switch" data-slot="switch" data-part="switch">` 38x22 containing only the thumb part |
| `<Switch><SwitchThumb /></Switch>` inside a host `<label>` (reference form) | the control alone as the root, no label element, children rendered as the track's content |

Same for `Checkbox` (`[data-slot="checkbox"]` = the box, `checkbox-indicator` inside) and `Radio`
(`radio` = the dot, label outside), and for `ColorPicker`'s trigger (`[data-slot="popover-trigger"]`
holds only the swatch; the formatted value text is a separate `color-picker-value` element the host can
also render itself when it composes).

## Rules
- Nothing about keyboard, aria, roles or the machine changes; this is markup.
- Our own base.css keeps the convenience form looking exactly as it does today (label + control in a
  row), so the 61 component pages and the 115 sink tiles do not regress.
- The reference shape must satisfy the ported rules: after this, `[data-slot="switch"]` in both shapes
  measures 38x22 and a labeled switch shows its text beside it.

## Acceptance
- Tests for both shapes of switch/checkbox/radio, and for a composed color-picker trigger; a
  screenshot of a labeled switch and of the color-picker trigger in light+dark (/tmp/control-shape/).
- `pnpm --filter @ui-kit/core test` + typecheck twice; core coverage gate passes; the docs build stays
  green (`pnpm --filter @ui-kit/docs build`).