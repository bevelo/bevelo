# Part components, batch 2: colour picker, avatar, field

Read /Users/milo/work/ui-sdk-repo (the reference source) freely; the live site is https://ui-sdk.dev. Network works. Sibling agents edit other files; write only yours. Dev servers: docs 5321 (fumadocs), playground 5320 (fixtures), vite preview 5323.

`Slider*`/`Tabs*` parts exist (`packages/react/src/{slider,tabs}.tsx`). The reference's colour-picker,
avatar and field examples still cannot be ported because their parts are missing.

## Files (yours)
- packages/core/src/components/{color-picker,avatar,field}.ts (add the parts their reference example
  composes: `data-part` markers on elements that exist, and the elements that are genuinely missing
  but cheap - an area canvas, per-channel inputs, a swatch list, an avatar image/fallback, field
  label/description/error wrappers)
- packages/react/src/{color-picker,avatar,field}.tsx (export the part components, like slider/tabs)
- packages/react/test/parts-api.test.tsx (extend)
- examples/src/components/{color-picker,avatar}-ported.tsx + their variant files (the reference examples
  ported verbatim, only the import path changed)

## Rules
- Follow the pattern `react-parts-api` established: parts are thin wrappers over `usePrimitive` +
  `usePart`, the root publishes with `presentIn`, parts read with `readIn`, and the whole component
  keeps working when no part is used.
- Reference names, not equivalents: `ColorPickerArea`, `ColorPickerAreaThumb`, `ColorPickerSlider`,
  `ColorPickerInput`, `ColorPickerSwatch`, `ColorPickerSwatches`, `ColorPickerSwatchItem`,
  `AvatarImage`, `AvatarFallback`, `FieldLabel`, `FieldDescription`, `FieldError`.
- The panel content slot (`instance.slots.panel`) is where parts inside a panel render; teach the React
  adapter to portal into it (`packages/react/src/component.tsx` is yours this round - nothing else is
  editing it).

## Acceptance
- A composed colour picker whose area drags, whose slider changes hue, whose swatches select, and
  whose input accepts hex; a composed avatar; a composed field.
- The ported reference examples render as docs pages with screenshots (/tmp/parts-api-2/).
- `pnpm --filter @ui-kit/react test` + typecheck twice, docs build green.