# Compound panels should take React content too

Core now renders a content slot (`instance.slots.content`) and the React adapter portals children
into it, so `<DialogData><Button/></DialogData>` works. The compound families still convert their
content to description children, so `<DialogContent><Button/></DialogContent>` throws — an
inconsistency a host hits immediately after reading the guide.

## Files
- packages/react/src/compound/dialog.tsx (edit)
- packages/react/src/compound/popover.tsx (edit)
- packages/react/src/compound/tooltip.tsx (edit)
- packages/react/test/compound-overlays.test.tsx (edit: add tests)

Read packages/react/src/compound/menu.tsx (it has no slot problem — its parts are markers) and
packages/react/src/component.tsx (how the portal decides).

## What changes
Content that is **not** a marker (`DialogTitle`, `DialogDescription`, `DialogActions` and
`DialogClose`, per the current file) becomes React children passed straight to the underlying
component, which portals them into its slot. So:

- `<DialogContent>text</DialogContent>`, `{expr}`, `<p>…</p>`, `<Button>…</Button>` all render, in
  the panel, in order.
- Markers keep working: a title still renders as an `h2` with an id, and the panel's
  `aria-labelledby` still points at it — but the title now lives **inside the portalled React tree**
  instead of the description channel. Apply the id attributes as the tree renders (a ref or
  `useId`), and set `aria-labelledby`/`aria-describedby` on the panel element after each patch, as
  the file already does.
- `DialogActions` renders a `<div data-part="actions">` around its children (a real element now, so
  its children can be anything).
- `DialogClose` outside the panel stays a React button; inside the panel it must be a real React
  button too (it now can be), closing through the same `api.close()` the root already owns.
- Popover and tooltip content: same treatment (React children straight through; the popover's
  `label` prop unchanged; tooltip's text content still works as a string).

## Rules
- A marker used outside its family keeps throwing the same actionable error it does today.
- No behaviour moves out of core: dismissal, focus, positioning stay where they are.
- Keep the existing description-channel path working for hosts that pass `Child[]` (the adapter
  already distinguishes the two by shape).

## Tests
`<DialogContent>` with a kit `<Button>` renders a real button that fires its handler; with a
`<DialogTitle>` the panel has `aria-labelledby` resolving to the title's id; `DialogActions` renders
a `.row`-style container with its children; `DialogClose` inside the panel closes; popover content
with a kit component renders; tooltip with a JSX content renders; the old marker-only usage still
passes unchanged.

Verify (twice): cd /Users/milo/work/ui-next && pnpm --filter @ui-kit/react typecheck && cd
packages/react && ../../node_modules/.bin/vp test run test/compound-overlays.test.tsx --testTimeout=8000

Write ONLY the files listed. Report: files, tests, decisions, anything you could not do.