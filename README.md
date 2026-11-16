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
apps/docs-tanstack the docs site: TanStack Start + fumadocs — component pages, guides, reference
apps/docs         the older Vite docs app, kept as a preview and Fast Refresh surface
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
pnpm build         # every app

pnpm playground    # http://localhost:5320, the examples with a nav
pnpm run docs      # http://localhost:5322, the docs site (apps/docs-tanstack)
pnpm docs:vite     # http://localhost:5323, the old Vite docs app
```

`pnpm run docs` rather than `pnpm docs`: pnpm ships a `docs` command of its own
(`pnpm docs <package>` opens a package's page), so a script of that name is only
reachable through `run`.

[apps/docs-tanstack](./apps/docs-tanstack) is the docs site. Its component pages are
generated from the registry and its tokens, data-attribute, web-element and changelog
pages are generated from their sources, so a docs page cannot disagree with the code it
documents. [docs/README.md](./docs/README.md) explains that layout, why the older Vite
app is still in the tree, and the one surface only it still owns.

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
| `@ui-kit/core` | the kernel (signals, machines, description and string renderers, the agent surface), the platform layer, two engines (roving, positioning), **61 components**, the attaching layer and six foundation modules | 1,810 |
| `@ui-kit/motion` | clock, easing, closed-form springs, keyframes, presence, FLIP layout, orchestration | 194 |
| `@ui-kit/dnd` | geometry, collision, sensors, gestures, drag session, sortable maths, modifiers, multi-container | 206 |
| `@ui-kit/virtual` | range maths, Fenwick size index, anchoring, headers and column windowing | 113 |
| `@ui-kit/date` | integer civil dates, calendar, ranges, Intl formatting, IANA zone arithmetic | 106 |
| `@ui-kit/date-fns` | the token format/parse engine, delegated behind the date contract | 28 |
| `@ui-kit/react` | the React adapter, including JSX-to-description children, row renderers and the server pass | 152 |
| `@ui-kit/web` | the custom element adapter | 22 |
| `@ui-kit/shortcuts` | one key listener, named scopes, layer-aware dispatch, platform-correct chords | 38 |
| `@ui-kit/testing` | mount and input drivers, aria invariants, APG pattern runner (active-descendant included), RTL direction check, server-render check, markup round-trip | 72 |
| `@ui-kit/styles` | tokens, the base layer, light and dark (no JS, no build step) | — |
| `@ui-kit/icons` | 54 icons as description data, so any adapter (or a table cell) can use them | 20 |

Against the reference kit the measured state is in docs/GAP-ANALYSIS.md: ahead on components, on the
two DOM contracts and on the agent surface, later equal on server rendering, behind only on
framework breadth and on a coverage report. The environment has network access. The earlier claim that vue/solid/svelte (and Next.js, MDX,fumadocs, playwright) were not installable offline was wrong: it came from trying pnpm add --offline and never testing without the flag. Those packages install normally.

That is 2,775 tests. `pnpm verify` runs the gates in order: typecheck every project, run every
suite, validate the capability registry (including that every export a capability names exists),
check public exports, size budgets, the stylesheet, the generated `llms.txt`, server-render every
example with no DOM, check the accessibility of every example, build every app, and drive the built
docs in Chrome.

Three of those gate things a unit test cannot:

- **`pnpm check:ssr`** renders all 277 examples with React's server renderer in a process with no
  `document`. Any DOM access during render throws, which is the only way to keep "components own
  their DOM" honest on a server.
- **`pnpm check:a11y`** mounts every example in jsdom and asks the questions no single component test
  owns: colliding ids, `aria-controls`/`aria-describedby` that do not resolve, focusable content
  inside something `aria-hidden`, controls that require a name and have none, focusable controls
  nested in a role whose children are presentational. It was written because 2,600 hand-written
  assertions had missed exactly those.
- **`pnpm check:browser`** drives real Chrome over the DevTools protocol (no Playwright: it is not
  installable offline) against the built docs: icons paint a real box, a pointer drag moves a
  slider, a modal makes the page `inert` and locks its scroll, Escape closes it and returns focus.
  jsdom reports zero for every one of those.

### Server rendering

There is a server renderer, and it is made of two small pieces rather than a second implementation:

```ts
// core: one component's description, with no document, and the same tree as text
const pass = button.describe({ label: "Save" });   // .description, .api, .dispose()
toMarkup(pass.description);                         // '<button type="button" …>Save</button>'
```

`@ui-kit/react` uses exactly that. On a server pass (and in the pass React hydrates with) the adapter
renders the component's initial description as React elements, so the response contains the real
markup and hydration agrees with it; on the client render that follows, the live instance takes the
container over. It asks React for its server snapshot instead of checking for a `document`, so it is
correct even when a DOM global exists for another reason (a jsdom prerender, a test).

Three things it does not do, all of them structural:

- **Host React children are not in the response.** They reach the component through a content slot,
  which is a portal, and React's server renderer cannot render a portal. They appear on the client.
- **Generated ids need help.** Ids come from a counter, so pass `id` when a component owns one
  (`dialog`, `tabs`, `tooltip`, `select`, …) or the two passes will disagree and React will fall back
  to a client render. Same props + same ids = same markup.
- **Only the initial state.** A machine is in its `initial`, signals hold their seeds, `mount()`
  never ran. That is the same first paint a browser gets, which is what hydration needs — a dialog
  that opens from an effect is closed in the response.

### Driving it from an agent

`@ui-kit/core` exports one way for a model to operate a UI, built on the same role/name computation
a screen reader uses:

```ts
import { snapshot, query, act, agentTools } from "@ui-kit/core";

