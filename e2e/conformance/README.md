# Conformance specs

Per-component browser specs that pin how a component behaves for the person
using it: keys, focus, pointer, ARIA, forms and change reports. The specs are
UI SDK's own (https://github.com/vercel-labs/ui, Apache-2.0), kept as close to
their text as the API allows, and they run against Bevelo's React adapter.
A spec that fails here is a Bevelo bug, unless the only difference is a name.
[DIFFERENCES.md](DIFFERENCES.md) lists every change made to a spec or fixture
for a name, with the reason.

## Layout

| Path | What it holds |
| --- | --- |
| `specs/<name>.spec.ts` | The specs, plus `<name>.a11y.spec.ts` (axe and the accessibility tree), `<name>.rtl.spec.ts` (right to left) and `<name>.helpers.ts`. |
| `fixtures/<name>.ts` | The fixture's contract: the labels and dates it renders, the "Last action" text, and the URL options it reads. The specs and the fixture page both import it. |
| `fixtures.ts` | The shared test: `open(name, options)`, `tab()`, `lastAction()`, and a check that fails a test on any uncaught page error. |
| `../../apps/playground/src/conformance/<name>/react.tsx` | The fixture page, served at `/?conformance=<name>&framework=react&<options>`. |

A fixture page renders a "Before" button first and an "After" button last, so
specs can tab in and out. It reports what the component did in a
`role="status"` element named "Last action", and what its form submitted in
one named "Submitted". Page-wide options apply to every fixture: `?dir=rtl`,
`?layout=<name>` and `?container=<id>`.

## Running it

```sh
pnpm test:conformance
```

This builds the playground, serves the build on port 5420 and runs the
`conformance` project of `e2e/playwright.config.ts`. To run it against a
server you already have, such as the playground's dev server, skip the build
and name the port:

```sh
pnpm --filter @bevelo/playground exec vp dev --port 5471 --strictPort --host 127.0.0.1
E2E_PLAYGROUND_PORT=5471 E2E_SKIP_DOCS=1 pnpm exec playwright test -c e2e/playwright.config.ts --project=conformance calendar
```

`E2E_SKIP_DOCS=1` leaves the docs server out, which only the docs projects
need. A trailing filter (`calendar`, `date-picker.field`) runs one file.

## Adding a component

1. Copy UI SDK's `tests/specs/<name>*.spec.ts` and `<name>.helpers.ts` into
   `specs/`, and its `tests/fixtures/<name>.ts` into `fixtures/`. Put the
   attribution header on line 1 of each, as the existing files have it.
2. Change `@playwright/test` imports to `playwright/test`. Port any helper the
   specs import from UI SDK's `tests/fixtures.ts` into `fixtures.ts`.
3. Write `apps/playground/src/conformance/<name>/react.tsx` from UI SDK's
   `apps/playground/src/fixtures/<name>/react.tsx`. It exports
   `mount(root)`, and imports its contract from `fixtures/<name>.ts`.
4. Run the specs. For each failure, decide which it is:
   - A name differs (a prop, an event, a part, an import path). Adapt the
     fixture, or the spec if it names the thing, and add a line to
     DIFFERENCES.md.
   - Behaviour differs. That is a Bevelo bug: fix it in `@bevelo/core` or
     `@bevelo/react`, and the spec is its regression test.
   - The spec tests a feature Bevelo does not have at all. Mark it
     `test.fixme(...)` with the reason, and list it in DIFFERENCES.md.
