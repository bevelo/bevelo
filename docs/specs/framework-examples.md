# Framework example trees (vue, solid, svelte)

Network works now (verified). Install what you need with `pnpm add` inside your package - never
--offline. Sibling agents edit other packages; write only your files.

The three adapters exist. The reference kit keeps one example per variant per framework
(`examples/components/<name>/<framework>/<variant>.tsx`). Generate the same tree for a curated set
and wire the docs' framework tabs to it.

## Files
- examples/scripts/generate-framework-examples.mjs (new: reads the React variant files and writes the
  framework directories; a hand-written template table per component and variant is fine - the
  script must be idempotent and fail loudly when a template is missing)
- examples/components/<name>/{vue,solid,svelte}/<variant>.{vue,tsx,svelte} for a **curated 15**:
  button, input, checkbox, radio, switch, slider, select, tabs, dialog, menu, table, toast, tooltip,
  progress, avatar - the `basic` variant of each, three frameworks = 45 files
- examples/package.json (any framework deps the examples need, installed, not --offline)

## Templates
Each framework file must be a **real** component using that framework's adapter
(`@ui-kit/vue`, `@ui-kit/solid`, `@ui-kit/svelte`), with the same props as the React variant and the
same visible behaviour, so a reader comparing tabs sees the same component. Keep them small (10-25
lines), typed where the framework supports it.

## Acceptance
- `pnpm --filter @ui-kit/examples typecheck` still passes (the new files must typecheck; add the
  directories to the examples tsconfig include if needed and say so).
- The Vue examples are additionally compiled by `@vitejs/plugin-vue`? Only if the examples package
  builds with Vite - if it does not, prove them by importing each one in a small test in the
  respective adapter package (`@ui-kit/vue/test/examples.test.ts` etc.) that mounts it in jsdom.
- Report: files generated, the template approach, what could not be expressed per framework.