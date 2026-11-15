# Nested modal dialogs overflow the focus trap stack

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only your files. Dev servers run on 5320/5321/5322 - leave them alone.

Reported while writing the parts contract tests: with two *modal* overlays open at once (for example
`dialog({ defaultOpen: true })` plus `alertDialog({ defaultOpen: true })`), the two document-level
focus traps call each other and jsdom reports an uncaught `RangeError: Maximum call stack size
exceeded`. With `modal: false` on both it is clean, so the recursion is in the trap.

## Files (yours)
- packages/core/src/platform.ts (the trap and its restore bookkeeping)
- packages/core/test/platform.test.ts (add the regression; keep existing tests)
- packages/core/test/dialog.test.ts (only if a documented behaviour needs pinning)

## What to fix
1. Reproduce first in a test: open two modal layers, assert no throw, assert focus moves into the
   topmost layer, assert Escape closes the topmost and returns focus to the previous layer's element,
   and assert closing the last one restores the original document focus with no inert left behind.
2. Find the recursion: the trap's focus handler probably reacts to a focus event by re-focusing, and
   with two traps the two handlers bounce. Each layer must own its own trap, the innermost must win,
   and a re-entrant focus must not schedule another move (a guard per event turn, not per layer).
3. Keep single-modal behaviour identical: Tab cycles within the dialog, Escape restores focus, the
   page behind is inert, and the browser gate (`node scripts/check-browser.mjs`) keeps passing.

## Acceptance
- The regression test fails before the fix (prove it by reverting your change locally) and passes after;
  the whole core suite and typecheck pass twice; `pnpm --filter @ui-kit/core test` plus core coverage.
- `node scripts/check-browser.mjs` passes (modal inert + Escape restore).
- Report the mechanism you found, the fix and the tests.