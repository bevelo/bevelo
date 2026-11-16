# The reference's core docs section

Read /Users/milo/work/ui-sdk-repo freely; live site https://ui-sdk.dev. Network works. Sibling agents edit other files; write only yours. Docs server on 5321 may be restarted by builds.

https://ui-sdk.dev has a `/docs/core/*` section that our site lacks: `kernel/{define-a-primitive,
render-a-primitive, style-a-component}`, `compose-behaviors`, `kernel/handle-changes`, `reference`,
`text/number/date/color/image/storage/platform/mobile`, `behaviors/{focus,selection,drag-and-drop,
direct-manipulation,lists,trees,motion,popups,preferences,canvas}`, `observe`, `testing`.

Port that section into our fumadocs app (`apps/docs-next`), rewritten for our kernel - we do not have
primitives/parts the way they do, we have signals, machines, the description renderer, the platform
layer, `defineComponent`, the engines and the attaching layer, plus our domain packages.

## Files (yours)
- apps/docs-next/src/content/docs/core/**.mdx (the new pages)
- apps/docs-next/src/content/docs/meta.json (the sidebar group)
- apps/docs-next/scripts/generate-reference.mjs (only if a page needs generated data; do not rewrite
  the existing generators)

## What each page must contain
- **kernel/define-a-primitive**: how a component is defined here (`defineComponent`, the prop schema,
  `prop.boolean/text/choice/fn/list/data`), with a live example.
- **kernel/render-a-primitive**: the description tree, keyed children, portals, server rendering.
- **kernel/style-a-component**: attributes over classes (roles, `data-*`, `data-part`/`data-slot`), the
  tokens, and how the ported reference stylesheets key off the same attributes.
- **kernel/handle-changes**: controlled/uncontrolled, `update()` vs signal, the event aliases.
- **compose-behaviors**: `attaching` (behaviour onto host markup), `platform` (layers, dismissal,
  focus), and an example that composes two behaviours.
- **core/reference**: the package/module map (core + domains + adapters), generated from the workspace.
- **core/{text,number,date,color,image,storage,platform,mobile}**: our foundation modules, one page
  each with a live example.
- **behaviors/***: focus, selection, drag-and-drop, direct-manipulation, lists, trees, motion, popups,
  preferences, canvas - each a short page naming the module that owns it and a live example.
- **core/observe**, **core/testing**: what exists (observe = measurement observer; testing = the
  toolkit) and honest gaps.

## Rules
- Each page must be genuinely ours (read the code), not a copy of their prose; signpost where our model
  differs.
- Every code block must run (docs build fails on broken MDX); live examples use the registry.
- Sidebar: a CORE group after the guides, with the same uppercase-label treatment as the rest.

## Acceptance
- `pnpm --filter @ui-kit/docs-next build` twice; the pages 200; screenshots of three of them
  (/tmp/core-docs/); report the page list and the gaps you had to admit.