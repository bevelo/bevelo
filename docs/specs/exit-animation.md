# Exit animations: data-starting-style and data-ending-style

Read /Users/milo/work/ui-sdk-repo freely. Network works. Sibling agents edit other files; write only yours.

19 selectors in the ported stylesheets target `[data-starting-style]` / `[data-ending-style]` - the
reference's way of saying "this layer is animating in/out". We never emit them because our overlays
mount and unmount synchronously: there is no interval during which a closing layer still exists.

Give the kit an **exit-animation contract**.

## Files (yours)
- packages/core/src/platform.ts (layer lifecycle: the removal can be deferred)
- packages/core/src/components/{dialog,alert-dialog,drawer,popover,tooltip,hover-card,menu,toast}.ts
- packages/motion/src/ (only if the contract needs a helper: a `whenSettled(element, done)` that uses
  `getAnimations()` + `animationend`, with a timeout fallback)
- packages/core/test/exit-animation.test.ts (new)

## The contract
1. Closing sets `data-state="closed"` and `data-ending-style` on the layer element, keeps it in the
   DOM, and removes it when its animations settle (or after a documented timeout, default ~200ms).
   Opening sets `data-state="open"` and `data-starting-style`, cleared once the entry animations settle.
2. `prefers-reduced-motion: reduce` shortens both paths to the next frame, and jsdom (no
   `getAnimations`) must never hang: the fallback is a timer, and tests advance it.
3. Dismissal semantics stay honest: Escape/outside press close immediately from the reader's point of
   view (focus returns, `inert` lifted, scroll lock released) even while the element is still fading;
   only the node removal is deferred.
4. The attributes disappear on their own even if no stylesheet animates anything.

## Rules
- No behaviour change to roles, aria, focus, dismissal reasons or the machine; the existing suites
  assert close behaviour and must keep passing (adjust only timing-sensitive tests, with a comment).
- The visual audit (`node scripts/audit-visuals.mjs`) must stay at zero.

## Acceptance
- Tests for: a closing dialog keeps its node with `data-ending-style`, then removes it when the clock
  advances; reduced-motion removes it next frame; jsdom without `getAnimations` still removes it; the
  attributes are gone after opening settles.
- `pnpm --filter @ui-kit/core test` twice, coverage gate, docs build green.
- Report: the contract, how the adapters see it, and which selectors now match.