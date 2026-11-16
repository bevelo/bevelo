# Menu submenus animate out, and the context trigger exists

Read /Users/milo/work/ui-sdk-repo freely (the reference source; live site https://ui-sdk.dev). Scoreboard: `node scripts/check-parts.mjs --dom`. Sibling agents edit other files; write only yours. Dev servers: docs 5321, playground 5320.

Two follow-ups on the menu:

1. **Submenu exit.** The root menu panel keeps its node with `data-ending-style` while it closes (the
   exit-animation contract), but a **submenu** panel vanishes instantly: the nested-panel model drops the
   submenu when its parent item loses the open state. Give submenus the same exit: keep the closing
   submenu rendered (with `data-ending-style`, `inert`, `data-state="closed"`) until its animations
   settle, then drop it, without breaking the single-open-chain model (closing an ancestor closes the
   whole chain, and a chain closing while another opens must not resurrect the old panels).
2. **`menu-context-trigger`.** The reference's context menu opens at the pointer on right-click /
   long-press / Shift+F10. Ours expects the host to open the menu itself, so the stylesheet's
   `menu-context-trigger` rule matches nothing. Add the part: a host-composable trigger surface (or a
   documented `contextMenu` helper) that opens the menu at the pointer and reports
   `onOpenChange(..., "context-menu")`.

## Files (yours)
- packages/core/src/components/menu.ts
- packages/core/test/menu.test.ts (keep existing assertions; the chain tests may gain a settle step)
- packages/core/test/menu-submenu-exit.test.ts (new)
- packages/core/src/platform.ts only if `whenSettled` needs a variant (it should not)

## Rules
- The exit must not violate the contract already documented for layers: dismissal is synchronous (focus
  returns, aria updates), only node removal is deferred; reduced motion next frame; jsdom timeout.
- The submenu chain must stay consistent: a re-open during an exit cancels it, and closing an ancestor
  does not leave an orphan submenu fading alone on screen.
- `specs/exit-animation.md` names submenus as out of scope - update that note in your report.

## Acceptance
- Tests: a closing submenu keeps its node with `data-ending-style`, then is removed when the clock
  advances; reduced motion removes it next frame; reopening during the exit cancels it; closing an
  ancestor removes every descendant panel.
- `pnpm --filter @ui-kit/core test` twice, coverage gate; docs build.