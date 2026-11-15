# Host content slots: let React components live inside kit components

The remaining composition gap: `<Button><Icon name="download"/> Download</Button>` throws, because a
component's content is a description tree and a React element cannot be one. The same is true of
`<DialogContent>` and every other panel. The fix is the mechanism the reference kit uses under a
different name: the component renders a **slot element**, and the host's own DOM is moved into it.

## The contract (write it once, in core)

`SetupResult` gains an optional `slots: Record<string, HTMLElement | undefined>` — elements the
component rendered for host content, keyed by name. The component marks them in its view with
`data-slot="<name>"`, and fills `slots` from a `ref` in the same patch.

The instance therefore exposes `instance.slots` after the first patch. Each adapter then decides
how to fill it: React portals its children into it, the web adapter adopts its light-DOM nodes
into it. Core never learns what a React node is, which is what keeps the layer host-agnostic.

## Files
- packages/core/src/component.ts (edit: the `slots` field on the setup result and the instance)
- packages/core/src/components/{button,dialog,popover,tooltip}.ts (edit: render a slot, expose it,
  keep the existing `children` description prop working for non-slot hosts)
- packages/core/test/slots.test.ts (new, >= 8 tests)
- packages/core/test/{button,dialog,popover,tooltip}.test.ts (edit: assert the slot exists)
- packages/react/src/component.tsx (edit: portal `children` into `instance.slots.content` when the
  instance exposes one, instead of converting them to descriptions)
- packages/react/src/{button,dialog,popover,tooltip}.tsx (edit: the props type takes ReactNode)
- packages/react/test/slots.test.tsx (new, >= 8 tests)
- packages/web/src/element.ts (edit: adopt light-DOM children into the slot instead of warning)
- packages/web/test/element.test.ts (edit: assert adoption)

## Semantics to pin
- A component with a slot still accepts the description `children` prop; text and descriptions go
  in as before, and the slot is the element they land in (the component renders slot content first,
  then the host's). Decide the order and document it.
- React: if the instance has a content slot, React children are **portalled** into it, so kit
  components and plain elements both work, and their state survives re-renders. If there is no
  slot, the adapter keeps today's behaviour (convert to descriptions) so nothing regresses.
- Web: on connect, the element's light-DOM children move into the slot (the adoption the adapter
  warns about today); on disconnect they move back to the host element, so a moved element keeps
  its markup.
- The slot keeps `data-slot` so a host can style it, and the component owns no behaviour in it.

## Tests
Core: a component with a slot renders `[data-slot=content]` and exposes it on `instance.slots`;
description children still render; a component without a slot has `slots` undefined. React:
`<Button><Icon/></Button>` renders the icon inside the button; `<Button><span/> text</Button>` keeps
the element and the text; a kit `<Dialog>` whose content is a kit `<Button>` works (the button is a
real button, clickable, and its handler fires); a component without a slot still converts
descriptions. Web: light-DOM children are adopted on connect, returned on disconnect.

Write ONLY the files listed. Never edit root configs. Report: files, tests, decisions (especially
the slot/description ordering), and anything you could not do.