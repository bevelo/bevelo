# React composition: React nodes into the kit's Child[] content

Context: docs/COMPONENT-BUGS.md #19. Twelve components take their content as
`readonly Child[]` (a description tree: { tag, attrs, on, children, key, ref } | string |
number | null | false). The React adapter passes props through untouched, so a host
cannot write `<Dialog>Hello</Dialog>` or put a kit <Button> inside a popover panel.

## Files
- packages/react/src/children.tsx  (new: the conversion)
- packages/react/test/children.test.tsx (new: >= 14 tests)
- packages/react/src/component.tsx  (edit: convert the `children` prop)

Write ONLY the files listed. Never edit other packages, root configs, package.json, or another agent's files.

## Design
`export function toChildren(node: React.ReactNode): Child[]` — converts React nodes to the
kit's description children:
- `string` / `number` -> themselves (as text children);
- `null`, `undefined`, `false`, `true` -> skipped;
- arrays and fragments -> flattened, recursively;
- a React element with a **string** type (`div`, `span`, `kbd`, …) ->
  `{ tag, attrs, on, children }` where props starting with `on` and holding a function
  become `on` handlers (typed via the event name), `className` becomes `class`,
  `htmlFor` becomes `for`, `style` is NOT supported (throw a clear error naming the prop),
  and `key` is passed through when present;
- a React element whose type is a **function or class** -> throw an Error whose message says
  what to do instead (render the component outside, or pass description children). A
  function component cannot be converted: the kit's components own their DOM, so an
  arbitrary React component inside them is a promise the renderer cannot keep.

`export function hasUnsupportedContent(node: React.ReactNode): string | undefined` — returns a
short reason when the node tree contains something `toChildren` refuses, so a host can check
before rendering (used in tests; exported for hosts that render user content).

In `createReactComponent`: when the factory's schema declares a prop named `children` with
kind `list`, and the host passed `children`, replace it with `toChildren(children)`. Every
other prop is forwarded unchanged, so `items`-style data props keep working.

## Tests (>= 14)
Text and number children become text; nested elements keep tag/attrs; onClick and other
handlers become `on` entries and fire when the patched DOM is clicked; className/htmlFor
mapping; style throws; function component throws with an actionable message; fragments and
arrays flatten; null/false are skipped; key passes through; a kit component (`<Button/>`)
inside `children` throws rather than rendering nothing; end-to-end: mounting a component
whose schema declares `children` passes converted children to the instance (assert the DOM),
and one that does not declare `children` keeps the raw value untouched.