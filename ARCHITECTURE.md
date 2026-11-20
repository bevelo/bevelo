# redesign/ — a new foundation, not a port

This directory is a ground-up foundation for the kit. It shares no code with
`packages/core` and is not a re-typing of ui-sdk: the layers, the contracts and
the trade-offs below are chosen for what this project needs, and each choice is
written down with the alternative it rejects.

Status: four layers done, two components built on them, 71 tests, `tsc` clean.
Nothing here is wired into `packages/*` yet — that is deliberate: a foundation
that arrives inside an existing API never gets tested on its own terms.

---

## 1. Why start over

The old kit is 13.7k lines with 28 components and no places for the things that
make a component library hard:

| what a component needs | old kit |
|---|---|
| a reason/source for every change | a `string` |
| async action lifecycle (pending, error, announcements) | nothing |
| per-part subscriptions | one store, whole-tree re-render |
| a place for "this state survives a close" | nothing |
| a way to reuse an interaction between components | copy the keydown handler |
| a component contract that is not React-shaped | `mount(el, ctx)` only |

Adding components on top of that makes each one a small bespoke program that
cannot be reused, tested without a DOM, or moved to another adapter. So the
components are not the problem to fix first — the layer under them is.

## 2. The four layers

```
signal.ts      values, derived values, effects, scopes      (no DOM)
machine.ts     interactions as states + events + context    (no DOM)
render.ts      description tree -> DOM, patched             (DOM, no state)
component.ts   props + machine + view -> an instance        (DOM, owns life)
```

Each layer is testable on its own, and each one only depends on the layers
above it. That is the whole architecture.

### 2.1 `signal.ts` — reading is the dependency declaration

```ts
const count = atom(0);                    // call to read, .set to write
const doubled = computed(() => count() * 2);
effect(() => render(doubled()));          // reruns when doubled changes
```

Decisions:

- **A signal is a function you call.** No `.value`, no proxy, no decorator. The
  read *is* the dependency, so nothing has to be kept in sync between a
  selector list and the state it names — the failure mode the old `part`
  `select()` hook has.
- **Writes are synchronous, effects run after.** A writer can never observe a
  half-applied graph.
- **Effects are batched to a microtask**, so ten writes in one handler produce
  one render. A batch flushes once.
- **A computed is lazy until first read, eager afterwards, and propagates only
  on value change.** That last part is why `count % 2` going 1 → 3 does not
  re-render: an unchanged derived value cannot dirty anything downstream.
  Rejected alternative: pure lazy computeds (cheap) — they force every consumer
  to re-run to discover nothing changed, which defeats render skipping.
- **Ownership is a scope.** `createScope()` collects effects and disposes them
  in reverse order. Components are built out of scopes, not host lifecycles, so
  the same component can run in React, in a custom element, or in a test.

### 2.2 `machine.ts` — the interaction is the specification

```ts
const m = createMachine<"idle" | "pending", Context, Events>({ ... });
m.send("press", { event, source });   // a state refuses events it does not declare
```

Decisions:

- **A state declares the events it accepts.** "You cannot submit while closed"
  becomes a fact of the graph instead of an `if` at the top of a handler, and
  `allowed()` can tell a testing kit or a docs page what is possible right now.
- **Guards see the old context and the new event** — never what the transition
  is about to assign. Otherwise a guard and its transition disagree about what
  "before" means.
- **`exit` → assign → `enter` → `effect`**, in that order, so effects can read a
  committed state and do async work. Events sent from an effect are queued:
  a machine never re-enters itself mid-commit.
- **Context is one value, replaced by `assign`.** No partial patches means no
  question about what an omitted key meant.

The gain is concrete: the button's async press — press, pending, settle,
refuse a second press — is 40 lines of graph and needs no DOM to test.
Rejected alternative: hooks (`onPress`, `onPointerDown`) plus booleans. It is
what the old kit does, and it is why "pressing while pending" had to be
defended in three places.

### 2.3 `render.ts` — a description, patched by identity

```ts
{ tag: "button", attrs: { "aria-busy": "true" }, on: { click }, children: ["Save"] }
```

