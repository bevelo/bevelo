# Parts: same-commit updates, duplicate names, and portalled parts

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only your files. The docs dev servers are running on 5320/5321/5322 - leave them alone.

Three limits the parity doc records in the primitive layer:

1. a part's props lag a change by one commit (the instance patches in a layout effect, the observer
   re-renders before paint - but a test asserting after a synchronous rerender sees stale props);
2. a duplicate part name resolves to the first match in document order, with no way to say which one;
3. a portalled part (a dialog/menu/popover panel, which lives under the layer root, not under the
   instance element) is read from the description rather than from the live node.

## Files (yours)
- packages/react/src/primitive.tsx
- packages/react/test/primitive.test.tsx (add tests; keep the existing ones)

## Work
- (1) Make a part's rendered props follow the instance's current state in the same commit the host
  renders: subscribe before paint (the store already has a sync point - use it) and document the
  ordering. If a same-commit update is impossible without changing core, say so and instead expose the
  current value through `handle.state` plus a documented `flushSync`-style helper.
- (2) `usePart(name, handle, props?, render?, options?)` where `options` can be `{ index }` or
  `{ scope }` (a CSS selector to search within), so a host can take the second `option` or the row of a
  specific `item`. Default stays document order; a missing index fails with the same helpful error.
- (3) Resolve a portalled part by looking in the instance's layer elements (the platform keeps them
  under a layer root - find the layer that contains the panel whose `data-part` matches) and fall back
  to the description when there is no DOM. Document what identifies a layer.

## Acceptance
- Tests for each: a part follows a prop change in the same commit; `{ index: 2 }` takes the third
  option and `{ scope }` restricts the search; a dialog panel part is read from the live layer and
  follows the open state.
- `pnpm --filter @ui-kit/react test` and typecheck twice; report the API delta and anything still not
  same-commit.