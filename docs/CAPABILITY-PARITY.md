# Capability parity with ui-sdk — the architecture

How ui-next covers and surpasses ui-sdk's capability surface **without porting
its machinery**. This is the synthesized design from a three-candidate
architecture arena; the candidates and the judge's verification are in the
arena artifacts, not here. What follows is the decision.

## Thesis

ui-sdk's cost is coupling: every behavior factory takes the primitive's flat
store, returns slot-wiring methods, and only works inside `createParts` — so
the same gesture is re-bound five times, once per adapter, over a
store/selects/live projection layer that exists solely to feed slots.

ui-next already owns the two things a behavior needs: **signals** for state
and **`data-*` markers** for element discovery. A reusable interaction is
therefore one object — a DOM-free core plus one `bind()` — consumed
identically by kit components (`setup`/`mount`), host markup (`attach()`),
and host-built components. Adapters need nothing new for behaviors; for
compound parts they share one contract (`data-part` + the stored
`Description`), not five binding protocols.

Four moves:

1. **The behavior seam** — `createX(options) → {state, api, bind, dispose}`.
   Committed state renders through `view()`; transient gesture facts are
   written imperatively through an `AttrSink` and never touch the patcher.
2. **`data-part` becomes a kernel contract** — part resolution, description
   access, and (for web) element adoption live in core once; each adapter
   maps the contract to its node model once; per-component part surfaces are
   generated.
3. **Agent depth from the DOM contract** — `observe` diffs the described UI
   at commit points; `history` journals `act()` results and restores through
   an opt-in component contract plus gesture symmetry; `registerAgentTools`
   bridges WebMCP.
4. **Forms participation through the component's own DOM** — controls render
   a real hidden input inside their description (SSR-serializes for free);
   bind helpers wire form semantics; web gets `formAssociated`.

## Usage (the spec)

### A host-built component on the behavior seam

```ts
import { defineComponent, prop, createSwipeActions } from "@ui-kit/core";

export const mailRow = defineComponent({
  name: "mail-row",
  props: {
    id: prop.text(),
    subject: prop.text(),
    onArchive: prop.fn<() => void>(),
  },
  setup({ props, scope }) {
    const swipe = createSwipeActions({
      onFullSwipe: () => { props.peek().onArchive?.(); return true; },
    });
    scope.add(() => swipe.dispose());
    return {
      view() {
        const p = props();
        const open = swipe.state.open();
        return {
          tag: "li",
          attrs: {
            "data-part": "swipe-row",
            "data-value": p.id,
            "data-swipe-open": open?.key === p.id ? open.side : undefined,
          },
          children: [
            { tag: "div", attrs: { "data-part": "swipe-actions" }, children: ["Archive"] },
            { tag: "div", attrs: { "data-part": "swipe-content" }, children: [p.subject] },
          ],
        };
      },
      mount: (element) => swipe.bind(element),
      api: { open: (side) => swipe.api.open(props.peek().id, side) },
    };
  },
});
```

The same `swipe` object works inside kit components, inside `attach()` on
host markup, and in tests — one implementation, three front doors.

### Compound parts in Vue (identical shape in Svelte/Solid)

```vue
<script setup>
import { ListboxRoot, ListboxTrigger, ListboxOption, ListboxPanel }
  from "@ui-kit/vue/listbox-parts";
</script>
<template>
  <ListboxRoot :items="plans" :model-value="plan" @update:model-value="plan = $event">
    <ListboxTrigger>{{ plan ?? "Choose" }}</ListboxTrigger>
    <ListboxPanel>
      <ListboxOption v-for="(p, i) in plans" :key="p.value" :index="i"
                     :match="{ 'data-value': p.value }">{{ p.label }}</ListboxOption>
    </ListboxPanel>
  </ListboxRoot>
</template>
```

### The agent

```ts
import { act, observe, createHistory, registerAgentTools } from "@ui-kit/core";

const stop = observe((changes, meta) => track(changes, meta.source));
const history = createHistory({ within: () => panel });
await act([{ kind: "click", target: "Archive" }, { kind: "type", target: "Search", text: "inv" }]);
await history.undo();   // restores what it can, reports what it could not
registerAgentTools([{ name: "archive_thread" }]);
```

## 1. The behavior seam

Every interaction capability is one factory:

```ts
interface Behavior<State, Api> {
  readonly state: State;                    // ReadonlySignals — view() reads them like props
  readonly api: Api;                        // imperative verbs (api methods, agent invoke)
  bind(scope: Element | Document, options?: BindOptions): Cleanup;
  dispose(): void;
}
export function createSwipeActions(options?: SwipeActionsOptions): SwipeActions;
```

**Invariants**

1. `createX` never touches the DOM — it runs inside `setup()` during
   `describe()` (SSR) and inside `create()`. Signals, atoms, machines only.
