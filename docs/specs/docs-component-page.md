# Component page: the reference's layout, with our examples

Read /Users/milo/work/ui-sdk-repo (the reference source, same site as https://ui-sdk.dev). Network works. Sibling agents edit other files; write only your files.

The reference's component pages (e.g. https://ui-sdk.dev/docs/components/select) lay a page out as:
breadcrumb, title + package chip, one-line description, links (APG pattern, example count, keyboard
count), then sections for each example (title, prose, the live example, a source toggle), then
keyboard, notes, and an API/props table; the right rail carries `Open as Markdown` and `Scroll to top`.

Our component pages (`apps/docs-next/src/app/docs/[[...slug]]/page.tsx` + `src/components/*`) already
have the content; align the presentation with theirs.

## Files (yours)
- apps/docs-next/src/app/docs/** (layout and page templates)
- apps/docs-next/src/components/{example,framework-tabs,component-meta,component-table,props-table}.tsx

## Rules
- Content sources stay (generated MDX + registry); this is layout and component presentation.
- Keep the four framework tabs working (React mounts live, the others mount their ported example).
- The page must still be prerendered and its `.md` export must still work.

## Acceptance
- build twice; screenshot a component page (with an overlay example open) light+dark under
  /tmp/docs-component-page/; the four tabs and the API table visible; compare with
  https://ui-sdk.dev/docs/components/select (screenshot in /tmp/ref-site/ if present, otherwise open it).
- Report: what changed visually, what still differs and why.