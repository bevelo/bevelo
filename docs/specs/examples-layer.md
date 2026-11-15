# Port the reference's example style layer: tokens + base

Read /Users/milo/work/ui-sdk-repo (the reference kit) freely - it has no node_modules, read its source. Network works for pnpm add. Dev servers on 5320/5321/5322 are for the user to look at; do not kill them (a build may restart them, that is fine).

Why the examples look wrong: the reference styles its demos with a layer we never ported -
`ui-sdk-repo/examples/styles/tokens.css` (74 lines of light-dark variables) and
`examples/styles/base.css` (1,581 lines), both scoped `@scope ([data-example])` and keyed on
`[data-slot="..."]`. Our own `packages/styles/src/base.css` styles the component DOM directly, which
is why compositions (avatar sizing, colour-picker layout, rows, stacks) fall apart.

Copy that layer into this repo, adapted - not rewritten from scratch.

## Files (yours)
- examples/styles/tokens.css, examples/styles/base.css (ported; keep the reference's structure,
  ordering and comments where they still apply, and each rule that you change gets a one-line reason)
- examples/styles/index.css (imports the two, and is imported once by the docs app and once by the
  playground, under a `[data-example]` scope)
- apps/docs/src/main.tsx + apps/playground/src/main.tsx (only the import and, if needed, wrapping the
  example frame in `[data-example]` - coordinate with the agent adding `data-slot` names)

## Rules
- Keep the `@scope ([data-example])` boundary: this layer styles examples and nothing else.
- Token variables: the reference's names (`--ink`, `--paper`, `--surface-1..3`, `--line*`, `--muted`,
  `--danger`, `--space-*`, `--radius-*`, `--text-*`, `--size-icon`, `--shadow-*`, `--leading`) must
  resolve. Map them onto our `--ui-*` tokens where the value is the same, and define the missing ones
  in examples/styles/tokens.css rather than editing @ui-kit/styles.
- Do not duplicate component styling: if a rule in the reference's base.css belongs to a component and
  our base.css already does it, keep the one that wins for examples and note it.
- docs/playground must look like the reference's examples, at both themes, without changing the docs
  chrome (sidebar, header remain ours).

## Acceptance
- `pnpm --filter @ui-kit/docs build` and `pnpm --filter @ui-kit/playground build` twice.
- Screenshots (light + dark) of 6 examples before/after under /tmp/examples-layer/, including avatar
  and color-picker (the two the user reported as broken).
- Report: what you copied verbatim, what you adapted, what you dropped and why.