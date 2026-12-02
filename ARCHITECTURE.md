# Architecture

`ui-next` separates pure interaction/state logic from DOM effects and framework rendering across a strict dependency boundary.

```
@bevelo/styles / @bevelo/icons / @bevelo/runtime / @bevelo/date    (zero UI deps)
          │
@bevelo/virtual / @bevelo/dnd / @bevelo/motion / @bevelo/dom         (pure logic + live DOM bindings)
          │
@bevelo/core                                                         (kernel, primitives, bindings, agent)
          │
@bevelo/{react,vue,solid,svelte,web}                                 (thin framework adapters)
```

---

## 1. Core Kernel (`@bevelo/core`)

Every component behavior is authored once with `definePrimitive(...)`:

- **Typed `PropSchema` (`kernel/schema.ts`)**: declares runtime prop kinds (`boolean`, `string`, `number`, `list`, `value`, `callback`, `action`, `id`, `key`), defaults, coercions (`web`), controlled state keys, and event aliases (`onPress` / `onClick`, `onChange` / `onValueChange`) in a single declaration.
- **Signals, `live`, and `selects` (`signal.ts`, `primitive.ts`)**:
  - Render-tracked reads and `selects` fan-out isolate framework re-renders to the slots whose slice actually changed.
  - `live` state keys write directly to mounted DOM attributes via `bindPart` without triggering framework re-renders (e.g., slider drag thumb position, hovered/highlighted indices).
  - `asleep` / `keep()` / `release()` manage dormant initialization and StrictMode / teardown resource retention.
- **Slots & Shared DOM Bindings (`kernel/bind.ts`, `bindings/*`)**:
  - `SlotDefinition` provides pure metadata (`tag`, `role`, `attrs`, `live`, `on`, `state`, `selects`, `portal`) plus optional `bind(el, ctx)` hooks.
  - Framework-agnostic DOM mechanics (`bindings/modal-panel.ts`, `bindings/anchored-panel.ts`, `bindings/focus-layer.ts`, `bindings/menu-panel.ts`, `bindings/navigation-menu.ts`, `bindings/slider.ts`, `bindings/sortable-*.ts`, `bindings/virtual-list.ts`, `bindings/collection-behavior.ts`, `bindings/domain-behavior.ts`) compose `@bevelo/dom` (`layerRoot`, top-layer `popover="manual"` + portal fallback, focus trapping, dismissal, scroll lock, roving focus, grid focus) so no adapter duplicates DOM state machines.
- **Host-First Event Ordering**:
  - Framework adapters chain host event listeners before kit listeners; calling `event.preventDefault()` on a host handler vetoes the kit's built-in handler.
- **Pure Logic Modules (`primitives/*-logic.ts`, engines `roving`/`grid`/`positioning`)**:
  - Keep pure math and state transitions in DOM-free modules enforced by `scripts/check-purity.mjs`.

---

## 2. Five Symmetric Adapters

- `@bevelo/react`, `@bevelo/vue`, `@bevelo/solid`, `@bevelo/svelte`, `@bevelo/web`
- Adapters consume `PrimitiveInstance` + `bindPart` (and `createParts` / typed `*RootProps` derived from `PropSchema`) so attributes, ARIA roles/relations, SSR output, keyboard interactions, and overlay stacking behave identically across all five frameworks.
- Native elements support description-channel fallback (`Description` / `isDescriptionList` from `@bevelo/core`) alongside framework-native children, snippets, and slots.
- `@bevelo/web` renders strict custom elements (`packages/web/src/strict/element.ts` + `render.ts`) with longest-increasing-subsequence keyed child reordering and SSR hydration adoption (`runtime/hydration.ts`).

---

## 3. Agent Surface (`@bevelo/core/agent`)

`bindPart` automatically registers every mounted primitive host with `registerAgentComponent`, tracks kit-owned form/input elements via `registerAgentElement`, and notifies `observe()` subscribers via `notifyAgentCommit` on commits and `live` updates. `snapshot`, `query`, `act`, `observe`, `createHistory`, and `agentTools` operate uniformly over any `definePrimitive` instance without a separate compatibility renderer.

---

## 4. Verification Gates (`pnpm verify`)

1. `pnpm typecheck` — workspace-wide TypeScript check across all 20 packages and apps.
2. `pnpm test` — unit, integration, render-count, SSR, and DOM tests across `@bevelo/*`.
3. Static & architectural gates: `check:deps`, `check:purity`, `check:migration` (strict primitive boundary), `check:stability`, `check:parts`, `check:parity`, `check:exports`, `check:framework-exports`, `check:css`, `check:size`.
4. Runtime & browser gates: `check:ssr`, `check:a11y`, `check:examples`, `check:browser`, `check:reorder`, and `coverage`.