2. `bind()` is the only DOM half. It resolves parts **lazily by selector
   per gesture** (`[data-part="swipe-row"]` default; `data-<role>` on the
   attach path), installs listeners, returns cleanup. Safe on detached trees
   (parts mode) and host markup (attach). No MutationObserver, no per-row
   pre-binding — zero cost for parts never touched.
3. **Committed state renders; transient state binds.** `view()` renders
   committed state (`data-swipe-open`) so SSR markup is correct and every
   patch agrees. `bind()` writes gesture-transient facts (`--swipe-x`,
   `data-swipe-dragging`) directly through an `AttrSink` — never through
   `view()`, never per-frame through the patcher. A transient attr is never
   declared in the description, which is the one rule keeping the two
   writers from fighting (`applyAttrs` only manages declared attrs).
4. **Time, direction, announcements are inputs.** `clock`, `rtl` reader,
   `announce` are options with platform defaults; tests pass a fake clock;
   RTL resolves per element via `isRtl()` (`:dir(rtl)` → `[dir=rtl]`).
5. **One attr sink.**

   ```ts
   interface AttrSink {
     set(element: Element, name: string, value: string | undefined): void;
     restore?(): void;   // attach path calls this from bind cleanup
   }
   ```

   Default is direct `setAttribute` (component path — the instance owns its
   DOM). `attach()` passes `restoringAttrs()`, which remembers each element's
   previous value per attribute and puts it back (~25 lines in
   `attaching.ts`, shared by every attachable).

6. **Pure decisions, DOM binders** (graft from candidate 2). Each domain
   keeps the house split: `foundation/<domain>/<name>.ts` is DOM-free
   (geometry, thresholds, transitions — unit-tested with plain values and a
   fake clock); the DOM half lives in `core/src/interactions/<name>.ts` or
   the domain's `dom.ts`. Pointer work routes through `@ui-kit/runtime`'s
   `createPointerTracker` (coalesced events, velocity, capture) — core
   already depends on it.

7. **The draft mechanism** (`src/draft.ts`, ~120 lines, kernel): every
   gesture needs "live value while gesturing, committed on release, cancel
   restores, controlled-value lag doesn't flicker". `createDraft<T>` owns
   it once: `begin/move/end/cancel` + a `settle` rule for when the host
   writes a new committed value mid-gesture.

### The attachable shell

Each host-markup-reachable behavior exports an `Attachable` beside its
factory; a new `attachable()` helper in `attaching.ts` makes each ~15 lines:

```ts
export const attachedSwipeRow = attachable({
  create: (props) => createSwipeActions({ onFullSwipe: props.onFullSwipe as never }),
  bind: (root, swipe) => swipe.bind(root, {
    parts: { row: "[data-swipe-row]", content: "[data-swipe-content]", actions: "[data-swipe-actions]" },
    attrs: restoringAttrs(),
  }),
  api: (_root, swipe) => swipe.api,
});
```

## 2. Compound parts — `data-part` as kernel contract

`render.ts` already stores the full `Description` on every element it
creates (private `Symbol("ui-kit.desc.description")`); React's `primitive.tsx`
reaches it through a fragile symbol-description string match. The fix is to
formalize the contract — a part needs exactly four things (tag, attrs,
listeners, fallback children) and the description has all four.

New kernel module `core/src/parts.ts`:

```ts
export interface PartQuery {
  readonly name: string;                       // "trigger", "option", "thumb"
  readonly index?: number;                     // nth match, document order
  readonly scope?: string;                     // restrict inside data-part=<scope>
  readonly match?: Readonly<Record<string, string>>; // {"data-value":"pro"}
}
export function partElements(root, query: string | PartQuery): Element[];
export function partElement(root, query: string | PartQuery): Element | undefined;
export function descriptionOf(element: Element): Description | undefined;  // undefined on host markup
export function watchParts(root: Element, listener: () => void): Cleanup;  // onPatch + scoped MutationObserver
```

`render.ts` additions: `onPatch(listener)` — fired after every
`updateDom`/`create` patch (the `PatchReport` `update()` already returns and
`component.ts` discards is the seam); `borrowDescription(host, description)`
— applies a description's contract to an element the renderer did not create
(attrs + listeners + cleanup; never children, never refs).

`platform.ts` addition: `portalOwnerOf(node)` so `partElements` attributes
portalled parts to their owner subtree — two instances of one overlay cannot
read each other.

**Per adapter, once each** (not per component):

- **React** — exists (`primitive.tsx`). Refactor internals onto the new
  accessors; no API change.
- **Vue/Svelte/Solid** — one ~300–500 LOC part runtime per adapter +
  `useParts()`/`createParts`-style composition root; maps description →
  framework props/events/children-fallback. `generate-parts.mjs` (which
  already scans `data-part` literals) emits the per-component `{Root, Part…}`
  surfaces for all adapters from one TARGETS table; `check:parts` keeps them
  honest.
