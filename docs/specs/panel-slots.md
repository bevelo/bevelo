# Panels need a slot the host can fill: the missing half of part composition

Read /Users/milo/work/ui-sdk-repo for the reference source. Network works for pnpm add. Dev servers on 5320/5321/5322 are for the user; a build may restart them. Sibling agents are porting CSS in examples/styles/** - do not edit those files.

The reference's examples compose a component out of parts, e.g. `<ColorPicker><ColorPickerArea/>
<ColorPickerSlider/><ColorPickerSwatches/></ColorPicker>` - the parts render *inside* the panel, and
the panel is the primitive's DOM. Our overlays own their panel and have nowhere for host content, so
a part component has nothing to render into.

Add a **named content slot inside the panel** to the components that take composed content, and expose
it through the instance (`instance.slots.panel`, beside the existing `slots.content`).

## Files (yours)
- packages/core/src/component.ts (a second slot kind: `panel`, documented)
- packages/core/src/components/{dialog,popover,color-picker,select,combobox,listbox,command,menu,date-picker}.ts
- packages/core/test/panel-slots.test.ts (new)

## What to do
- Where a panel renders its content (the body region, not the header/footer), emit a slot placeholder
  element the way the content slot does (`data-slot="content"`-like, but for the panel body: use
  `data-slot="panel-content"` and record it in `instance.slots.panel`); it must sit where the host's
  parts belong, be empty by default, and the component's own children (items, options, presets) must
  still render when the host fills nothing.
- If a component's panel is purely generated (select/combobox/listbox: items only), skip it and say so;
  a slot with no place for host content is a trap.
- The slot is a real element in the panel: it must not break the existing layout, and when the host
  fills it the panel still opens/closes/dismisses and keeps its role and aria wiring.

## Acceptance
- `panel-slots.test.ts`: a host div placed in `instance.slots.panel` stays inside the open panel, is
  still there after a close/open cycle, and the panel's role/aria are unchanged; a component that
  renders its own content keeps rendering it when the slot is empty.
- Existing suites green (core has ~2,025 tests), coverage gate passes.
- Report which components got a slot and which were skipped with the reason.