# navigation-menu: the viewport, and the parts around it

Read /Users/milo/work/ui-sdk-repo freely (the reference source; live site https://ui-sdk.dev). Scoreboard: `node scripts/check-parts.mjs --dom`. Sibling agents edit other files; write only yours. Dev servers: docs 5321, playground 5320.

The reference's navigation menu renders its panels inside one shared **viewport** that owns the
positioning, the measured width/height (exposed to CSS as `--viewport-width` / `--viewport-height`), the
cross-panel animation, and the `navigation-menu-item` / `-link` / `-link-icon` / `-indicator` structure.
Our navigation menu positions each region panel directly (panel as the layer element, `data-placement`
and an inline `transform` pinned by `navigation-menu.test.ts`), so the ported stylesheet's viewport
rules match nothing and the panel sizes from the ported CSS (`width: var(--viewport-width)`,
`position: absolute`) collapse it.

## Files (yours)
- packages/core/src/components/navigation-menu.ts
- packages/core/test/navigation-menu.test.ts (the existing assertions must keep passing; the panel's
  geometry assertions may move onto the viewport, with a comment)
- packages/core/test/parts-complete-nav.test.ts (new)

## What to do
- Introduce the viewport element: the positioned box inside the component that holds the panel
  content while it is open, marked `data-part="viewport"` / `data-slot="navigation-menu-viewport"`,
  measured (one ResizeObserver) into `--viewport-width` / `--viewport-height` on itself, with the
  panel inside it. Keep it mounted while a panel is open and unmounted/closed otherwise, and keep it
  a real part of the layer stack (dismissal, focus, Escape unchanged).
- `-item`: the wrapper around each top-level trigger (when the host passes items through the data prop,
  the component can render it; when the host composes children, skip and say so).
- `-link` / `-link-icon`: the panel's link rows and their icon slot - only where the data model already
  has links (our `content` is host children, so this may be a host-composed part; say what you did).
- `-indicator`: the arrow under the active trigger, positioned from the trigger's measured box.

## Rules
- Keyboard, roving, dismissal and roles must not change; the ported stylesheet must lay out correctly
  with the viewport in place (check a panel's rendered width at 1440 and 390).
- The visual audit must stay at 0 (`node scripts/audit-visuals.mjs` after a docs-next build).

## Acceptance
- Tests for the viewport (measured properties, one per open panel, closed when nothing is open), item
  wrapper, indicator position, link/link-icon if applicable.
- `pnpm --filter @ui-kit/core test` twice, coverage gate, docs build; report the scoreboard delta.