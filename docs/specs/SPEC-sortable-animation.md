# dnd.sortable-animation — animated gaps while dragging

docs/LIBRARY-PARITY.md lists `dnd.sortable-animation` as absent: "requires @ui-kit/motion in
the sortable component; the data is already there (applySort + rects)". @ui-kit/motion now has
`layoutAnimation` / `flipTransform` / `applyTransform`, so this is the wiring.

## Files
- packages/core/src/components/sortable.ts (edit)
- packages/core/test/sortable.test.ts (edit: add tests)

## Behaviour
When the active item moves over a new slot, the other items animate from their old slot to the
new one instead of jumping. Implementation contract:
- Keep the DOM order stable during a drag (the items are already transformed by the kit); animate
  the delta with `@ui-kit/motion`'s `animate` (or `applyTransform`), driven by an injected
  `scheduler` prop (add it if absent) so tests are deterministic.
- New props: `animateGaps` (boolean, default true), `gapDurationMs` (number, default 180),
  `scheduler` (the injected frame source, per motion's contract).
- Respect reduced motion: when the platform/media query reports it, write the final transform
  immediately with no animation. An injected `reducedMotion` boolean prop (default: the
  platform value) makes that testable, the same way carousel does it.
- A second move while an animation is running must start from the current visual position, not
  the previous target (this is exactly what motion's supersede behaviour gives you — pass the
  measured rect rather than the previous target).
- `animateGaps: false` restores the previous instant behaviour exactly.

## Tests (>= 6 new)
With `animateGaps` and a manual scheduler: a move computes a transform on the displaced item and
clears it after the duration; two quick moves compose without jumping (assert the transform
start point); reduced motion writes the final transform with no scheduled frames;
`animateGaps: false` schedules nothing; the drop still reports the right order.

Write ONLY the files listed (plus, where a spec says so, examples/src/styles.css). Never edit
package.json, root configs, core src/index.ts, capabilities.json, or another agent's files.
No new dependencies. A hanging test is your bug. No console/process debug output.
Report: files, tests added, decisions, deviations, anything you could not do and why.