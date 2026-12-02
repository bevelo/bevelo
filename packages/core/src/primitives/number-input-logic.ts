// A number input: one text field with spinbutton semantics, plus two step
// buttons.
//
// The browser's own <input type=number> is deliberately avoided. It hides its
// formatting rules, refuses to report what the user typed (its value is "" for
// anything it cannot parse), and its spinner is impossible to label. Here the
// text the host sees and the number the host gets are separate: while the field
// is focused it shows exactly what was typed, and parsing, clamping and
// formatting happen at the commit points (blur, Enter, a step).
//
// Bounds are optional. A quantity field with no max is a normal thing; an
// unbounded input simply never disables its buttons and omits
// aria-valuemin/max, which is how the ARIA spec describes a spinbutton without
// a known range.
//
// Internal module: not a public subpath.

// The number maths lives in the foundation (../foundation/number): rounding,
// stepping and parsing are questions every numeric widget asks, and they are
// testable there with plain values. The names this component already published
// stay importable from here.
export { clampNumber, decimalsOf, roundNumber } from "../foundation/number";

/** How many steps Shift and PageUp/PageDown move at once. */
export const NUMBER_INPUT_BIG_STEPS = 10;

