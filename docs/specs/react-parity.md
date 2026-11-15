# React parity layer: parts, render prop, hooks

Goal: a host written against the reference kit's React surface gets the **same result** on ui-kit,
written in our own idiom (our instance contract, our description tree, our props), and can extend
or replace any element without the `as` description channel.

## The contract to implement (all in @ui-kit/react)

```tsx
import {
  usePrimitive, usePart, renderElement, mergeProps, mergeRefs,
  createParts, extendHandle, presentIn, readIn,
  type PartProps, type RenderProp, type Parts, type PrimitiveHandle,
} from "@ui-kit/react/primitive";
```

### `usePrimitive(factory, options)`
Creates one instance for a component factory (`@ui-kit/core`'s `defineComponent` factory, the same
object the generated `<Button>` wrapper uses) and keeps it alive:

    const handle = usePrimitive(buttonFactory, { label: "Save", disabled: false })
    handle.instance   // { element, api, update, dispose }
    handle.props      // { ref, ...attributes + listeners } to spread on the host's element
    handle.state      // a snapshot object the parts read (open, checked, pressed...)
    handle.api        // the component's imperative api

- Props update in place (`update`), the instance disposes on unmount, StrictMode double-mount safe.
- The handle must tolerate **no DOM** during SSR: return empty props and a state derived from the
  description, the way the generated wrappers render server-side today.

### `usePart(name, handle, props, render)`
The default part view: it renders the part's element (via `renderElement`) with the kit's attributes,
merging the host's `props` (`className`, `style`, `id`, `aria-*`, `data-*`, listeners) and honouring
  - `render`: a function `(partProps, state) => ReactNode` that replaces the element entirely, or
  - `children`: content, or a function of the state.

### `renderElement(tag, partProps, render, state)`
Renders `tag` with `partProps` unless `render` is given. `render` wins; the host element receives the
merged props (ARIA, listeners, ref) so behaviour keeps working with any tag.

### `PartProps<Tag, State>` and `RenderProp`
`PartProps` is what a component's props inherit: host `className`/`style`/`render`/`children` plus the
element's own attributes minus the ones the component owns. `RenderProp<TProps, TState>` is
`(props: TProps, state: TState) => ReactNode`.

### Helpers
- `mergeProps(...)` - later wins, but `className` joins, `style` merges, `ref` chains, and an
  event handler passed by the host **wraps** the kit's instead of replacing it (both run, the kit's
  first).
- `mergeRefs(...refs)` - one callback ref for several.
- `createParts(map)` - turns a name -> renderer map into a component-like set of part components
  (`parts.Root`, `parts.Trigger`, ...), preserving the merge rules above.
- `extendHandle(handle, extra)` / `presentIn` / `readIn` - composition helpers: read a parent's
  instance from context (dialogs, menus, tooltips) and expose extra api without forking the adapter.

## Rules
- No React state for kit state: the instance is the source of truth; hooks subscribe to the
  component's signals (the adapter already does this with `useSyncExternalStore`).
- Every generated wrapper keeps its current props and behaviour; `render` is additive and typed.
- `render` returns React nodes, not `Child[]`. The `as`/description channel stays as the
  framework-agnostic escape hatch and is **not** what hosts are told to use.
- Works with the other adapters: the primitive layer is React-only; core stays framework-free.

## Acceptance
- A test file that renders: (1) `<Button label="Save" onClick={fn} />`, (2) `<Button render={(p) =>
  <a {...p} href="/x" />} />` and clicks it, (3) a custom `ConfirmButton` built from
  `usePrimitive` + `usePart` that receives its own state, (4) `mergeProps` precedence for className/
  style/handler, (5) a menu with parts. Each asserts the same DOM/behaviour the generated component
  produces.