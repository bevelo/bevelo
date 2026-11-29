// The pure logic of the `error-state` component, extracted ahead of the legacy
// component layer's retirement: the primitives are the only consumers, and the
// logic is theirs — DOM-free, testable without a render. Nothing here imports
// the legacy component machinery.

// An error state: what the user sees when a read failed, and the one control that
// can help.
//
// It is the empty state's layout with an assertive live region and a retry, and it
// borrows the layout from empty-state rather than repeating it, so the two screens
// cannot drift. The rejected alternative was a tone prop on empty-state: a prop
// that changes the role, the live region and the presence of a button is three
// decisions wearing one name.
//
// role=alert because this is the one status that was not there a moment ago: it
// appeared because something the user did failed, and that is exactly what an
// assertive region is for.
//
// @experimental — new block; the shape may change in any minor release; it
// becomes @stable when a component ships on it.