- **Web** — inverts the mechanism: light-DOM `[data-part]` elements are
  **adopted into** the instance tree at create time (`adoptParts(host)` +
  `withAdoptions` claims, ~80 lines in render.ts). Host markup keeps its
  children; kit attrs/listeners land on it; disconnect returns it to light
  DOM. No per-component web parts files — adoption is runtime-generic.
  *Risk: no in-repo precedent — prototype before committing.*

**The known boundary** (stated once): parts borrow the *declarative*
contract — `view()`'s attrs and `on:` listeners. Gesture-live attrs
(`--swipe-x`) stay instance-side; a host owning a swipe-content part owns
its transform. A `live` attr channel in Description is deliberately not v1.

**Delivery tactic** (from candidate 3): stage it — attachable interactions
first (they need only `data-<role>` markers, already working), the
`partBinding`/adoption layer second.

## 3. Agent runtime

### `observe()` — the change feed

```ts
export function observe(
  listener: (changes: readonly ObserveChange[], meta: { source: InputModality }) => void,
  options?: { readonly within?: Element | Document; readonly live?: boolean },
): Cleanup;
```

Cheaper than ui-sdk's registry and wider: it diffs the **described UI**
(roles, names, values, states — the same fields `snapshot()` emits), so kit
components *and* host markup are covered uniformly. Commit detection has
exactly two sources, both existing seams:

1. `render.ts`'s `onPatch` — every component re-render (zero cost when no
   observer is subscribed).
2. A `MutationObserver` scoped to `within`, installed only while `observe()`
   is live, for host markup the kit didn't render.

Fingerprints are `Map<Element, role+name+value+states>`; diffs reuse
`AgentChange`'s vocabulary plus `added`/`removed`/`focus`. Because drafts
never reach `view()`, a drag is **one entry at commit** — the settling
semantics ui-sdk builds with commits/started registries, free here.
`source` comes from the platform modality tracker (§5): `"virtual"`/
`"programmatic"` when `isTrusted` is false.

### `createHistory()` — undo of agent actions

Not ui-sdk's per-instance snapshot registry. `act()` already computes
`result.changes` with `from`/`to`; when ≥1 history exists (a module counter
— one integer check per `act`, zero otherwise) `act` publishes
`{action, result, at, source}` to a journal bus each history filters by
`within`. The change list *is* the record.

Undo of an entry, in order:

1. Per change (reverse): resolve ref→element→`AgentComponentInfo.agent`.
   If the component opted into the contract, translate the change kind to a
   state patch and call `restore(patch)` inside `batch()`; unrestoreable keys
   are reported.
2. Gesture-inverse table for components without the contract: click on a
   checkable toggles back; a click that changed `selected` re-clicks the
   `from` side; `type`/`press`/`invoke` report `skipped` unless covered.
3. Entries restoring nothing stay journaled (`undoable:false`);
   `undo()` walks to the newest undoable entry.

```ts
export interface AgentContract {
  /** Semantic state for observe/history. Keys use the AgentChange vocabulary. */
  state(): Record<string, unknown>;
  /** Restore keys from a prior state() snapshot; returns keys it could not set. */
  restore(patch: Record<string, unknown>): readonly string[];
}
// AgentComponentInfo.agent?: AgentContract — opt-in, ~15 lines/component,
// 85 components migrate independently. SetupResult.agent forwards it.
```

Honest-unrestorable reporting (graft from candidate 2): what cannot be
restored is named, never silently dropped. `seek(n)`/`undoSource(source)`/
`subscribe`/`clear` round out the surface. Secret entries record
`"[redacted]"` and are never restored.

### `registerAgentTools(tools)`

Merges host tool schemas into the surface `agentTools` already describes,
and registers them with `navigator.modelContext` (WebMCP) when present —
feature-detected, no-op in jsdom. ~40 lines; the agent surface stays the
single description of "what an agent can do".

### Snapshot enrichment (no contract needed) — landed

`AgentNode` carries DOM-derivable conveniences, rolled up during the one
snapshot walk rather than re-scanned per node: `items` flattens
option/menuitem/radio/tab/row descendants (capped at 50), `buttons` lists
button descendants the same way, `pending` marks a node whose subtree holds
an `aria-busy` element (self-busy stays on `states.busy`), `error` is the
`aria-errormessage` target or first `role=alert` text below, and `row` is
the nearest row-like ancestor's text so a control inside a member's row says
whose it is. `radiogroup` joined `DESCRIBED_ROLES` — the radio group was
silently degrading to a plain `group`.

## 4. Forms participation — through the component's own DOM

ui-sdk syncs hidden inputs (React/Vue) and `ElementInternals` (web). ui-next's
answer fits its architecture better: **the component renders a real input
inside its own description** — it serializes in SSR markup, lives in the
component's DOM (no portal/adapter plumbing), and every adapter gets it free
(`switch.ts` already hand-rolls exactly this).

- `foundation/forms/participate.ts` (pure): `FormValue`, `formValueString`,
  `validityFlags`, participate options (name/value/checked/disabled/required/
  validity/onReset).
