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
