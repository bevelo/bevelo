# Docs shell: make the site's chrome the reference's

Read /Users/milo/work/ui-sdk-repo (the reference source, same site as https://ui-sdk.dev). Network works. Sibling agents edit other files; write only your files.

The reference site (https://ui-sdk.dev, from `apps/docs` in that repo) has a specific shell ours does
not:

- top bar: brand mark with the `/ UI SD<K>` lockup, then `Docs / Frameworks (caret) / Components /
  Agents / Guides`, a black `Quickstart` button, a `Search the docs` field, and a GitHub icon;
- sidebar: uppercase group labels (OVERVIEW / CORE / UTILITIES / BEHAVIORS), plain links, no cards;
- right rail: uppercase `ON THIS PAGE`, then `Open as Markdown` and `Scroll to top` actions and a beta
  note;
- home: a huge editorial hero ("A library of behaviors for agents to build …"), a `/wait-what`
  editorial block, a black `Read the Docs` button and a blue `Copy Prompt` button, and an annotated
  diagram card;
- typography: tight display type on the hero, wide page gutters.

Port that shell. The reference source is `ui-sdk-repo/apps/docs/app/{layout.tsx,global.css}` and
`ui-sdk-repo/apps/docs/components/*` (nav, sidebar, toc, home sections) - our docs app is
`apps/docs-next` (Next 16 + fumadocs + tailwind v4), so the port is mostly copy-and-rename.

## Files (yours)
- apps/docs-next/src/app/layout.tsx, src/app/global.css
- apps/docs-next/src/components/site/* (nav bar, sidebar shell, right rail, home hero/diagram)
- apps/docs-next/src/app/page.tsx (home)
- apps/docs-next/src/content/docs/meta.json (the sidebar's group labels/order, if the shell needs it)

## Rules
- Keep our content: the docs pages, component pages, guides, reference pages and the generated tables
  stay where they are; this batch changes the shell and the home page, not the content.
- Brand: replace the reference's `UI SDK` lockup with `ui-kit` (same treatment), and the hero copy with
  ours (a library of behaviours for agents ... is their claim; write ours in the same voice).
- Tailwind v4 + fumadocs stay; do not add a second CSS system. Dark mode must work.

## Acceptance
- `pnpm --filter @ui-kit/docs-next build` twice; screenshots of home, a guide and a component page in
  light+dark under /tmp/docs-shell/; compare against https://ui-sdk.dev (screenshots in /tmp/ref-site/).
- Report: what you ported verbatim, what you adapted, what is still different.