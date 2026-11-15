# ButtonGroup (and the styles it needs)

A group of buttons with one accessible name and (optionally) attached edges. The reference kit does
not ship one as a component; the ask is explicit, so make it a React-level layout primitive rather
than a core component: a group is ARIA and CSS, not behaviour.

## Files
- packages/react/src/button-group.tsx (new)
- packages/react/src/index.ts (edit: export it and its props type)
- packages/react/test/button-group.test.tsx (new, >= 8 tests)
- packages/styles/src/base.css (edit: a `[role="group"][data-attached]` rule set, grouped where the
  other layout primitives are; keep the file's conventions — attributes only, tokens only)

## API

    <ButtonGroup label="Text style" attached orientation="horizontal">
      <Button onClick={...}>Bold</Button>
      <Button onClick={...}>Italic</Button>
    </ButtonGroup>

Props: `label` (required: the group's accessible name), `orientation` ("horizontal" | "vertical",
default horizontal), `attached` (boolean, default true: edges share a border and the outer corners
are rounded), `children`, plus the usual `className`/`ref`/`data-*` passthrough. Renders
`div[role=group][aria-label][aria-orientation][data-attached]` and nothing else. It must not
intercept keyboard focus: Tab goes to each button, and the arrow keys are the host's business
(say so in the header, and why: a roving group is `toggle-group`, which has selection state).

## Tests
Renders the role, name, orientation and data attribute; children render in order; each child is
focusable (Tab order unchanged); `attached={false}` omits the data attribute; vertical sets
aria-orientation; a missing label renders an accessible name of "" (assert the attribute is absent
and document that the prop is required by type).

Write ONLY the files listed. Report: files, tests, and the styles rule you added.