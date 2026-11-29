// The pure logic of the `kbd` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// A keyboard key, or a chord of keys.
//
// The element is a real kbd, the only element a reader is told is a key. A chord
// renders one kbd per key with a decorative separator between them: the
// separator is aria-hidden while the keys themselves are real text, so a reader
// hears "Ctrl K" however the component is styled. The rejected alternative was
// an aria-label on the root only, which pins the words against translation and
// leaves the visible text with a "+" and no name.
//
// Keys are text, never markup: a host that wants an icon in a keycap puts it in
// children and loses the chord form.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


