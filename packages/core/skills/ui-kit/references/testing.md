# Testing

`@ui-kit/testing` mounts components and checks the contracts a screen reader and a server render depend on.

- `mount(factory, props)` — a real DOM instance with `element`, `api`, `update`, `dispose`.
- `checkAria(root, expectations)` — roles, names, states, values against the rendered tree.
- `checkPattern(root, steps)` — APG keyboard patterns (arrows, tabs, typeahead) as step lists.
- `checkDirection` — RTL mirroring of logical properties.
- `checkServer(factory)` — `describe()` output with no DOM: SSR safety is a test, not a hope.
- `parseMarkup`/`renderMarkup` — description trees as strings for snapshot assertions.

Behaviors test the same way components do: `createRepeat`/`createMove`/etc. are plain objects — `bind` a `div`, dispatch `PointerEvent`s, assert signals and attributes. Foundation modules (`repeatDelay`, `cellBounds`, `idsInMarquee`, `createUndoStack`) take plain values; no DOM needed.
