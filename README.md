# ui-next

A component kit built on four small layers, in a pnpm workspace run by Vite+.

```
packages/core     @ui-kit/core     signal → machine → render → component → components
packages/motion   @ui-kit/motion   clock, easing, closed-form springs, keyframes, presence
packages/dnd      @ui-kit/dnd      geometry, collision, sensors, drag session, sortable
packages/virtual  @ui-kit/virtual  range math, size index, anchoring, scroll binding
packages/date     @ui-kit/date     civil dates, calendars, ranges, Intl formatting
packages/react    @ui-kit/react    the React adapter over a component instance
packages/web      @ui-kit/web      the custom element adapter (defineElement)
packages/date-fns @ui-kit/date-fns the date-fns adapter behind the date contract
packages/shortcuts @ui-kit/shortcuts keyboard shortcuts in named scopes, layer-aware
packages/testing  @ui-kit/testing  mount, checkAria, checkPattern, markup round-trip
packages/styles   @ui-kit/styles   design tokens and the base layer, light and dark
packages/icons    @ui-kit/icons    54 icons as plain description data, no dependency
examples          @ui-kit/examples runnable examples, one file per component
apps/playground   the examples, with a nav — the place to poke at behaviour
apps/docs         the same examples as documentation
```

Dependency direction is enforced by the workspace: core depends on no other package,
the domains (motion, dnd, virtual, date) depend only on core or nothing, and the two
adapters (react, web) depend on core.

Both adapters wrap the same instance contract (`{ element, api, update, dispose }`),
which is what keeps a component host-agnostic: `@ui-kit/web` registers a custom
element per component and maps attributes to props; `@ui-kit/react` places the
element and forwards props, and converts JSX children into the kit's description
children so a host can write `<Dialog><p>text</p></Dialog>`.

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
import { Button, Slider } from "@ui-kit/react";

<Button label="Save" onPress={async () => await save()} />
<Slider defaultValue={30} step={5} onInput={(value) => console.log(value)} />
```

A button whose `onPress` returns a promise stays pending — `aria-busy`,
`data-state="pending"`, presses refused — until it settles, and a rejection is
kept in `state.error` instead of disappearing.

## Defining a component

```ts
import { defineComponent, prop } from "@ui-kit/core";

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

## Foundation domains

The pieces a kit needs beneath its components are packages of their own, pure
where they can be and bound to the DOM only in one small module:

| package | what it owns | why it is separate |
|---|---|---|
| `@ui-kit/motion` | scheduler, easings, closed-form springs, keyframes, presence | time is injected, so animation is deterministic in tests |
| `@ui-kit/dnd` | rect geometry, collision strategies, pointer/keyboard sensors, drag session, sortable permutation, autoscroll policy | the decisions are pure functions over rects; a keyboard drag is the same machine |
| `@ui-kit/virtual` | range math, prefix-sum size index, scroll anchoring, bidirectional windows | windowing correctness is testable without a browser |
| `@ui-kit/date` | civil-date arithmetic, month/year grids, ISO weeks, ranges, Intl formatting | a day is three integers, so DST cannot leak into the logic |

[FOUNDATIONS.md](./docs/FOUNDATIONS.md) explains each choice and what it replaces.

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — the four layers, every decision with
  the alternative it rejects, how this differs from Vue's reactivity and from
  ui-sdk's primitive/slot model, and what comes next.
### Two ways to use a component

Components own their DOM: they render a description tree and patch it. The opposite half of
the contract is `attaching` — the host writes the markup and the kit supplies behaviour.

```ts
import { attach, attachedTabs } from "@ui-kit/core";

const handle = attach(attachedTabs, { root: document.querySelector("[data-tabs]")! });
// set roles, ids, aria-selected, roving tabindex and the arrow keys on the host's own markup
handle.dispose(); // restores every attribute it wrote
```

The attaching layer never creates, moves or removes a node. It writes attributes, adds
delegated listeners and restores both on dispose. `attachedTabs` is the first behaviour built
on it; the layer is what a page with existing HTML uses instead of a component.

## What is in the box

| package | what it owns | tests |
|---|---|---|
| `@ui-kit/core` | the kernel (signals, machines, renderer, components), the platform layer, two engines (roving, positioning), **61 components**, the attaching layer and six foundation modules | 1,795 |
| `@ui-kit/motion` | clock, easing, closed-form springs, keyframes, presence, FLIP layout, orchestration | 194 |
| `@ui-kit/dnd` | geometry, collision, sensors, gestures, drag session, sortable maths, modifiers, multi-container | 206 |
| `@ui-kit/virtual` | range maths, Fenwick size index, anchoring, headers and column windowing | 113 |
| `@ui-kit/date` | integer civil dates, calendar, ranges, Intl formatting, IANA zone arithmetic | 106 |
| `@ui-kit/date-fns` | the token format/parse engine, delegated behind the date contract | 28 |
| `@ui-kit/react` | the React adapter, including JSX-to-description children and row renderers | 135 |
| `@ui-kit/web` | the custom element adapter | 22 |
| `@ui-kit/shortcuts` | one key listener, named scopes, layer-aware dispatch, platform-correct chords | 38 |
| `@ui-kit/testing` | mount, aria invariants, APG pattern runner (active-descendant included), markup round-trip | 56 |
| `@ui-kit/styles` | tokens, the base layer, light and dark (no JS, no build step) | — |
| `@ui-kit/icons` | 54 icons as description data, so any adapter (or a table cell) can use them | 20 |

