// A textarea: the input component's contract around a multi-line control. The
// clear button's accessible name is a prop (`clearLabel`) rather than a fixed
// English word, so a host can translate its own copy.
//
// Two things are different in the DOM and therefore in the code. Its value is a
// property, not an attribute (the element's text content is only the *default*
// value), so the value is written as a property, never rendered as a child —
// writing text into a live textarea would move the caret. And its height can be
// a function of its content, which is a measurement, so it happens after mount
// and after an input event, never during render.
//
// Internal module: not a public subpath.

export const TEXTAREA_RESIZE = ["none", "vertical", "horizontal", "both"] as const;

export type TextareaResize = (typeof TEXTAREA_RESIZE)[number];

