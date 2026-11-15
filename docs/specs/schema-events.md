# Schema events: onClick / onChange as the canonical names

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

The reference kit's schema prop for a click is `onClick`; ours is `onPress` with the React adapter
mapping `onClick` onto it. A host reading the two libraries' prop tables sees different names, and a
host writing shared props objects (`{ onClick }`) has to know about the mapping. Make the DOM-idiomatic
names the canonical schema names, with today's names kept as aliases - nothing breaks.

## Files
- packages/core/src/event-names.ts (new): the alias table (one entry per pair: canonical -> aliases),
  a resolver the components and adapters use, and the doc comment explaining the rule.
- packages/core/src/component.ts (a `prop.fn` option for aliases, or a small `alias()` helper)
- the components whose events are click-like or change-like: button, toggle, switch, checkbox, radio,
  slider, tabs, menu, select, listbox, combobox, autocomplete, pagination, segmented-control,
  toggle-group, accordion, dialog/popover/tooltip (onOpenChange stays), rating, number-input,
  date-picker, color-picker, file-input, image-cropper, table, tree, toolbar, search fields - use the
  alias helper rather than renaming by hand where possible
- packages/core/test/event-names.test.ts (new): both names dispatch the same event with the same
  details shape, a host passing both gets one call per gesture, the React adapter's mapping table is
  derived from the core table (no second source of truth), and the other adapters keep working

## Rules
- `onPress`/`onValueChange`/`onCheckedChange` keep working everywhere; they are aliases now.
- The React adapter's `events` map must come from `event-names.ts`, so a new alias is added once.
- `aria`/`data` attributes unchanged; no DOM change.

Verify: `pnpm --filter @ui-kit/core test` (1,905) and typecheck; `pnpm --filter @ui-kit/react test`;
capabilities; then `pnpm verify` if time allows. Report the alias table and what a host gains.