# The data attributes page learns the part table

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only your files. Dev servers are running on 5320 (playground), 5321 (docs), 5322 (Next docs) - leave them alone.

`data-part` is the contract a host uses to take a component's inner element over, but the docs' Data
attributes page only lists it as one attribute among the per-component sets. The part table exists in
docs/REACT-PARITY.md and is now stale (slider/progress/meter parts landed after it was written).

## Files (yours)
- apps/docs/src/lib/data-attributes.ts (the page's data)
- apps/docs/src/pages/DataAttributes.tsx (render the new section)
- docs/REACT-PARITY.md (regenerate its part table from the same source)
- apps/docs/src/content/react-parity.mdx (keep in step with the doc)

## Work
- Derive the part table from the source rather than hand-copying it: read the `data-part` markers out
  of `packages/core/src/components/*.ts` (a small parse is fine; `apps/docs/scripts/` already has
  TypeScript-loading helpers) and build `{ component, parts[] }`. A component with no marker is omitted.
- The page gets a section "Parts" with one card/row per component, the part names as chips, and a link
  to the React parity guide for the `usePart` recipe. It must render with 0 console errors, be
  searchable, and be registered in the page's TOC.
- docs/REACT-PARITY.md's table is regenerated from the same source (mark it as generated, with the
  command to refresh it), and the `.mdx` page keeps only prose plus a pointer, so the two cannot drift.
- If a refresh script is the cleanest way, add `apps/docs/scripts/parts.mjs` + an npm script, and call it
  from the prerender or the build step that already generates content.

## Acceptance
- `pnpm --filter @ui-kit/docs typecheck && pnpm --filter @ui-kit/docs build` twice; `pnpm check:llms`,
  `pnpm check:mdx` and `check:css` still pass; the page renders the current table (slider, switch,
  checkbox, tabs, menu, select, progress, meter, dialog, autocomplete, carousel, avatar, command,
  rating, sortable, timeline, toast, virtual-list, waterfall - whatever the source says now).
- Report the script, the table's provenance and how a new component's parts appear.