Decisions:

- **Attributes are the contract.** No style objects, no class strings, no
  component references: state reaches CSS through `data-state`/`aria-*`, and a
  description can be asserted in a test without a browser.
- **Patch by identity.** Keyed children keep their DOM nodes across a reorder
  (a moved row does not lose focus); unkeyed children patch positionally.
- **Text is never HTML.** A string child becomes a text node; markup needs a
  child description. This removes the whole class of escaping bugs.
- **A root whose tag changes is an error, not a rename.** The element the
  adapter holds would silently die, so it is reported.

Rejected alternative: parts projected onto author markup (the old `PartDecl`
`view/live/on/mount`). It is right for components that augment markup and wrong
for components that own their DOM; the next section separates the two.

### 2.4 `component.ts` — props in, element out, api to drive it

```ts
const button = defineComponent({
  name: "button",
  props: { disabled: prop.boolean(false), onPress: prop.fn<...>() },
  setup({ props, machine, signal }) { return { view(), api, mount?() } },
});
const instance = button({ label: "Save" });   // .element .api .update() .dispose()
```

Decisions:

- **Props carry defaults and their own type.** `prop.choice(["a", "b"], "a")`
  is the runtime descriptor, the TypeScript union and the default in one fact.
  The host's props type is derived from it — the props type is never written
  twice, and cannot drift from the runtime schema.
- **No `part` concept in this contract.** A component that owns its DOM
  describes it. A component that augments host markup (dialog, tabs, menu) will
  be a *different layer* with its own contract — not this one bent to fit.
  Mixing the two is where half the odd shapes in UI libraries come from.
- **The instance is host-agnostic.** `{ element, api, update, dispose }` is all
  an adapter needs: React inserts the element and calls `update`; a custom
  element does the same from attributes. No lifecycle hook exists that only one
  host could call.

### 2.5 Two components, to prove the pipeline

- `components/button.ts` — a two-state machine (`idle` / `pending`), one press
  path for click/keyboard/api, native `disabled` vs `focusableWhenDisabled`,
  `aria-busy` while a returned promise runs, presses refused while pending,
  failures kept and cleared.
- `components/slider.ts` — geometry as pure functions (`snap`, `clamp`,
  `valueFromPointer`, RTL and vertical included), a `idle`/`dragging` machine,
  keyboard (arrows, Page, Home/End) and pointer drag with capture.

Both are ~250 lines including comments, and neither contains a keydown handler
that another component would have to copy: the shared parts are geometry, the
machine, or the DOM layer.

## 3. The rules this redesign holds itself to

1. **No DOM above `render.ts`.** `signal.ts` and `machine.ts` import nothing;
   `component.ts` is the only layer that owns an element.
2. **No state in `render.ts`.** It maps one description to one tree and patches
   it; it never decides anything.
3. **Every layer has tests that need nothing from the layer above.**
   `signal` and `machine` run with no DOM at all.
4. **One fact, one place.** A prop's type, its default and its runtime kind are
   the same declaration; an interaction's legality is the graph, not a guard
   duplicated per handler.
5. **Comments explain the decision, not the syntax.** If a choice has an
   alternative worth rejecting, the rejection is written next to it.

## 4. What comes next, in order

1. **`platform.ts`** — the only module that touches `document`, `window`,
   `matchMedia`, `requestAnimationFrame`: direction, viewport, scroll lock,
   layers, announcements. Every engine above it takes these as parameters, so
   the two layers with no DOM stay that way, and an SSR or test host swaps one
   object.
2. **Attaching layer** (`mount behavior onto existing markup`) — dialog, tabs,
   menu, listbox. Different contract from `defineComponent`: it declares the
   roles it needs and the caller supplies the elements.
3. **Adapters on the instance** — React (`useSyncExternalStore` + portal),
   custom element (`attributeChangedCallback` → `update`), and a test harness.
4. **Component breadth** — only after 1–3, so each new component adds a
   declaration instead of a bespoke program.
5. **Testing kit** — role/attribute assertions over descriptions (no DOM
   needed), keyboard and pointer drivers, and a "render every component in every
   state" check.

