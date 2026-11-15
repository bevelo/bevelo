# CI: one workflow that runs the real gates

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

There is no CI configuration. Add one that runs the project's own gates, and make it honest about
what is slow.

## Files
- .github/workflows/ci.yml (new): on push and pull_request; Node version from .nvmrc or 22; pnpm
  from packageManager; caches the pnpm store and the Next build cache; jobs: `verify` (pnpm verify),
  `e2e` (playwright install --with-deps chromium + pnpm test:e2e, uploading traces on failure), and
  a `docs` job building apps/docs-next; concurrency group cancelling superseded runs; timeouts.
- .github/workflows/README.md (what each job proves, expected durations, how to run the same
  commands locally, and what CI cannot check in this environment)
- package.json (root: a `ci` script matching what CI runs, so a developer can reproduce it)

## Rules
- No secrets; do not add services; the workflow must be valid YAML and every script it calls must
  exist.
- Verify the YAML parses (e.g. `node -e` with a YAML parser if one is installed, else a careful
  review and a note) and that every referenced script exists in package.json.

## Acceptance
- `node -e "..."` or a parser confirms the YAML is valid; `pnpm ci` runs locally (report its
  duration) - if the full chain is too slow, say so and split what you assert.
- Report: jobs, durations, what a developer reproduces locally.