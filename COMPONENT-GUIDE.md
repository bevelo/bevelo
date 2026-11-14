# Writing a component in this kit

This is the template every component follows. Read one existing component end to end
before writing: packages/core/src/components/calendar.ts (grid + keyboard + roving
tabindex) and packages/core/src/components/slider.ts (machine + pointer), plus their
tests.

## Shape

    defineComponent({
      name: "thing",
      props: { /* prop.boolean/text/number/choice/fn/list/data, each with a default */ },
      setup({ props, scope, signal, machine }) {
        // optional: const m = machine({ initial, create, states })
        return { view() { return description }, api: { ... }, mount(element) { ... } };
      },
    })

- A prop's default, runtime kind and TypeScript type are one declaration; never write
  the props type again.
- `view` is pure: it returns a Description tree ({ tag, attrs, on, children, key, ref }).
  State reaches styling through attributes (data-*, aria-*), never class names.
- Interaction that has more than one state (open/closed, idle/dragging) goes in a
  machine; anything purely derived stays a plain function of props + signals.
- Time, randomness and measurement are inputs: never call Date.now() or
  performance.now() inside a component; take a prop for "today" and a scheduler for
  animation.
- `mount` runs once the element exists; return a cleanup and put listeners and
  observers there.

## ARIA and keyboard

Follow the WAI-ARIA APG pattern for the component, and write the ARIA once, in the
same place as the behaviour. Roles that own items use roving tabindex: exactly one
item has tabindex=0 and arrows move focus; Home/End go to the ends; disabled items are
skipped. Every part gets the data-* attributes a stylesheet would need
(data-state, data-orientation, data-disabled, data-value).

## Tests

- jsdom, in packages/core/test/<name>.test.ts, importing from ../src/components/<name>.
- Call `flush()` from ../src/signal after an interaction that changes state, because
  renders are batched to a microtask.
- Assert the contract, not the implementation: ARIA/attributes, what a click or key
  does, what the api reports, what a callback receives, and that dispose stops it.
- >= 12 tests per component, including: default rendering, each prop that changes
  rendering, the keyboard contract, disabled behaviour, a veto/disabled callback where
  one exists, and one test that would fail if the component stopped being accessible.
- No debug output (no console.*, no process.stdout). Delete any temporary
  instrumentation before you report; never edit shared files (signal.ts, machine.ts,
  render.ts, component.ts, index.ts) — another agent may be using them.

## Files

- packages/core/src/components/<name>.ts
- packages/core/test/<name>.test.ts
- Nothing else. The integrator adds barrel exports and package subpaths.