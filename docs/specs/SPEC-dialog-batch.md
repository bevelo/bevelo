# overlays — dialog, alert-dialog, drawer, toast

Read COMPONENT-GUIDE.md and src/platform.ts (pushLayer modal:true applies inert+scroll lock).

## Files
- packages/core/src/components/{dialog,alert-dialog,drawer,toast}.ts
- packages/core/test/{dialog,alert-dialog,drawer,toast}.test.ts
Files: only packages/core/src/{components/<name>.ts,x} and packages/core/test/{<name>.test.ts,<x>.test.ts} as listed. Never edit shared files (src/{signal,machine,render,component,index,platform}.ts, package.json, configs) or another package.

## Machine
All three dialog-family components share the shape `closed | open` and the same dismissal reasons (`escape-key`, `outside-press`, `close-press`, `imperative`). Do not build a fourth copy: put the shared logic in dialog.ts and import it from alert-dialog.ts and drawer.ts (they are thin configurations).

## dialog (>= 18 tests)
Props: open, defaultOpen, modal (true), dismissible (true), initialFocus (choice first|panel|none), label, description, children (list of Child), onOpenChange. Renders a panel div[role=dialog][aria-modal][aria-label or aria-labelledby][tabindex=-1][data-state], portal: true, plus a backdrop div[data-state] (portal) when modal. Behaviour: pushLayer(panel, { modal }) on open, trapFocus when modal, focusFirst/focus on panel per initialFocus, Escape and outside press dismiss through bindDismissals unless dismissible=false (then the layer reports a deferred dismissal: document how), restoreFocus on close. api: open(), close(), toggle().

## alert-dialog (>= 10 tests)
A dialog with role=alertdialog, dismissible default false, initialFocus default first — a decision the user must answer. Props as dialog plus `confirmLabel`, `cancelLabel`, onConfirm, onCancel. It renders the two buttons itself (so the contract is testable) and closes on either.

## drawer (>= 12 tests)
A dialog anchored to an edge: props as dialog plus `side` (choice top|right|bottom|left, default right) and `size` (number, px). Panel has data-side and an inline width/height; same dismissal/focus contract; modal by default.

## toast (>= 16 tests)
Props: messages (list of { id, title, description?, status? (info|success|error|warning), duration? }), label, onDismiss (fn (id)). Renders a region div[role=region][aria-label][data-position] that is portal: true, containing one div[role=status or alert] per message with data-status and a close button[aria-label="Dismiss"]. Timers: each message with a duration auto-dismisses through an injected `schedule` prop (fn (fn, ms) => handle), and dismissal removes it from the DOM and calls onDismiss. Never announce through platform AND role=status at once (pick role=status, document it).