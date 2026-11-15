# Port the remaining 46 components to Vue, Solid and Svelte

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only yours.

15 of 61 components have framework ports; the other 46 have none, so their tabs and their 183
generated pages say 'no example yet'. Close that.

## Files
- examples/scripts/generate-framework-examples.mjs (extend the TEMPLATES table; the curated list and
  the ported-variant map grow to all 61 components)
- examples/components/<name>/{vue,solid,svelte}/<variant> (generated, 46 x 3 more files)
- packages/{vue,solid,svelte}/test/examples.test.ts (they mount every port; the counts change)
- apps/docs-next/src/lib/framework-meta.ts or frameworks.ts if a list of ported components is
  hard-coded there (re-read it; another agent owns docs-next, so change only a data list if the
  build breaks)

## Rules
- Same pattern as the existing ports: the React variant's props and behaviour, that framework's
  adapter, description `children` where React uses them (do NOT pass React elements as children -
  the adapters' slot channel is for framework nodes), and a `data-log` line where the React variant
  logs.
- Prefer the simplest React variant per component (`basic` when it exists; otherwise the one the
  docs show). Components whose React variant needs the imperative api (ref.current.api) are ported
  in their controlled form - say which.
- Every port must mount: the adapter test suites import and mount all of them.

## Acceptance
- `node examples/scripts/generate-framework-examples.mjs` is idempotent and covers 61 components;
  the three adapter suites pass with the new counts; `pnpm typecheck` passes.
- Build docs-next (`pnpm --filter @ui-kit/docs-next build`) - its generator must pick the new ports
  up, so every `/for/<fw>/components/<name>` page mounts a real component.
- Report: ports added, which components forced a different form and why, what still has no port.