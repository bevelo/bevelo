# Structural gaps: the elements the reference's stylesheets expect

Read /Users/milo/work/ui-sdk-repo freely; live site https://ui-sdk.dev. Network works. Sibling agents edit other files; write only yours. Docs server on 5321 may be restarted by builds.

All 54 ported stylesheets are loaded and the layout audit is at zero failures, but roughly 500 of their
1,459 selectors still match nothing because our DOM lacks the element they target. Each one is a
concrete, small structure gap. Close them, in priority order (the ones with the most selectors first).

## Files (yours)
- packages/core/src/components/*.ts
- packages/core/test/structural-parts.test.ts (new)

## The gaps (reference slot -> what it needs)
| component | missing structure |
|---|---|
| date-input | three segments (`[data-type=year|month|day]` spinbutton-ish inputs) instead of one text field |
| image-cropper | `-grid` overlay + `-handle` corners + rotate/flip controls |
| tabs | `-indicator` element + `-tab-icon` slot |
| timeline | `-marker` and `-connector` parts (today drawn with pseudo-elements) |
| toast | `-front` view semantics: the stack's top card is the front one (a `[data-front]` element/view), plus `data-expanded` view |
| menu / select / combobox / autocomplete | `-viewport` (the scrolling region inside the panel), group `-group-label`, item `-item-text`/`-item-icon` |
| tree | `-label`, `-indicator`, `-checkbox`, `-group` |
| pagination | `-first` / `-last` buttons |
| progress / meter | `-label` |
| number-input | `-group`, `-scrub-area`, hidden input |
| otp-input | `-control`, `-group`, `-separator` |
| navigation-menu | `-item`, `-link`, `-link-icon`, `-viewport`, `-indicator` |
| scroll-area | `-content`, `-corner`, scroll-to-end |

## Rules
- Structure only where it is real: an element that exists to be a part must carry role/aria correctly and
  hold the content it stands for. Do not add empty divs that match a selector and do nothing.
- Existing behaviour, roles, keys and tests must not regress; the visual audit must stay at zero
  (`node scripts/audit-visuals.mjs` after `pnpm --filter @ui-kit/docs-next build`).
- Each new part gets `data-part` (our contract) and `data-slot` (the reference alias) and a test that it
  exists with the right role and content.

## Acceptance
- `structural-parts.test.ts` covers every part you added; core suite + typecheck twice; coverage gate.
- Report: the table of what you added, the selectors it unlocks (count), and what you decided not to add
  with the reason.