- `foundation/forms/dom.ts` (or `interactions/forms.ts`): `bindHiddenInput`
  (checkable controls — real checkbox mirrors checked/indeterminate, native
  label activation and `:checked` work), `bindValueInput` (value controls —
  real input so `required` validates and autofill works), `bindInternals`
  (same policy over `ElementInternals.setFormValue`/`setValidity` for web's
  `static formAssociated` elements — generated per participating component,
  like `bindings`/`events` tables today).
- Components opt in by rendering the input in `view()` + one `mount()`
  binder; incremental, no flag day.

## 5. Platform extras

- `foundation/platform/input.ts` + `dom.ts`: `trackInput()` — one
  capture-phase listener pair per document (lazy, shared) classifying
  modality: keyboard / pointer(kind) / touch / virtual / programmatic.
  **Reconciles with the existing `InputModality` in
  `focus-visible.ts` — extend it, do not invent a fourth vocabulary.**
  `observe` reads it for `source`; behaviors read it for hover-vs-touch.
- `bindKeyboardInset(el)` — **landed**: `coveredBottom` (already pure)
  through `bindViewportMetrics` writes `--keyboard-inset` on bind and on
  every metrics change, restores the element's own value on release. The
  focused-editable heuristic was dropped: `coveredBottom` is already the
  honest number (visual-viewport coverage), and guessing *why* it shrank
  would be a second, wronger signal.
- `onScrollbar`/`pressedScrollbar` — **skipped**: the canvas scrollbar
  overlay already decomposed into pure layout (`experiments/canvas/
  support/scrollbar.ts`) + host component; no second consumer exists, and
  the seam rule says no speculative factories.
- `isRtl`/`physicalSide` — **resolved**: `isRtl` is already a shared,
  root-exported helper (`interactions/shared.ts`); `physicalSide` was not
  promoted because `foundation/popups` deliberately keeps placement
  physical ("start" is the left edge whatever the direction) — a logical
  resolver would fight that decision, not serve it.
- `foundation/undo.ts`: `createUndoStack<T>` — generic state history
  (grouped edits, injected clock, limit) for *component-level* undo
  (canvas documents, form drafts). Deliberately separate from agent
  `createHistory` (which undoes *actions*).

## 6. The missing behaviors — mapped

Each is `createX` in `foundation/<domain>/` (pure) + binder in
`interactions/` or the domain's `dom.ts`, with an `attachedX` shell where
host markup is a real use case:

| ui-sdk capability | ui-next shape |
|---|---|
| `createSwipeActions` | `createSwipeActions` + `bind` + `attachedSwipeRow` (§Usage) |
| `createSpans` | **decomposed**: `stackSpans`/`spanAt`/`moveSpan` pure layout math + `createMove` drag + dnd — no bespoke behavior factory |
| `bindHold`/`bindRepeat` | `createRepeat` — one press session per bound element, `foundation/repeat.ts` holds the pure schedule (delay/interval/accelerate/minInterval), `click` gated on `detail === 0`; landed on `number-input` steppers |
| `createArea` | `createArea` — 2-D value pad; color-picker's `saturationValueFromPoint` migrates onto it |
| `createMove` | `createMove` — free 2-D drag, draft `--move-dx/dy`, multi-select via host `selected()`; distinct from dnd (position vs order) |
| `createPreview` | `createPreview<T>` — candidate-vs-committed state (~50 lines); scrub gestures compose `createMove`/`createArea` |
| `createCellRange` | `createCellRange` — index-based rectangle over `data-row`/`data-col` cells, TSV codec, `reveal` for virtualized grids; composes `engines/grid` for focus, owns only the selection rect |
| `createLasso` | `createLasso` — `marquee.ts` geometry + `items()` rect provider called once per gesture (perf contract: no per-frame DOM reads) |
| `undo-stack` | `createUndoStack<T>` (§5) |
| `createSelection`/`listbox-range`/`selection-model` | already covered by `foundation/lists/selection.ts` — verify, don't rebuild |
| `form`/`form-internals` | §4 |
| `bindViewport`/`trackKeyboard`/`pressedScrollbar` | §5 |
| devtools hook, shadow-root `moves`, APG suite expansion | **descoped** — separate decisions, not capability gaps; consumer skill landed (§10) |

## 7. Boundaries

- **SSR**: `createX`/`describe()` never touch DOM; `bind` runs only in
  `mount()`/`attach()`/adapter connect; `observe`/`history`/`trackInput`
  install listeners lazily on first use — importing core on a server
  installs nothing.
- **RTL**: no provider — `isRtl(element)` per element at bind time;
  swipe `start`/`end`, arrow directions, `physicalSide` resolve through it.
- **jsdom**: injected clocks everywhere; pointer events degrade gracefully;
  `visualViewport` absent → keyboard inset `stable:false`; `ElementInternals`
  guarded by `attachInternals` presence.
