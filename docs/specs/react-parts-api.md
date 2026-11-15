# Part components for React, proven by porting reference examples verbatim

Read /Users/milo/work/ui-sdk-repo for the reference source. Network works for pnpm add. Dev servers on 5320/5321/5322 are for the user; a build may restart them. Sibling agents are porting CSS in examples/styles/** - do not edit those files.

`usePart`/`usePrimitive` exist and `data-slot` names now match the reference. What is missing is the
reference's **part components** - `ColorPickerArea`, `ColorPickerSlider`, `SliderThumb`,
`TabsList`/`TabsTrigger`, `FieldLabel`, ... - which its examples import and compose.

Start with one component end-to-end and prove it by porting the reference's examples **verbatim**
(only the import path changes): `ui-sdk-repo/examples/components/color-picker/react/basic.tsx` and
`swatches.tsx`, plus `slider` and `tabs` if time allows.

## Files (yours)
- packages/react/src/color-picker.tsx (export the part components beside the whole one)
- packages/react/src/slider.tsx, packages/react/src/tabs.tsx (same pattern)
- packages/react/test/parts-api.test.tsx (new)
- examples/src/components/color-picker-ported.tsx + examples/components/color-picker/react/ported-*.tsx
  (the verbatim port, registered so the docs can render it)

## How
- A part component is a thin wrapper over `usePrimitive` + `usePart`: it takes the host's props
  (className, style, children, render) and renders the part's element in place. Parts that live inside
  the panel render into the panel slot being added by another agent (`instance.slots.panel`), so the
  component works both alone and composed.
- Keep the existing whole-component export working; the parts are additive.
- Match the reference's part names and prop names, not just equivalents: a host should only change the
  import path.

## Acceptance
- `packages/react/test/parts-api.test.tsx`: composing the parts produces the same DOM/behaviour as the
  whole component (colour area drags, hex input updates, swatches select).
- The ported examples render in the docs and look like the reference's (screenshot /tmp/parts-api/).
- `pnpm --filter @ui-kit/react test` and typecheck twice; docs build green.