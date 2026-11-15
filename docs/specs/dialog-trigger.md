# The compound Dialog must not replace the host's trigger element

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only the files named in your spec. Use `git status` to see who owns what.

Reported by the compat suite: a controlled compound `Dialog` replaces the trigger element when `open`
changes, so a host (or a test) holding a DOM reference gets a detached node. The reference keeps the
host's element.

## Files (yours)
- packages/react/src/compound/dialog.tsx
- packages/react/test/compound-overlays.test.tsx (add the regression; do not rewrite existing tests)

## What to fix
Trace why the trigger is re-created: likely the root re-renders a new element type/identity when the
open state changes (a conditional wrapper, a key, or the trigger moving between parents). Keep the
trigger element mounted and identity-stable across open/close, keep its aria attributes updating
(`aria-haspopup`, `aria-expanded`, `data-state`), and keep focus restoration working.

## Acceptance
- A test that grabs the trigger node, opens and closes the dialog twice (mouse and Escape), and
  asserts `document.contains(trigger)` and `trigger.isConnected` after each step, plus that
  `trigger === theNodeQueriedAgain` (same identity).
- The existing compound-overlays tests keep passing unchanged; `pnpm --filter @ui-kit/react test` green.
- If the fix needs a change in packages/react/src/component.tsx or primitive.tsx, STOP and report it
  to the lead instead of editing those files (another agent owns them).