- **Purity**: `foundation/*` non-dom files name no DOM globals;
  `interactions/*`/`dom.ts` are the only DOM files per domain;
  `check-purity` keeps enforcing.
- **Performance**: gesture writes are custom-property sets through
  microtask-batched signal effects — never per-frame DOM reads, never a
  `view()` run; part/`items()` providers called at gesture boundaries;
  `observe` fingerprints only described nodes in scope at commit;
  `history`'s journal check is one integer compare per `act`; unused
  behaviors install zero listeners.
- **Coupling**: behaviors depend on signals + `AttrSink` + part selectors —
  not on component internals, not on a store, not on slots. A new behavior
  is one factory + (usually) one `attachedX`; a new adapter part surface is
  generated.

## 8. Migration — no flag day

Components adopt behaviors one at a time: `color-picker`'s saturation pad
→ `createArea`; `switch`'s hidden input → `bindHiddenInput`; list rows →
`createSwipeActions`. Each adoption deletes the hand-rolled version in the
same change (the repo's own migration rule). The 85 components' `agent`
contract opts in incrementally — exact undo grows per component, gesture
symmetry covers the rest honestly.

## 9. Risks carried from the arena (resolve in implementation, not design)

1. **Web part adoption** (light-DOM `[data-part]` into instance tree across
   custom-element boundaries) has no in-repo precedent — prototype first.
2. **AttrSink vs `view()` stomping** — the committed/transient split needs
   a test proving a patch cannot erase a gesture write, not just a comment.
3. **`bind(scope)` semantics** — component element vs attach root resolve
   parts by the same selectors but different defaults (`data-part` vs
   `data-<role>`); define the options shape once.
4. **`instance.description` vs `descriptionOf`** — this design picks
   `descriptionOf(element)` + `watchParts` (formalizes the existing symbol,
   less new surface); revisit a reactive signal only if an adapter proves
   it needs one.
5. **`InputModality` reconciliation** — extend `focus-visible.ts`'s
   existing vocabulary; do not add a fourth.

## What this buys over ui-sdk

| ui-sdk | ui-next (this design) |
|---|---|
| primitive store + slots + selects + live + bound-keys projection | signals + `view()` — the projection already exists |
| 5 hand-maintained adapter binding layers (~14–22k LOC each) | thin instance adapters + one generated parts surface per framework + runtime-generic web adoption |
| behavior factories only usable inside primitives | `createX` usable from components, `attach()`, tests, plain script — same object |
| per-instance observe registry | DOM-level observe covering kit *and* host markup |
| per-component snapshot history | act() journal + opt-in `AgentContract` + gesture symmetry, honest about gaps |
| hidden-input/ElementInternals plumbing per adapter | one real input inside the component's own description — SSR and all adapters free |
| ~126 behavior examples + consumer skill | consumer skill shipped (`packages/core/skills/ui-kit`); behaviour demos in `examples/experiments/behaviors/` — a curated set, not a ported corpus |

## Implementation status

Landed (kernel seam + first behaviour, no flag day):

- `parts.ts` — `partElements`/`partElement`/`descriptionOf`/`watchParts`;
  `render.ts` gained `onPatch` and the `DESCRIPTION` accessor.
- `draft.ts` — `createDraft` (begin/move/end/cancel + controlled settle).
- `attaching.ts` — `AttrSink`, `restoringAttrs`, `attachable()`.
- `foundation/direct-manipulation/swipe.ts` — the pure decisions.
- `interactions/` — `createSwipeActions`/`bindSwipeActions`/
  `attachedSwipeRow`, `directAttrs`/`isRtl`/`queryParts`.
- Subpaths `./parts`, `./draft`, `./interactions`; capabilities
  `core.parts`, `core.interactions`.

Deviation recorded: the swipe binder uses its own delegated pointer
session rather than `@ui-kit/runtime`'s `createPointerTracker` — the
tracker's press/activation model did not fit a row gesture that must
survive pointer capture loss and scroll takeover; revisit if a second
interaction needs the same session shape. The §9 risks stand: AttrSink
vs-view proof (partially covered by swipe cleanup tests), `bind(scope)`
defaults. `InputModality` gained `trackInputModality` (isTrusted-gated,
for agent observe metadata).

First adoption landed: `item` gained `actionsStart`/`actionsEnd`/
`onFullSwipe`. With either tray non-empty the view wraps its regions in
`[data-part="swipe-row"] > [swipe-actions?] + [swipe-content] +
[swipe-actions?]` and `mount()` binds `createSwipeActions` through an
effect that follows the props — actions appearing or leaving on update
bind and release the gesture without a remount. Real use already paid
the seam back twice: the binder gained `--swipe-rest` (the committed
offset the content's transform falls back to, so an open row survives
the content element being patched) and the keyboard path now refuses a
side with no tray. `base.css` styles the structure (`touch-action:
pan-y`, drag-time transition off, state backgrounds moved onto the
frame); `item-parts.tsx` regenerated, so React hosts reach the trays as
`Item.SwipeActions` etc.

Second adoption landed: `createArea` proves the seam generalizes past
one gesture family. `foundation/direct-manipulation/area.ts` holds the
pure `areaPoint` normalisation; `interactions/area.ts` is the factory —
`createArea<T>({ map, change, disabled? })` returns `{ state.dragging,
press, bind, dispose }`. `press(event, pad)` drives a single pad
imperatively (color-picker's composed part components own no single
delegation scope); `bind(scope, { pad, attrs? })` delegates
`pointerdown` through `closestPart` for host markup. Both share one
session: pointer capture where available, document-level move/up/cancel,
`data-area-dragging` as the only transient fact, `directAttrs` default
sink. `color-picker` now builds `squarePad`/`huePad` in `setup()` and
its declarative `pointerdown` handlers call `press()` — the old inline
`commit` math is gone, the pad measures itself per press, and a
cancelled drag keeps the last committed colour. `shared.ts` gained
`closestPart` (nearest ancestor-or-self match bounded by scope), which
the swipe binder now uses too.

Cross-framework composition surfaces landed: `bindPartProjection` in
`render.ts` projects a resolved part `Description` onto a host-owned
element — contract attributes and listeners, diffed per patch, listener
identity preserved across syncs, host values restored on dispose, and a
resolver that later returns `undefined` withdraws the projection. Each
adapter now has the same surface the React `*-parts.tsx` files provide:

- **Solid** — `createSolidPartsRoot`/`createSolidPart` in
  `packages/solid/src/parts.tsx`: one context per component (the factory
  is not needed as a key; a generated `XContext` is), host keeps tag +
  children, schema props snapshot into the instance, JSX `children` are
  markup and never the component's own `children` prop — the contract
  the React surface already keeps. `generate-parts.mjs` emits 70
  `*-parts.tsx` files (318 exports).
- **Vue** — `createVuePartsRoot`/`createVuePart` in
  `packages/vue/src/parts.ts`: the factory itself is the injection key,
  `inheritAttrs: false` keeps schema props out of `attrs`, vnode `ref`
  callbacks own bind/unbind so a tag change re-projects. 70 generated
  `*-parts.ts` files.
- **Svelte** — no codegen: `PartsRoot`/`PartsPart` generic components in
  `packages/svelte/src/`. The host passes `factory` to both; context is
  `setContext(factory, instance)`. Verified that Svelte 5 context flows
  through the `children` snippet, so parts compose as normal child
  components. `rest` props are split against the schema before spreading
  so schema props never leak as DOM attributes.
- **Web** — still open (the light-DOM adoption prototype, §9 risk 1).

`check:parts` now verifies all three generated surfaces; `closestPart`
was promoted to the root entry alongside the interactions exports.

Forms participation, first slice: `foundation/forms/submit.ts` exports
`formValueCarrier` — the shared policy for the hidden companion input a
control renders so a native form submission reads the state the component
shows. One shape for every carrier: gated on `name` (unnamed submits
nothing, so no element), hidden from the accessibility tree and tab order,
`type` picks the semantics (`"checkbox"` submits checked state, `"hidden"`
submits `value` unconditionally), `data-form-value` marks what a form will
submit. `switch` and `number-input` migrated off their hand-rolled inputs,
then `slider`, `rating` and `otp-input` joined as hidden carriers and
`radio` as one hidden radio per item (`"radio"` submits checked state
like `"checkbox"` does); `checkbox` stays out — its input is the
control, not a carrier.
`ElementInternals`/form-associated custom elements remain open and belong
with the web-adoption work.

Web light-DOM part adoption landed as a prototype — and it paid for itself
immediately. `packages/web/src/parts.ts` scans the custom element's direct
children for `[data-part]` on connect: each marked element moves to its kit
part's position, the kit element is concealed with `hidden` (base.css's
`!important` rule wins over component display values, and no description
declares it so the patcher never touches it), and `bindPartProjection`
carries the contract live. On disconnect the projection restores the host
element's own values, concealment lifts, and the element comes home.