const view = snapshot();                    // roles, names, state, values, focus, plus an outline
act({ kind: "click", target: "Open settings" });  // by the words on it, no snapshot needed
const [field] = query({ text: "Email", kind: "textbox" });
act({ kind: "type", ref: field.ref, text: "hello@example.com" });

// What it changed, without asking for another snapshot.
const { changes } = act({ kind: "click", target: "Save" });
// [{ change: "checked", from: false, to: true }, { change: "focus", … }]

// The component's own verb, when a gesture cannot express it in one step.
act({ kind: "invoke", ref: slider.ref, action: "setValue", args: [70] });

act([{ kind: "click", target: "Save" }, { kind: "press", key: "Enter" }]); // stops at the first refusal
agentTools;                                  // the same three calls as JSON Schema for a model API
```

**Changes.** Every action reports what it changed, as the state a person would see move: a value,
a checked box, an expanded panel, a selection, focus, and nodes that came onto the page or left it.
The comparison walks the same described tree the snapshot does, so "changed" means "a screen reader
would now say something different", not "an attribute moved".

**Memory.** A component that leaves the page — a field in a tab that closed — is described with
`offPage: true` and the state it had, as memory rather than a handle: acting on it answers
`off-page`. The last twenty are kept, and `resetAgentRefs()` forgets them.

A node carries the kit component behind it and the api methods it offers (`component: "slider"`,
`actions: ["setValue", "focus", …]`), so a model can pick the component's own verb instead of guessing
at a click.

Actions dispatch the events a user produces — `click`, `keydown`, `input` — so the component's own
machine decides what happens; there is no second definition of "pressing". Policy lives on the markup:

| mark | effect |
|---|---|
| `data-agent-confirm="Delete account"` | the node reports `confirm`; acting on it answers `confirmation-required` until the caller passes `confirmed: true` |
| `data-agent-secret` | the value reads `[redacted]`; it never enters the outline |
| `data-agent-ignore` | the subtree is not described at all |

Hidden, `inert` and `aria-hidden` subtrees are not described; a password is never printed; a disabled
control answers `{ ok: false, reason: "disabled" }`; a ref to a node that left the document answers
`unknown-ref`; an unknown or ambiguous `target` answers `unknown-target` rather than acting on the
wrong thing.

Capabilities are declared, not assumed: `capabilities.json` lists **41 owned and 3 adapted, none
absent**, and `pnpm capabilities` loads each package and fails the build when a capability names an
export that is not there (it caught one entry claiming a `sortable` export that dnd does not have).
The three adapted ones name the package that owns them: date-fns for token formatting, the two
adapters for framework bindings, and dnd for gesture recognition.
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