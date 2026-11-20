# sortable — specification

Read first: CONVENTIONS.md; packages/core/src/{signal,machine,render,component}.ts;
packages/core/src/components/{button,slider}.ts; and @ui-kit/dnd + @ui-kit/motion
(their src/index.ts and SPEC.md).

## What it is
A sortable list: items dragged with pointer or keyboard and reordered, with the
sibling gap animated. It consumes @ui-kit/dnd for every drag decision (sensors,
collision, sorting, measurement) and @ui-kit/motion for the shift animation; it
implements no drag maths and no easing of its own.

## Files (only these)
- packages/core/src/components/sortable.ts
- packages/core/test/sortable.test.ts

Do NOT edit packages/core/src/index.ts, any other component, package.json, or any
other package.

## Contract
defineComponent / prop from ../component, Description from ../render, the machine
from ../machine for the interaction (idle | pending | dragging | settling) built
from createPointerSensor / createKeyboardSensor so DOM events become the same
DragEvent union.

Props: items (list of { id: string; label: string }), onReorder (fn (ids: string[])
void), orientation (vertical | horizontal, default vertical), activationDistance
(number, default 4), disabled (boolean, default false), label (string).

State: the machine, plus signals for the measured rects and the active id.

Rendering: root div carrying data-state, data-orientation and aria-label; one item
div per entry with data-id, data-dragging, data-over, tabindex roving (exactly one
item is tabbable).

Mechanics:
- pointerdown on an item feeds the pointer sensor; once it emits activate, measure
  rects with measureRects and enter dragging.
- pointermove feeds the sensor; while dragging, compute overId with
  closestCenter over every measured slot — the active item's own slot
  included, so "still home" answers the active id and reorders nothing —
  and show the prospective order with applySort.
- pointerup/drop calls onReorder once with the final id order; Escape or a cancel
  restores the original order and calls nothing.
- keyboard: Space lifts, arrows move, Space/Enter drops, Escape cancels, all through
  createKeyboardSensor.
- the sibling shift is animated with @ui-kit/motion (animate a translate on the
  items that move), and reduced motion is respected; if wiring motion proves to
  need a DOM layer this spec did not anticipate, implement the shift with a CSS
  custom property and leave a comment naming what motion would add.

## Tests (>= 15 tests)
Render and ARIA; pointer drag reorders and fires onReorder once; keyboard lift/move/drop
reorders; Escape cancels without onReorder; disabled refuses; a 2px move does not
start a drag; roving tabindex keeps exactly one tabbable item; data-dragging and
data-over follow the machine; drop without movement leaves the order unchanged.