## 5. Migration

`packages/core` keeps working while this grows. A component moves when its
replacement passes the old behaviour tests plus the new contract tests; the old
implementation is deleted in the same change, not kept "for compatibility".
`apps/playground` should be re-pointed at the new packages as soon as the
adapters exist — a foundation with no consumer is just another prototype.

---

## 6. How this compares

### 6.1 To Vue's reactivity

The first layer is close to Vue on purpose: reading a value subscribes you to
it, a computed caches and re-runs only when a source changed, an effect reruns
after that. Three things differ, and each is a decision rather than a detail:

| Vue | ui-next | why |
|---|---|---|
| `ref()` / `reactive()` proxies and `.value` | `atom()` — a function you call | A read is a call, so there is no `.value` to forget and no proxy to walk; the dependency is the call site. |
| SFC compiler + virtual DOM diff | description tree patched by identity | Attributes are the contract and a description is data: it can be asserted in a test with no browser, and patching is keyed, so a moved row keeps its node. |
| `setup()` is imperative and open-ended | `setup()` returns a graph-driven view | Interaction legality lives in a machine (`idle` refuses `settle`), instead of depending on which handlers happen to be attached. |
| reactivity is the whole framework | reactivity is layer 1 of 4 | Nothing in `machine.ts` or `render.ts` knows about signals, so an interaction can be tested as a graph and a description as data. |

### 6.2 To ui-sdk

ui-sdk is a primitives-and-slots library: `definePrimitive` produces a store,
adapters bind slots, and every adapter (React, Vue, Solid, Svelte, web
components) reaches into the same slot contract. It is a large, mature system
with a foundation of ~38k lines: lists, popups, forms, drag-and-drop, text,
number, date, colour, motion, storage.

ui-next takes the product shape (core / adapters / examples / apps) and its
own foundation underneath:

| ui-sdk | ui-next | why |
|---|---|---|
| state is a store; slots subscribe through `selects`/tracked reads | state is signals; a view re-runs on exactly the signals it read | One dependency mechanism instead of two (store fanout + slot narrowing). |
| interaction lives in slot hooks (`press`, `on`, `live`, `bind`) plus guards in handlers | interaction lives in an explicit machine; hooks only translate DOM events into events | "You cannot submit while closed" is a fact of the graph, and `allowed()` can report it. |
| every component is `primitive + slots`, whether it owns its DOM or augments host markup | components that own their DOM describe it; a separate attaching layer will cover markup augmentation | Two shapes, two contracts — instead of one abstraction bending to serve both. |
| ~51 components and ~113k lines in core | 2 components, ~1.7k lines in core | This is a foundation first; components are added once the layers they need exist. |

The project layout mirrors ui-sdk deliberately — `packages/core`,
`packages/react`, `examples/`, `apps/docs-tanstack`, `apps/playground`, all in
one pnpm workspace — so that growth follows the same seams.
---

## 7. Workspace layout: where a capability lives

The layers in §2 live in `@ui-kit/core`. Everything a component needs *beneath* it —
time, drag, windowing, dates — is a package of its own:

| package | depends on | why it is not a folder in core |
|---|---|---|
| `@ui-kit/core` | nothing | the kernel: signals, machines, renderer, component runtime, components |
| `@ui-kit/motion` | nothing | time is an injected input; the package must be runnable with a fake clock |
| `@ui-kit/dnd` | nothing (DOM layer aside) | geometry and sorting are pure; a keyboard drag must be testable without a browser |
| `@ui-kit/virtual` | nothing (DOM layer aside) | range math is testable without a browser |
| `@ui-kit/date` | nothing | integer civil-date arithmetic, no DOM at all |
| `@ui-kit/react` | core | an adapter: it places an instance's element and forwards props |

The dependency arrow only ever points left: 
`react → core → (nothing)` and `components → domains`, never the reverse. A domain that
imports a component has stopped being a domain, and a 100k-line package makes
"run the tests for what I changed" impossible — which is the failure that follows
ui-sdk's single-package foundation.

what each domain replaces is in [docs/FOUNDATIONS.md](./docs/FOUNDATIONS.md).