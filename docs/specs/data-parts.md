# data-part: name the parts of a component

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only the files named in your spec. Use `git status` to see who owns what.

The React primitive layer can only take over the root element, because core descriptions carry no
part names. Mark the parts of a handful of components so `usePart("thumb")` can be real.

## Files (yours)
- packages/core/src/components/{slider,switch,checkbox,progress,tabs,dialog,menu,select}.ts
- packages/core/test/parts.test.ts (new)

## What to mark
A part is an element a host may plausibly want to own, and the marker is a `data-part` attribute with
a stable lowercase name, written on the element the component already creates (no new DOM):

| component | parts |
|---|---|
| slider | `track`, `fill`, `thumb` |
| switch | `track`, `thumb` |
| checkbox | `box`, `indicator` |
| progress | `track`, `bar` |
| tabs | `list`, `tab`, `panel` |
| dialog | `panel`, `title`, `description` |
| menu | `panel`, `item` |
| select | `button`, `listbox`, `option` |

Rules: names are lowercase kebab-free single words; the marker goes on the element, not a wrapper;
the root keeps no marker (the root is the component itself); marking must not change classes, roles,
attributes or CSS; the CSS file stays untouched (selectors keep working).

## Acceptance
- `packages/core/test/parts.test.ts`: for each component, query `[data-part]` under the rendered
  element, assert the exact set of names, that each name is unique, and that the marked elements are
  the ones with the documented role (e.g. slider thumb carries `role="slider"`).
- Existing suites unchanged and green; `pnpm coverage` for core still passes.
- Report the table you implemented and any part you decided not to mark, with the reason.