# The React adapter's real surface: DOM events, typed props, per-component subpaths

The critique that started this: `<Button onClick={fn}>` does nothing (the component's schema says
`onPress`), no component exports a props type a host can name, and nothing matches the React
idiom the reference kit uses (`<Button onClick>`). Fix all three mechanically, for all 59
components.

## Files
- packages/react/src/component.tsx (edit: the `events` option and the props type)
- packages/react/src/*.tsx (regenerate every component wrapper with its event map and props type)
- packages/react/src/index.ts (edit: export every props type)
- packages/react/package.json (edit: a subpath per component — "./button", "./menu", ...)
- packages/react/test/events.test.tsx (new, >= 16 tests)
- packages/react/test/types.test.tsx (new: compile-time assertions using expectTypeOf or `satisfies`)

## The events option

    createReactComponent(factory, {
      events: { onClick: "onPress", onChange: "onValueChange" },
    })

Keys are React prop names, values are the schema prop they feed. When the host passes the React
name, the adapter sets the schema prop to a wrapper that forwards `(event, details)` unchanged;
when the host passes **both**, the React name wins (it is the idiom the host wrote) and the schema
name is ignored — document that. The React prop's type is the schema prop's type, so a handler
authored for `onPress` type-checks as `onClick`. Nothing else about a component changes.

## Event maps (decide per component from its schema; these are the ones that matter)

- button: onClick -> onPress
- checkbox, radio, switch, toggle: onChange -> onValueChange
- input, textarea, number-input, password-input, otp-input: onChange -> onValueChange, onEnter -> onEnter (same name, no map needed)
- slider: onChange -> onValueChange
- select, listbox, combobox, autocomplete: onChange -> onValueChange, onInput -> onInputChange
- rating: onChange -> onValueChange
- color-picker: onChange -> onValueChange
- token-input: onChange -> onTokensChange
- radio, toggle-group, segmented-control: onChange -> onValueChange
- tabs, accordion, collapsible, menu, dialog, drawer, popover, switch...: onOpenChange is already the
  idiomatic name — no map. Add maps only where the schema name is *not* the React-idiomatic one.
- Everything else: no map (the schema name is what a host writes).

## Typed props

Every wrapper file exports its props type: `export type ButtonProps = ...`, derived from the
factory's schema **plus** the event aliases, so a host can write `const props: ButtonProps = {...}`.
A host can also import it from the subpath (`@ui-kit/react/button`). The root index re-exports all
of them.

## Tests
`onClick` on a Button fires with the press details; `onChange` on a Checkbox reports the value;
both names given -> the React name wins; the schema name still works when alone; a disabled
component still suppresses it (behaviour unchanged); types: a props object with `onClick` and a
`label` type-checks, and a wrong prop fails (assert with a `@ts-expect-error` in a test file — the
gate runs tsc, so a passing typecheck is the assertion).

Write ONLY the files listed. Never edit core, other packages, or root configs. Report: files, the
event map you chose per component, tests, and anything you could not do.