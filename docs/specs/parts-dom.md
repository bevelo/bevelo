# Slider, progress and meter own their parts as real elements

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only your files.

Today the geometry is painted with pseudo-elements: the slider's fill is the root's `::after` and its
thumb is the root's `::before`; progress draws its bar the same way. That is why those parts cannot be
marked with `data-part` and a host cannot take one over. Give them real child elements, move the CSS
onto those elements, and keep every existing behaviour.

## Files (yours)
- packages/core/src/components/{slider,progress,meter}.ts
- packages/styles/src/base.css (only the slider / progress / meter sections)
- packages/core/test/{slider,progress,meter}.test.ts (keep existing assertions; add the part ones)
- packages/core/test/parts.test.ts (extend the slider/progress cases; the file is otherwise another
  agent's, so append to the existing describes rather than rewriting them)

## Target DOM

    slider root (role=slider, tabindex)      no data-part
      span[data-part=track]
        span[data-part=fill]                 the filled range
      span[data-part=thumb]

    progress root (role=progressbar)         no data-part
      span[data-part=track]
        span[data-part=bar]
      span[data-part=value]                  keeps the text value (already marked)

    meter same shape as progress, with data-part=bar

Rules: the root keeps its role, aria attributes, tabindex, `data-state` and inline styles; the
children are `span`s with no role (they are decorative - `aria-hidden` where a screen reader would
otherwise read nothing meaningful); `parts.test.ts`'s root rule still holds; no visual change.

## CSS
Move whatever base.css does with `::before`/`::after` on those three components onto the new
elements, keeping the token values identical (do not restyle): the fill's width/transform, the thumb's
size and offset, the bar's width. Remove the now-dead pseudo-element rules. If a rule was also serving
another component, leave that component's rule alone.

## Acceptance
- All existing slider/progress/meter tests pass unchanged; the parts test asserts the exact part sets
  (`track`,`fill`,`thumb` / `track`,`bar`,`value`) and that each marked node is the documented element.
- Visual parity: run `node scripts/check-browser.mjs` (it drags a slider and asserts the value moves)
  and take before/after screenshots of a slider, a progress and a meter in light and dark
  (`/tmp/parts-dom/`), reporting pixel-level differences you can see.
- `pnpm --filter @ui-kit/core test`, typecheck, and core's coverage gate pass.