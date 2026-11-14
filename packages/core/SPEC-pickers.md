Read /Users/milo/work/ui-next/COMPONENT-GUIDE.md, then the components named below as
references, then src/platform.ts and src/engines/positioning.ts.
Write ONLY the listed files. Never edit shared files (src/index.ts, package.json, tsconfig,
src/{signal,machine,render,component,platform}.ts) or another package. No new deps, no network,
no console/process debug. Verify with:
  cd /Users/milo/work/ui-next/packages/core && ../../node_modules/.bin/vp test run <files> --testTimeout=8000
  pnpm --filter @ui-kit/core typecheck   (only your files must be clean)
A hanging test is your bug. Report files, test counts, decisions and deviations.
# select, listbox, combobox

References: components/{popover,toolbar}.ts, engines/positioning.ts, platform.ts.

## Files: components/{select,listbox,combobox}.ts + matching tests

## listbox (>= 18 tests)
Props: value (string | string[]), defaultValue, multiple (false), disabled, label,
options (list of { value, label, disabled?, group? }), onValueChange. Renders
div[role=listbox][aria-multiselectable][aria-label][tabindex=0] plus
div[role=option][aria-selected][data-value][id] rows grouped under div[role=group][aria-label] when
option.group is set. aria-activedescendant points at the active row (focus stays on the listbox).
Keys: Up/Down/Home/End, typeahead, Space toggles in multiple mode and selects in single mode, Enter
selects, Ctrl/Cmd+A selects all in multiple mode. Disabled options are skipped and not clickable.

## select (>= 20 tests)
A trigger + a listbox in a positioned panel: props as listbox plus open, defaultOpen, placeholder,
clearable, placement, onOpenChange, onClear. Renders button[role=combobox][aria-haspopup=listbox]
[aria-expanded][aria-controls] showing the chosen label (or placeholder) and, when open, a panel
(portal, positioned) containing the listbox. ArrowDown/Up opens and moves, Enter selects and closes,
Escape closes and keeps the value, outside press closes; focus returns to the trigger on close.
Decline a press on the trigger so its own toggle owns it. Clearable renders a clear button
aria-label="Clear" inside the trigger.

## combobox (>= 20 tests)
Props: value, defaultValue, open, defaultOpen, inputValue, disabled, label, options, filter (fn
(option, query) => boolean, default a case-insensitive substring match on label), onValueChange,
onInputChange. Renders input[role=combobox][aria-expanded][aria-controls][aria-autocomplete=list]
[aria-activedescendant] plus a listbox panel (portal, positioned) with the filtered options and an
empty-state div[role=status] when nothing matches. Focus never leaves the input; Down/Up move the
active option, Enter selects it and closes, Escape closes, typing filters and opens.