# The docs must be interactive

Every example currently opens in **Static** mode, so a reader cannot interact with anything until
they find a small "Live" button. That is backwards for a component docs site: the examples are the
product.

## Files
- apps/docs/src/main.tsx — examples render **live by default**; the static markup is kept only as
  the no-JavaScript story (see below), not as the default.
- apps/docs/src/styles.css — the stage layout must not fight the component styles: one flex row,
  `align-items: flex-start`, `gap`, padding, and no rule that constrains a child's width.

## Behaviour
- Mount every example immediately (no toggle). Remove the Static/Live control from the UI.
- Keep `prerendered.json` and show it **only as a fallback**: render the example live; if an example
  fails to render (an error boundary), fall back to the prerendered markup for that id. Document
  why the file still exists (the no-JS first paint is a build artefact, not a UI mode).
- Deep links, the API anchor, search and the theme toggle keep working.
- Add a `<noscript>` line at the top of the page body? No: the app is a client SPA; say in the
  server-rendering guide that the static example markup is what a no-JS reader would see if the
  app were server-rendered, and leave it there.

## Verification (must be behavioural, not visual)
Run the built app in headless Chrome over CDP and assert: on `#checkbox`, clicking the first
checkbox toggles `aria-checked`; on `#tabs`, pressing ArrowRight moves selection; on `#slider`,
pressing ArrowUp changes `aria-valuenow`; on `#dialog`, clicking the example's open button mounts a
`[role=dialog]`; on `#menu` a trigger opens `[role=menu]`. Report the assertions and their output.

Write ONLY the files listed. Report: what changed, the CDP assertions, and anything you could not
verify.