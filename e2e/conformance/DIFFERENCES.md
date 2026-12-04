# Differences from UI SDK's specs and fixtures

Each line is one change to a ported spec or fixture, and why. Every change is
a difference of name or harness, never of behaviour: a behaviour difference is
a Bevelo bug to fix. See [README.md](README.md).

## Harness

- Specs import `playwright/test`, not `@playwright/test`: Bevelo installs the `playwright` package.
- The fixture page is `?conformance=<name>`, not `?fixture=<name>`: Bevelo's playground already serves its generated example pages at `?fixture=`.
- `fixtures.ts` drops UI SDK's Solid and Svelte dev checks and its fixture-file lookup, which only matter for other frameworks, and adds a check that fails a test on an uncaught page error.
- The a11y specs name their axe helper `axeViolations`: the repo's hygiene gate rejects the word UI SDK uses for it.

## All date components

- `onValueChange` is `onChange` on Calendar, DatePicker, DateInput and TimeInput: Bevelo's name for the change event. Its arguments are the same, `(value, details)` with `details.reason`.
- The fixtures pass the page's language as `locale={lang}`: Bevelo takes the locale as a prop and does not read the `lang` around the component.

## Date input

- TimeInput reports `{ hour, minute }` unless it was given a string value, so the fixture turns the value into `"HH:mm"` for the "Last action" line: Bevelo's TimeInput value type follows the type it was given.

## Listbox

- `onValueChange` is `onChange` on Listbox: Bevelo's name for the change event. Its arguments are the same, `(value, details)` with `details.reason` and `details.cancel()`, and a single list reports `null` for no selection.
- `fixtures/listbox.ts` leaves out `listboxData`, which only UI SDK's data-driven fixtures use.
- The fixture defines its own `serializeForm`: UI SDK imports it from its select fixture, which the listbox port does not need.
- The fixtures keep their styles in `listbox/styles.css`, scoped to `.listbox`, rather than in the shared conformance stylesheet.
- `listbox.picker.spec.ts` is not ported: it drives UI SDK's `bindScrollPicker`, which is not part of Bevelo's Listbox.

## Date picker

- Not yet supported, marked `test.fixme` in `date-picker.field.spec.ts`: "a required date left empty shows the field's error, which describes the input", "text that isn't a date shows the field's error until it's fixed" and "removing a date picker whose text isn't a date leaves the field valid". Bevelo's Field does not show a control's own validation message: `FieldError` renders only the field's `error` prop.

## Menu

- `onValueChange` is `onChange` on MenuRadioGroup: Bevelo's name for the change event.
- `sideOffset` is `offset` and `collisionPadding` is `padding` on MenuContent: Bevelo's positioning prop names.
- `controller.open({ focus: "first" })` is `controller.open()`: Bevelo's controller focuses the first row when it opens.
- The fixtures drop the `className` props on items, labels and separators: Bevelo's menu parts are markers the core menu renders, so the fixture styles them through `data-slot`.
- The fixture styles reset the playground's full-height `.fixture` box: the ported positioning specs place the trigger at the top and edges of the page.
- `menuOptions()` reads `?modal`, `?presentation` and `?container` as in UI SDK, and the fixture spreads them onto Menu, which takes none of them: the specs that use them are marked fixme below.
- The sheet spec opens `?conformance=menu` instead of `?fixture=menu`, as in the harness section.
- Not yet supported, marked `test.fixme` in `menu.enhancements.spec.ts`:
  - "an outside press only closes the menu by default" and "with modal true…": Bevelo's Menu takes no `modal` prop.
  - "press, drag and release…" and "Enter on the trigger opens the menu after a drag…": Bevelo's trigger opens on click, not on press.
  - "moving the highlight changes only two elements": Bevelo keeps the highlight in menu state, so moving it re-renders the rows.
  - "on small touch screens the menu becomes a sheet": Bevelo's Menu takes no `presentation` prop.
- Not yet supported, marked `test.fixme` for all of `menu.render.spec.ts`: Bevelo's MenuItem takes no `render` or `className`, because the core menu renders its rows.

## Combobox

- `onValueChange` is `onChange` on Combobox: Bevelo's name for the change event. Its arguments are the same, `(value, details)` with `details.reason` and `details.cancel()`, and an empty single value reports `null`.
- `onQueryChange` is `onInput`, which receives the typed text only.
- `Combobox` takes no type parameters, so the fixture writes `<Combobox>` where UI SDK writes `<Combobox<string, boolean>>`.
- The fixture imports `ListData` from `@bevelo/react/listbox`, where Bevelo exports it, and defines `serializeForm` itself instead of importing UI SDK's select contract.
- The fixture leaves out `?pages` (`onLoadMore`), `?long`, `?overflow`, `?select-all`, `?summary`, `?modal` and `?presentation`: only the counts, kitchen-sink and virtual specs and the sheet projects read them, and those are not ported.
- The list popup styles UI SDK keeps in its shared stylesheet are in `apps/playground/src/conformance/combobox/styles.css`, which the combobox and autocomplete fixtures import.

## Autocomplete

- `onValueChange` is `onChange` on Autocomplete, with the same `(value, details)` arguments.
- The fixture imports `ListData` from `@bevelo/react/listbox` and defines `serializeForm` itself, as the combobox fixture does, and leaves out `?presentation`.

## Select

- `onValueChange` is `onChange` on Select, with the same `(value, details)` arguments: `details.reason` and `details.cancel()`, and a cleared single select reports `null`.
- `items` is `options` and `emptyItems` is `emptyOptions`: Bevelo's names for the data props. `filter={false}` is unchanged.
- `Select` and `createSelectController()` take no type parameters, so the fixture writes `<Select>` where UI SDK writes `<Select<string, boolean>>`.
- The fixture leaves out `?field` (Bevelo has no `Field` part), `?long`, `?select-all`, `?modal` and `?presentation`: only the counts, kitchen-sink and a11y specs and the sheet projects read them, and those are not ported. It also leaves out the data-only mount, which no ported spec opens.
- `SelectContent` takes plain children, not a function of the list state. Where UI SDK renders `?recent` without search through that function, the fixture renders the same items as composed `SelectItem`s; with search, the data list goes through `SelectList`'s function child as in UI SDK.
- The fixture defines `serializeForm` itself and imports the list popup styles from `apps/playground/src/conformance/combobox/styles.css`, as the combobox fixture does.
- The `select-render` fixture is ported as is, with Bevelo's import paths.
- No spec needed `test.fixme`. The one skipped test is the shadow-root test UI SDK itself skips for React.