Against the reference kit the measured state is in docs/GAP-ANALYSIS.md: ahead on components and
on the two DOM contracts, level on styling/shortcuts/testing/prerender, behind only on framework
breadth (vue/solid/svelte are not installable offline) and on release engineering (coverage, e2e).

That is 2,663 tests. `pnpm verify` runs the gates in order: typecheck every project, run every
suite, validate the capability registry, check public exports, size budgets, the stylesheet, the
generated `llms.txt`, the accessibility of every example, and build both apps.

The accessibility gate (`pnpm check:a11y`) mounts all 277 examples in jsdom and asks the questions
no single component test owns: ids that collide, `aria-controls`/`aria-describedby` that do not
resolve, focusable content inside something `aria-hidden`, controls that require a name and have
none, and focusable controls nested in a role whose children are presentational. It was written
because 2,600 hand-written assertions had missed exactly those.

### Two things a host needs to know

**Server rendering.** Components own their DOM, so there is no server renderer: a server render
emits the container a component is placed in, and the component appears on the client render that
follows hydration. The React adapter makes that safe — it asks React for its server snapshot
rather than checking for a `document`, so nothing is built and no portal is rendered during a
server pass (even one that runs with a jsdom in scope) — but it is still not SSR, and a host that
needs component markup in the response should render it at build time, which is what `apps/docs`
does with jsdom.

**Instance ids.** Every component that owns ids takes an `id` prop, and generated ids follow one
format (`ui-kit-<component>-<n>`) and are allocated lazily, so a host that passes `id` consumes no
counter value. Two renders that mount different sets of components allocate different numbers, so
a server-rendered page should pass `id`.

Capabilities are declared, not assumed: `capabilities.json` lists **30 owned and 3 adapted, none
absent** — the three adapted ones name the package that owns them (date-fns for token formatting,
the two adapters for framework bindings, dnd for gesture recognition) — and `pnpm capabilities`
fails the build when a claim and the code disagree.
### Using it from React

Every component is exported twice: from the package root and from its own subpath, with its props
type beside it.

```tsx
import { Button, Menu, MenuTrigger, MenuContent, MenuItem } from "@ui-kit/react";
import { Button as ButtonOnly } from "@ui-kit/react/button";
import type { ButtonProps } from "@ui-kit/react";
```

**Events are called what React calls them.** The adapter maps the idiomatic name onto the prop the
component's schema declares, so `onClick` runs `onPress` and `onChange` runs the value callback for
that component. Both names type-check; if a host passes both, the React name wins.

```tsx
<Button onClick={() => save()}>Save</Button>
<Checkbox label="Notifications" onChange={(checked) => setQuiet(!checked)} />
```

**Children are JSX.** A component whose content is a description list takes React nodes and the
adapter converts them (text, elements, attributes, handlers, fragments). It refuses function
components with an actionable error, because the component owns its DOM and cannot adopt an
arbitrary React subtree.

**Compound parts for the patterns that need them.** A menu is a tree, so it is written as one:

```tsx
<Menu onAction={run}>
  <MenuTrigger>Open menu</MenuTrigger>
  <MenuContent>
    <MenuGroup label="Project">
      <MenuItem value="overview">Overview</MenuItem>
      <MenuItem value="members" disabled>Members</MenuItem>
    </MenuGroup>
    <MenuSeparator />
    <MenuSub>
      <MenuSubTrigger value="help">Help</MenuSubTrigger>
      <MenuSubContent><MenuItem value="docs">Documentation</MenuItem></MenuSubContent>
    </MenuSub>
  </MenuContent>
</Menu>
```

The parts are markers: the root reads the tree and builds the item model the component renders, so
the keyboard contract, roving focus, submenu positioning and dismissal all stay in one place. The
data-driven wrappers are still exported (`MenuData`, `DialogData`, `PopoverData`, `TooltipData`) for
hosts that build their menus from data.

**Content slots.** A component that takes host content renders a slot element
(`[data-slot="content"]`) and exposes it as `instance.slots.content`; the React adapter portals
its children into it and the web adapter adopts its light DOM into it. That is what makes
`<Button><Icon name="download"/> Download</Button>` and a kit `<Button>` inside a dialog panel
work: the component still owns its DOM, the host's content just lives in the slot the component
provided. A description `Child[]` still works as the other channel, and text/descriptions go
through it.

**`ButtonGroup`** is a layout primitive, not a behaviour: it renders `role=group` with a name and
attaches the edges. Roving focus belongs to `ToggleGroup`, which has selection state to carry.