The prototype exposed a real kernel bug the design had flagged as risk:
**foreign nodes inside a reconciled parent corrupt positional patching**.
A host element inserted beside a described sibling shifted
`patchChildren`'s DOM cursor, so the patcher claimed the host node as the
part's slot and patched the wrong element. The fix is a renderer contract,
not an adapter workaround: `FOREIGN_NODE` (`data-ui-kit-foreign`) marks
nodes the renderer did not create; `patchChildren` filters them out of the
slot cursor and `patchNode` resolves insert positions through
`kitChildAt`, which counts only non-foreign children. Content-slot adopted
children never hit this because they live under leaf descriptions; part
adoption is the first feature that puts foreign nodes beside described
siblings. Core suite 4260/4260, web 81/81.

Agent runtime depth landed, all three pieces of §3:

- **`observe(listener, { within })`** — the live change feed. It reuses the
  exact fingerprint/diff `act` already computes (`fingerprint` +
  `diffStates` + `focusedRef`), so "changed" means "a screen reader would
  say something different" for kit components and host markup alike. Two
  commit sources: the renderer's `onPatch` for kit DOM, and a
  `MutationObserver` + `input`/`change`/`focusin`/`focusout` listeners for
  host markup (property writes like an input's `value` never reach a
  MutationObserver — the events cover them). Everything batches into one
  microtask scan, so a twenty-frame gesture reports once at commit.
  Subscribing is a silent baseline. `meta.source` is `"programmatic"`
  when `agentActionDepth > 0` (act wraps its run in the counter) and the
  `trackInputModality` current otherwise — untrusted synthetic events
  cannot pose as a person.
