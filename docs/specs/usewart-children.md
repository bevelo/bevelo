# usePart: resolve named parts, and carry the component's own content

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only the files named in your spec.

Two limits the compat suite found in the primitive layer:

1. `usePart` only knows the `root` part; a component's inner parts cannot be taken over.
2. `usePart` does not carry the component's own content, so a host must re-supply `children` that the
   component already knows (the reference's `<ConfirmButton>Save</ConfirmButton>` needs
   `{ children: "Save" }` here).

## Files (yours)
- packages/react/src/primitive.tsx
- packages/react/test/primitive.test.tsx (add tests; keep the existing 17)

## Work
- Resolve a part name by walking the instance's rendered element for `[data-part="<name>"]` (another
  agent is adding those markers to core; slider/switch/checkbox/progress/tabs/dialog/menu/select are
  the ones that will exist - code against `data-part` generically, do not hard-code a component list),
  and merge that element's translated attributes over the same way the root does. A part must be
  reactive: attribute changes on the live element re-render the host part (the state store already
  watches the root; watch the part element too).
- `usePart(name, handle, props?, render?)`: when the host passes no `children`, use the component's own
  content for that part - the description children, rendered through the adapter's existing
  description-to-React path (`describe.tsx`). Document the precedence: host children win, then the
  part's own content, then nothing.
- Keep the documented ordering guarantees and merge rules; no API removal.

## Acceptance
- Tests: a slider whose thumb the host renders itself (`usePart("thumb")`) keeps `role="slider"`, is
  draggable through the kit, and updates when the value changes; a button/switch part with no
  `children` renders the component's own label; host children win over the description; a missing part
  name fails with the existing helpful message.
- `pnpm --filter @ui-kit/react test` and typecheck twice; report the API delta.