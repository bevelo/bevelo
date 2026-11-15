# Layout animation (FLIP) in @ui-kit/motion

motion.layout is the one absent capability a component would notice: animating an element from
where it was to where it is after a layout change, without animating layout properties.

## Files
- packages/motion/src/layout.ts (new)
- packages/motion/src/index.ts (edit: export the new surface)
- packages/motion/test/layout.test.ts (new)

## API (maths pure, DOM only in the binding)
- measure(element): LayoutSnapshot — { rect: { x, y, width, height } } from getBoundingClientRect.
- flipTransform(from, to): { translateX, translateY, scaleX, scaleY } — pure.
- applyTransform(element, from, to, options: { durationMs?, easing? }): void — the FLIP step:
  write the transform that undoes the difference, then transition back to none.
- layoutAnimation(elements, run: () => void, options): Promise<void> — measure, run the callback
  that changes layout, measure again, apply, resolve when the transition ends. Uses the injected
  Scheduler for the frame boundary, and honours reduced motion (no transform, resolve at once).

## Tests (>= 14)
flipTransform: identical rects give no delta; a move gives translate; a size change gives scale
factors (1 when unchanged); a zero-size source gives scale 1. measure reads the rect.
applyTransform writes a transform and clears it after the duration. layoutAnimation: the callback
runs between the two measurements (assert order), the transform is applied, it resolves, reduced
motion is respected; two elements are handled independently; the scheduler is used for the frame
boundary.

Write ONLY the files listed. Never edit other packages, the root, or package.json. A hanging
test is your bug. No console/process debug output. Report: files, tests, decisions, deviations.