- **`createHistory({ within })`** — the journal. `actOne` publishes each
  step to a module-level sink set; with zero histories the check is one
  `Set.size` read, so acting stays free. `undo()` walks to the newest
  undoable entry and re-issues inverse gestures in reverse order: a
  click toggles a checkable back (guarded by `state-moved` — if the
  state drifted since the action, the inverse is skipped rather than
  applied blindly), and a host-owned native field gets its `from` value
  back through the native setter + `input` event. Kit-component values
  are honestly `skipped` until the `AgentContract` opt-in lands — writing
  `.value` on kit DOM would be a lie the next render erases.
  `subscribe`/`clear`/`dispose` round it out; `within` filters entries
  by whether their changes or targets resolve inside the scope.
- **`registerAgentTools(tools)` + `agentToolSurface()`** — host tool
  schemas merge into the surface the kit's `agentTools` already
  describes, and register with `navigator.modelContext` (WebMCP) where
  the browser offers it — feature-detected, best-effort, no-op in jsdom.

`AgentContract` landed after all: `SetupResult.agent` carries
`{ state, restore }` — the value as the snapshot reports it, and the
component's own change path back (`onChange` included, so a controlled
host's veto is honoured the same way it honours a person). The journal's
`isRestorable` counts a contract as undoable, `undoEntry` runs the same
drift check (`state-moved`), and `restore` answering false reports
`restore-failed` rather than claiming a write that did not land.
`slider`, `rating` and `number-input` are the adopters (uncontrolled
machine write and controlled `onChange` round-trip both tested per
component). Two subtleties the contracts had to honour: observation
records `aria-valuetext` ahead of `aria-valuenow`, so `rating.state()`
speaks `"1 of 5"` and parses it back with `parseFloat`; and
`number-input.state()` returns `displayText()` — the same string the
input renders — because `valueOf` prefers a real input's DOM value over
its ARIA number. Deliberately skipped: `radio`/`switch`/`checkbox`
undo through `CLICK_INVERSE` already, and segmented or multi-valued
components (`otp-input`, `time-input`, `select`, `token-input`) have no
single honest string to restore. Still not built: `seek(n)`/`undoSource`.

`test/agent-runtime.test.ts` covers all three (9 tests): silent baseline,
programmatic vs modality source, host-markup detection, `within` scoping,
cleanup, journal/undo round-trips on real components, host-value restore,
kit-value honest skip, dispose, and tool merging. Core suite 4269/4269.


Third behaviour adoption: `createRepeat` — press-and-hold stepping. The
design question it answered is *who owns the trailing click*: a pointer
press ticks once on `pointerdown`, repeats on a `setTimeout` chain
(`foundation/repeat.ts` holds the pure schedule — `delay`, `interval`,
`accelerate`, `minInterval`, Node-testable), and the `click` the press
produces on release must not step again. The click handler gates on
`event.detail === 0`, which is the standard keyboard/programmatic
marker — pointer clicks carry detail >= 1 and are the repeat's job.
`bind(element)` attaches directly (a repeat button *is* the target; no
delegation scope exists to resolve), `tick(element)` receives the bound
element so one factory serves a stepper pair, two fingers on two buttons
hold independently, and `contextmenu` is suppressed only while held.
Transient fact is `data-repeat-holding` through the `AttrSink`; window
`blur` ends a hold so a backgrounded tab cannot tick. `number-input`'s
increment/decrement buttons are the first host: `mount()` binds both,
`stepBy` re-reads props per tick so a mid-hold `disabled` flip is a
no-op, and keyboard stepping (arrows, clicks) is untouched.
`test/repeat.test.ts` covers the clock, session lifecycle, guards,
multi-element holds, sink restore and dispose; `number-input.test.ts`
gained hold/no-double-step/disabled-mid-hold cases.

