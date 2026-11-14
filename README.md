# ui-next

A component kit built on four small layers, in a pnpm workspace run by Vite+.

```
packages/core     @ui-next/core    signal → machine → render → component → components
packages/react    @ui-next/react   the React adapter over a component instance
examples          @ui-next/examples  runnable examples, one file per component
apps/playground   the examples, with a nav — the place to poke at behaviour
apps/docs         the same examples as documentation
```

## Quick start

```sh
pnpm install
pnpm typecheck     # every workspace package
pnpm test          # core + react
pnpm build         # both apps

pnpm playground    # http://localhost:5320
pnpm docs          # http://localhost:5321
```

## Using it

```tsx
import { Button, Slider } from "@ui-next/react";

<Button label="Save" onPress={async () => await save()} />
<Slider defaultValue={30} step={5} onInput={(value) => console.log(value)} />
```

A button whose `onPress` returns a promise stays pending — `aria-busy`,
`data-state="pending"`, presses refused — until it settles, and a rejection is
kept in `state.error` instead of disappearing.

## Defining a component

```ts
import { defineComponent, prop } from "@ui-next/core";

export const badge = defineComponent({
  name: "badge",
  props: {
    label: prop.text(""),
    tone: prop.choice(["neutral", "danger"], "neutral"),
  },
  setup({ props }) {
    return {
      view: () => ({
        tag: "span",
        attrs: { "data-tone": props().tone },
        children: [props().label],
      }),
    };
  },
});
```

Props carry their runtime kind, their TypeScript type and their default in one
declaration. `setup` returns a pure `view` and (optionally) an `api`; the runtime
keeps props and machine state as signals, re-runs `view` when anything it read
changes, and patches the DOM.

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — the four layers, every decision with
  the alternative it rejects, how this differs from Vue's reactivity and from
  ui-sdk's primitive/slot model, and what comes next.
