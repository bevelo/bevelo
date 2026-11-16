# Bulk-port the remaining parts: layout, media and the last few

Read /Users/milo/work/ui-sdk-repo freely. The scoreboard is `node scripts/check-parts.mjs --dom` (needs the docs site on 5321; start it with `pnpm run docs` if down). Write only your files.

Same mechanical port as the other two batches: `node scripts/check-parts.mjs --dom` lists what the
ported stylesheets expect and the DOM does not paint. Read the reference's implementation of each part,
add the same element to our component (same position, role and content), rename to our identifiers.

## Groups
- pagination: `-first`, `-last`, `-next`, `-previous` (the buttons exist as data-part; the stylesheet
  also wants the slot names - emit both).
- toolbar: `-group`, `-input`, `-link`, `-separator`.
- field: `-group`, `-legend`, `-set` (a fieldset-shaped group, only when the host passes items).
- image-cropper: `-handle`, `-result`, `-avatar` (the handles are the corner grips; the result is the
  cropped output preview, the avatar is the circular variant).
- password-input: `caps-lock`, `strength` (the caps-lock hint and the strength meter - real state).
- command: `-item-icon`, `-status`.
- carousel: `tile`, `bar` (a card-shaped slide part and the autoplay progress bar).
- waterfall: **stop and report.** The reference's `waterfall` is a timing chart (axis, ticks, bars,
  rows, marks); ours is a masonry grid of cards. The 10 slot names belong to a different component,
  not to a missing part. Do not add chart elements to the masonry; list what a real port would mean.

## Files (yours)
- packages/core/src/components/{pagination,toolbar,field,image-cropper,password-input,command,carousel}.ts
- packages/core/test/parts-complete-layout.test.ts (new)