Fourth and fifth behaviour landings — `createMove` and `createPreview` —
prove the seam carries both halves of a scrub: the gesture and the state
it proposes. `interactions/move.ts` is free 2-D drag for *position* (where
`@ui-kit/dnd` owns *order*): during the gesture the bound element (or every
element `targets()` returns, for a multi-select the host composes) carries
`--move-dx`/`--move-dy` written straight to `style` — custom properties are
not attributes, so they never reach the patcher and `view()` never sees
them; `move` sees every constrained delta for hosts previewing elsewhere;
`commit` fires once on release with the total. Constraints come from
`foundation/direct-manipulation/drag` (`dragDelta`/`dragPoint`: axis lock,
grid, aspect) read per move through a `constraints()` resolver, so Shift
depresses mid-drag without rebinding. Pointer capture where available,
document-level move/up/cancel, cancel commits nothing. `preview.ts` is the
companion state object, deliberately DOM-free and ~50 lines: `candidate`
is `undefined` at rest (render `committed`), `begin`/`move`/`commit`/
`cancel` are the whole API, `commit` returns the value rather than writing
it so the host decides merge/clamp/reject. Scrub gestures compose the two:
the gesture calls `preview.move`, release calls `preview.commit` — the
cancel-restores-exactly bug class has one home now. `test/move.test.ts` +
`test/preview.test.ts` cover deltas, constraints, cancel, commit-once and
the candidate lifecycle.

Sixth and seventh — `createCellRange` and `createLasso` — are the
selection pair, and they split the work the way the design intends:
`foundation/cells.ts` owns the rectangle maths (`cellBounds` over
`data-row`/`data-col` lookups, `cellsToText`/`textToCells` TSV codec —
reused, not rebuilt), `interactions/cell-range.ts` owns only the gesture:
press-drag-release over a scope, cells resolved lazily inside each gesture
so virtualized rows need no re-bind, Shift extends from the anchor,
`clear()` drops state *and* the `data-cell-range` marker, `reveal` is the
host hook for scrolling a range into view. `interactions/lasso.ts` is the
freeform sibling on `foundation/selection/marquee.ts` geometry: `items()`
returns rects **once per gesture at the press** — the perf contract is no
per-frame DOM reads — `mode: "touch"|"contain"` picks overlap vs enclosure,
`base()` ids survive a Shift-drag per `idsInMarquee`, `ignore` keeps
presses on items/handles/inputs from starting a lasso. Both take an
`AttrSink` so `attach()` restores host attributes on dispose. `test/
cell-range.test.ts` + `test/lasso.test.ts` cover reversed ranges, live vs
release selection, clear/marker cleanup and the clipboard codec.

`createUndoStack<T>` (`foundation/undo.ts`) lands §5's component-level
history — deliberately not `createHistory`: the agent journal undoes
*actions against rendered UI*, this stores *generic state* for documents
and drafts. Bounded by `limit`, grouped consecutive records collapse within
an injected `groupWindow`/`now`, recording after undo discards the redo
branch, `canUndo`/`canRedo`/`clear` round it out. DOM-free, deterministic
under test clocks. `test/undo-stack.test.ts` covers grouping, limits,
branch discard and the empty-stack edges.

The consumer skill ships: `packages/core/skills/ui-kit/` (`SKILL.md` +
`references/{compose,behaviors,agent-ready,testing}.md`) with
`skills.sh.json` at the repo root pointing `npx skills add` at it. It is
written against this library's real surface — `describe()`/`view()`
components, the `{state, api, bind, dispose}` behaviour shape, `data-part`
composition, `formValueCarrier`, the `observe`/`act`/`createHistory` agent
API and `@ui-kit/testing` — not a port of ui-sdk's consumer docs, and its
rules (import from entries, state as attributes, SSR-free factories, RTL
per element) are the ones this repo actually enforces.

Behaviour demos land as a fifth experiment group: `examples/experiments/
behaviors/interactions-board.tsx` mounts `createMove` (per-tile factories
so `commit` knows its tile), `createLasso` (`items()` reading live rects
at press) and `createRepeat` (hold-to-tick stepper) on one board — the
three new factories a host would reach for first, with committed state
(positions, selection, count) living in React and gesture facts staying
in custom properties and `data-*` markers. `experiments.test.tsx` mounts
it like every other demo (31/31).

§5's last open item landed as `bindKeyboardInset` (`foundation/platform/
dom.ts`, beside `bindViewportMetrics`): the element-facing half of the
viewport story the pure layer already had. `coveredBottom(metrics)` is the
inset; the binder writes it to a custom property (`--keyboard-inset`
default, `onInset` for hosts that want the number) on bind and on every
metrics change, and restores the element's prior inline value on release —
the same no-call-on-subscribe contract `bindViewportMetrics` keeps, except
the initial write is a style, not a state update. jsdom takes the zero
path; a fake `visualViewport` drives the real numbers in
`test/foundation/platform-dom.test.ts` (4 cases). The other two §5 rows
resolved without code: scrollbar press helpers have no second consumer
(the canvas overlay already split pure layout from host paint), and
`physicalSide` stays unpromoted because popups placement is physical by
decision. `trackKeyboard` is `trackInputModality`'s keyboard arm — the
reconciliation §5 asked for, already landed.
