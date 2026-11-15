# Planned tiles: forms, plus a nightly CI job

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

26 planned sink tiles remain. Their recorded blockers predate several primitives that now exist
(grid focus, spatial move, gesture recognizer, multi-container drag, reorder maths, timeline model,
autoscroll, roving engine, content slots). Before writing any new primitive, **test whether the tile
can be built by composing what exists** - most can. Only add a primitive when a demo genuinely
cannot be expressed.

Tiles are `apps/playground/src/tiles.tsx` + `apps/playground/src/styles.css`; update
`e2e/tests/playground.spec.ts` numbers if the planned count changes (numbers only).

## Group(s) for you:

- forms-passport / forms-ticket-name / forms-payment-method / forms-airlines / drag-toasts

These are form composites over Field/Input/Select/Radio/Checkbox/OtpInput/FileInput and a toast drag
tile over the toast region. Build them with what exists; a `Field` composition helper is acceptable
if it is genuinely reusable (put it in the examples' shared code or keep it inline).

## Second half: a nightly job in .github/workflows
- .github/workflows/nightly.yml: schedule (daily 03:00 UTC) + workflow_dispatch, running
  `pnpm run ci` (verify + e2e) and the docs-next build, with the same caching as ci.yml; upload the
  Playwright report always; a summary step that prints the durations.
- .github/workflows/README.md: document the nightly job and how to dispatch it.
- package.json (root): only if a script is genuinely missing.

Verify: the YAML parses (yaml parser from node_modules), `pnpm run <each script it calls>` exists, and
the tiles' build + CDP assertions. Report tiles filled and the workflow's shape.