# Interaction behaviors

`@bevelo/core/interactions` exports reusable gesture objects with one shape: `{ state, api, bind, dispose }`. DOM-free until `bind` — safe during server rendering and in `mount()`/`attach()`/tests. Pure decisions live in `@bevelo/core` foundation modules; the binder owns listeners.

| Behavior | What it does | Reach for it when |
|---|---|---|
| `createSwipeActions` | Horizontal row swipe revealing action trays, full-swipe commit, keyboard open/close | List rows with trailing actions (already inside `Item` via `actionsStart`/`actionsEnd`) |
| `createArea<T>` | Press-drag mapped to a normalized `{x,y}` value, live | Colour pads, sliders-as-pads, any "position means value" surface |
| `createRepeat` | Press ticks once, hold repeats on a clock (delay/interval/accelerate), context-menu suppression | Steppers, volume rockers, scrub detents |
| `createMove` | Free 2-D drag writing `--move-dx`/`--move-dy` custom properties, `move`/`commit` split | Moving elements on a board — position, not order (that's `@bevelo/dnd`) |
| `createCellRange` | Drag a rectangle over `[data-row][data-col]` cells; anchor/end `CellRange`, Shift extends | Grids, sheets, calendars needing rectangular selection |
| `createLasso` | Drag on empty space; `items()` rects resolved once per gesture, touch/contain modes | Canvas/board freeform selection |
| `createPreview<T>` | Candidate-vs-committed state: `begin`/`move`/`commit`/`cancel` | Scrub gestures that preview before committing |
| `createUndoStack<T>` | Bounded state history with grouped edits and injected clock (`@bevelo/core` root) | Component-level undo — canvas documents, form drafts |

## Structural behaviors

Gestures are half the layer. The keyboard-and-focus contracts live in engines
that bind a container directly — no primitive, no machine, no signals, and they
run in jsdom. Compose these when the component you need does not exist yet: the
markup is yours, the interaction contract is not.

| Behavior | What it does | Reach for it when |
|---|---|---|
| `createRovingFocus` (`@bevelo/core`) | One tab stop for a group, arrows move it, disabled items skipped, optional wrap | Any arrow-key group you invent: channel rails, card rows, pickers, toolbars |
| `trapFocus` (`@bevelo/core`) | Tab/Shift+Tab never leave the element; nested traps resolve to the innermost | Any overlay you invent: coachmarks, confirm bubbles, palette panels |
| `bindDismissals` (`@bevelo/core`) | Escape and outside presses reach the top layer only, once | The same overlays — dismissal is a layer decision, not a document listener |
| `rememberFocus` (`@bevelo/core`) | Records what had focus, hands it back on close, survives the target being deleted | Every overlay owes this debt; forgetting it strands focus on the page |
| `bindTypeahead` (`@bevelo/core`) | Typing letters navigates rows: prefix matching, cycling, unclaimed keys fall through | Any list the arrows walk — typeahead is an addition, not a separate widget |
| `createAsyncOptions` (`@bevelo/core`) | Remote options behind a search: debounce, request generations, stale-answer rejection, aborts, page/cursor pagination, explicit retry | Comboboxes, mention pickers, command palettes backed by a request — creation is inert until `start()` or input, so SSR never fires the network |
| `bindScrollPicker` (`@bevelo/core`) | Wheel/pointer picker motion: fractional ticks, fling projection, quiet settling, disabled targets, wrap copies, interruptible spring | Time wheels, font-size pickers, compact value wheels — the behavior owns input and motion while the host owns each tick and writes transforms directly |
| `bindFocusRestoration` (`@bevelo/core`) | Collection focus recovery after removal: remembers the focused key plus order, then lands on the next surviving item, previous item, or container | Removable rows, notification lists, token fields and trees where deleting the focused item must not drop focus to `body` |
| `keepFocus` (`@bevelo/core`) | Restores focus to the replacement element after a framework move or re-render, once in a microtask and once in a task, without stealing focus from another real control | Keyboard-driven widgets whose focused element is re-created by a framework commit |
| `bindPressKeepsFocus` (`@bevelo/core`) | Cancels pointer focus theft inside a region while leaving click activation intact and allowing text entry | Combobox listboxes, token editors and toolbars pressed while the caret belongs in a field outside the region |
| `bindDisclosure` (`@bevelo/core`) | One trigger/panel disclosure: click toggling, aria-expanded/controls, opening/closing phases, hidden and inert | Collapsibles and simple panels — mounting stays host render ownership, while `presence().mounted` says when removal is allowed |
| `bindAccordion` (`@bevelo/core`) | Accordion/disclosure collection over host markup: shared single/multiple open set, trigger click and Enter/Space, vertical roving focus, Home/End, trigger-panel ARIA, item/heading state, per-panel opening/closing presence | Accordions, FAQ sections, settings groups — the host owns item markup and panel removal, while the behavior owns open-set and focus/ARIA contracts |
| `createLocalFilter` (`@bevelo/core`) | Local query state over items: accent/case folding, ordered filtering or ranked command-palette results, input wiring | Comboboxes, palettes and pickers whose rows are already local — rendering and focus stay separate behaviors |
| `bindFocusRing` (`@bevelo/core`) | Writes `data-focus-ring` only when modality and target say a ring is honest: keyboard focus, text entry, or explicit policy | Custom focus styles that must not appear after mouse clicks while staying visible for keyboard users |
| `bindSpatialFocus` (`@bevelo/core`) | Arrow keys move to the nearest enabled item in visual geometry rather than reading order, with one tab stop and pointer focus tracking | Kanban columns, irregular card fields, cockpit/tool palettes and canvas-like collections where rows/columns are not uniform |
| `bindSelection` (`@bevelo/core`) | Click selects, ctrl-click toggles, shift-click ranges from the anchor; writes `aria-selected` | Any clickable list — the binding owns the attributes, the view must not render them |
| `bindRadioGroup` (`@bevelo/core`) | APG radio group over host rows/controls: one controlled/uncontrolled selection, arrows move and select, Home/End move only, Space selects, readOnly/invalid/disabled facts, RTL-aware horizontal movement | Preference groups, density pickers and plan choices — the host owns row markup, labels, indicators and form carriers while the behavior owns selection/focus contracts |
| `bindTabs` (`@bevelo/core`) | APG tabs over host markup: controlled/uncontrolled selection, one tab stop, wrapping arrows with RTL, manual/automatic activation, Home/End, tab/panel ARIA, hidden panels and activation direction | Settings pages, segmented panels and document outlines — the host owns markup, panel mounting and indicator measurement while the behavior owns selection/focus contracts |
| `bindToolbar` (`@bevelo/core`) | Toolbar role and one cross-control focus scope: horizontal/vertical arrows, Home/End, RTL, dynamic controls, exactly one tab stop across plain buttons and nested toggle groups | Formatting bars, editor actions and cockpit controls — control semantics stay with buttons or `bindToggleGroup`, never inside the toolbar focus behavior |
| `bindToggleGroup` (`@bevelo/core`) | Pressed-state behavior over host buttons: single/multiple value normalization, controlled/uncontrolled writes, click activation, group/item disabled guards and `aria-pressed` | Formatting controls, filter chips and toolbar toggles — it deliberately does not own arrows or tabindex, so focus can be group-local roving or a larger toolbar scope |
| `createShortcuts` (`@bevelo/shortcuts`) | One document listener for chorded shortcuts: platform `mod` resolution, scopes, element layer awareness, typing guards, collision order, repeat/IME rejection and `aria-keyshortcuts` introspection | Command palettes, editors, canvases and page actions — components should register with the shared layer rather than installing their own global keydown listeners |
| `bindListbox` (`@bevelo/core`) | APG listbox behavior over host rows: a standalone list keeps focus on the container while a combobox input can own it through `focusOwner`; `aria-activedescendant` names the active row, arrows/Home/End/Page keys move, typeahead matches, Enter/Space and click select, controlled value refresh | Standalone listboxes, option sheets and combobox popups whose rows are options rather than interactive controls; use roving instead when rows themselves take focus |
| `bindTree` (`@bevelo/core`) | APG tree behavior over host rows: visible-row projection, controlled/uncontrolled expansion, real roving focus on treeitems, Left/Right hierarchy keys, typeahead, click/toggle delegation and focus continuity across host re-renders | File trees, outlines, permission trees and collection views; selection stays host state and tri-state checking composes through `bindTreeChecked` |
| `bindComboboxInput` (`@bevelo/core`) | The text-input half of a combobox: combobox ARIA, popup-facing `data-state`, click/typing opens, arrows drive the listbox, Enter chooses, printable keys and Space stay query text, closed Home/End stay caret keys, Escape/Tab close | Any input whose popup is a listbox — it owns key policy, while filtering, rendering, selection and whether the popup opens stay composition |
| `bindGridFocus` (`@bevelo/core`) | 2D arrow navigation over a flat cell list: rows derive from the column count, exactly one tab stop, PageUp/PageDown, RTL-aware | Calendars, seat maps, table bodies — anything whose arrows move in two dimensions. Positions are derived, never annotated |
| `bindControl` (`@bevelo/core`) | Expresses checked/disabled/read-only on any element: ARIA spelling for roles, native attributes for inputs, live `checked`/`indeterminate` properties, activation guard while not editable | Any custom checkable or field — the traps (indeterminate outranks checked; read-only on a checkable has no native spelling) are owned here, once |
| `bindTreeReorder` (`@bevelo/core`) | Hierarchical pointer reorder over tree rows: gap plus horizontal-indent depth projection, descendant/leaf/max-depth rejection, drop-target facts, collapsed-target dwell expansion requests, autoscroll, re-render adoption and click suppression | File trees, outlines and nested navigation — the host owns data mutation and rendering, usually applying a valid request with `moveTreeNode` |
| `bindTreeChecked` (`@bevelo/core`) | Tri-state checking over a tree: the value is checked leaves, branches derive checked/mixed, mixed presses complete rather than clear, inherited-disabled leaves refuse | File pickers, permission trees, package selectors — the binding owns checkbox/Space presses, row `aria-checked`, and native checkbox live properties; expansion and selection stay separate behaviors |
| `bindFormCarrier` (`@bevelo/core`) | Keeps a hidden companion input in sync so a real form submission reads a custom control's state | Any custom control inside a native form — absent when the field is unnamed |
| `bindTextField` (`@bevelo/core`) | Text-field wiring and local validation lifecycle: label/description/error ids, input hints, dirty/touched state, blur/input/manual timing, aria-invalid, error visibility and server-error replacement | Settings and signup fields — the host owns markup and values, while form-level submission and async validation stay composable outside |
| `bindListField` (`@bevelo/core`) | Choice/list field forms lifecycle: scalar-or-list value normalization, validateList rules, dirty/touched/server-error state, group label/description/error wiring and first-invalid focus integration | Radio groups, checkbox groups and multi-choice fields — the choice behavior owns value gestures while the field owns validation facts |
| `bindForm` (`@bevelo/core`) | Submit/reset orchestration across field controllers: reveals validation, prevents invalid submission, focuses the first invalid control in DOM order, optionally claims valid submission, resets after native value restoration | Forms assembled from composable fields — fields own their own rules and lifecycle, while the host owns values and what valid submission means |
| `createFileInput` (`@bevelo/core`) | File-list state and picker/drop/paste behavior: one validation path, controlled/cancelable changes, total maxFiles counting, trigger opening, drag state, native reset timing and best-effort FileList carrier sync | Upload fields and dropzones — the host owns visible list markup, previews, progress and removal buttons |
| `createHoverPopup` (`@bevelo/core`) | Hover/focus popup intent: one cancellable open/close delay pair, pointer-type and hover-capability gating, panel re-entry, optional safe traversal geometry, controlled open state and optional tooltip-style `aria-describedby` | Tooltips, hover cards and preview popups — positioning, dismissal, presence and whether the panel can take focus stay composable outside |
| `bindStickToBottom` (`@bevelo/core`) | A log that follows its end: growth pins the scroll, scrolling up ends following, `unseen` accumulates for the jump button | Chats, build output, terminals — the wheel intent pends until the scroll measurement, because the gesture is known before the distance moves |
| `createInlineEdit` (`@bevelo/core`) | Enter/F2 or a typed character starts editing where the value shows; Enter/Tab/focus-out saves, Escape cancels, a refused commit stays open | Rename-in-place rows, spreadsheet cells, tree labels — the host renders the input; the behavior owns the draft, caret, focus return and async settle |
| `createCaretPanel` / `caretBoxAt` (`@bevelo/core`) | Text-caret measurement and anchored panels: mirror text layout, read the caret box, keep a zero-size anchor under it and position a mention-style panel | Mention menus, token autocomplete and inline text overlays — jsdom proves safety and lifecycle, while the browser probe covers baseline real-layout measurement |
| `positionElement` (`@bevelo/core`) | Positions a floating element against an anchor and keeps it there: flip, shift, arrow offset, available-room custom properties, ResizeObserver + scroll/resize tracking | Any anchored overlay — the binding writes only `transform`, `data-placement` and the room variables; `position` and `max-*` stay the stylesheet's |
| `createVirtualizer` (`@bevelo/virtual`) | Windows a long list against a real scroller: range math, frame-batched scrolls, dynamic row measurement, keyed sizes, imperative scrolls, end pinning | Feeds, logs, huge pickers — the host renders only `range` and owns row markup; measurement enters through `measureElement`, never through a primitive |

## Recipe stacks

Use the smallest stack that owns each fact. A local combobox is
`createLocalFilter` for rows, `bindListbox` with the input as `focusOwner` for
option semantics and selection, `bindComboboxInput` for the field's key and
ARIA policy, `bindPressKeepsFocus` for the caret, and `bindDismissals` when it
opens as a popup. A remote combobox swaps
`createAsyncOptions` in for the local filter. A removable list adds
`bindFocusRestoration`. An irregular card field uses `bindSpatialFocus` instead
of roving; a uniform calendar uses `bindGridFocus`. A tree is `bindTree` for
the row projection, expansion, focus and hierarchy keys, with `bindTreeChecked`
added only when rows are checkable. A group of disclosures is `bindAccordion`
rather than N independent `bindDisclosure` instances whenever the open set or
trigger keyboard navigation is shared. Choose roving rather than `bindListbox` only
when each row is an interactive control that should itself receive DOM focus.
Choice fields compose three narrow pieces: `bindRadioGroup` or native checkbox
controls own the value gesture, `bindListField` owns validateList lifecycle and
field ARIA, and `bindForm` owns submit ordering. Radio's scalar value is
normalized as empty/no choice or one chosen value, so required and count rules
use the same list-field contract.

A toolbar is `bindToolbar` for the role and one focus scope. Put `bindToggleGroup`
inside it when controls have pressed state, but do not give the group another
roving engine: one item can belong to a semantic group and a larger toolbar focus
scope at the same time.

A radio group is `bindRadioGroup` rather than a toggle group: arrows move and
select at once, Home/End only move the tab stop, Space selects the focused
radio, and readOnly can refuse the value while still allowing focus movement.
Use `bindFormCarrier` when the custom group must submit through a native form.

Tabs are `bindTabs` over host markup, not a roving plus selection stack: arrows
move the one tab stop, automatic mode selects as they move, manual mode waits
for Enter/Space, and panels stay linked by generated or host-owned ids. The host
decides whether inactive panels stay mounted. When they are unmounted, render the
selected panel and call `refresh()`; the binding writes `aria-controls` only
while that panel exists rather than leaving a dangling reference. Nested tabs in
a panel keep their own binding and scope. The visual indicator is a measurement
concern and stays outside the behavior.

A standalone toggle group is `bindToggleGroup` plus group-local roving. Inside a
toolbar, use `bindToggleGroup` without a nested focus engine and let one toolbar
roving scope include both plain controls and toggle buttons; this is how an item
can belong to a semantic group without owning a second tab-stop system.
These are compositions, not hidden prerequisites: every piece remains useful
without the others.

Browser verification note: jsdom proves contracts and event order, not feel.
The playground's `?behavior-probes` Chrome gate covers tabs/radio/toolbar
focus traversal, safe traversal across a real pointer gap, baseline caret
measurement and tree pointer reorder geometry. Wheel feel, spatial geometry
under complex layout, focus rings, touch input and scroll anchoring still need
targeted real-browser passes before a host ships visual polish on top of them.

Caret anchoring is measurement, not a popup pattern. `caretBoxAt` copies
layout-affecting field styles into a hidden mirror, reads the marker at the
selection offset and translates it into viewport coordinates; `createCaretPanel`
keeps a zero-size anchor under that caret while a mention-style panel is open.
Use it when the popup belongs to the text caret rather than the whole field.
Because jsdom has no layout, its zero boxes prove only that measurement is safe;
`caret-mirror-composition.test.ts` proves mirror cleanup, anchor ownership,
field-press protection, Escape dismissal, outside-press dismissal and disposal.
The `?behavior-probes` Chrome gate adds real-font measurement, caret-anchor
geometry, panel layout and Escape dismissal. Line wrapping, scroll correction
and visual placement in product fonts still require targeted browser passes.

A positioned popup is the stack, not a behavior: `positionElement` for the
geometry, `bindDismissals` for Escape and outside presses, `rememberFocus` for
the hand-back, `trapFocus` when modal. `positioning-composition.test.ts` closes
the program with a coachmark built from exactly those four.

`createHoverPopup` is the intent half of hover-driven overlays. It owns the
facts hosts usually race or leak: a quick pointer round-trip cancels the pending
open, leaving the anchor starts close, entering the panel cancels that close,
and focus moving between anchor and panel does not leave stale intent behind.
The hover-capability gate applies to pointer intent only; keyboard focus can
still open on a coarse device. It does not position, dismiss, trap focus or own
presence. Mount the panel in `onOpenChange`, bind it there, and compose
`positionElement` plus `bindDismissals` while open. Use `describesAnchor` for
tooltip-like popups; interactive hover cards normally do not use the anchor as
their label or description. `hover-popup-composition.test.ts` proves those
contracts, including controlled open, touch gating, dynamic panel mounting,
positioning and Escape composition.

`safeTraversal` is the geometric option for crossing a real gap. When the
pointer leaves the anchor or panel, the behavior builds a triangle from that
exit point to the edge of the other region and keeps close suspended only while
later pointer positions remain inside it. Moving back, leaving the triangle or
pressing the pointer ends the suspension and the normal close delay starts;
entering either region completes the traversal without a close/reopen flicker.
The geometry is pure and exported as `safeTraversalPolygon`,
`pointInSafeTraversal` and `pointInSafePolygon` for tests or custom overlays.
`safe-traversal-composition.test.ts` proves rightward and downward corridors,
panel-to-anchor travel, direct entry, backwards movement, pointerdown and
disposal. Use it for hover cards and submenus that invite diagonal travel; do
not use it as a substitute for focus or dismissal behavior.

`bindToolbar` is deliberately thin because thicker toolbars steal control
meaning. It owns `role="toolbar"`, orientation facts, RTL-aware arrows, Home/End
and exactly one tab stop across a selector that may span nested groups. It does
not own pressed state, menu activation, input caret keys or commands. The proof
is `toolbar-composition.test.ts`: arrows cross plain controls and toggle-group
items in one scope while `bindToggleGroup` remains the only owner of
`aria-pressed`.

`bindRadioGroup` keeps the radio model distinct from both tabs and toggles.
Clicking a row selects its contained control and focuses that control; vertical
or horizontal arrows move to the next enabled radio and select it; horizontal
movement follows reading direction; Home/End deliberately do not select. The
binding scans only the nearest radio-group scope, so a nested group inside one
row remains independent. Focus continuity follows host re-renders without
pulling focus back from an outside control. `radio-group-composition.test.ts`
proves those contracts with host-owned rows, including controlled rejection,
looping, readOnly, disabled consumption, RTL, nested scope and disposal.

`bindTabs` owns the APG selection/focus contract while leaving visual motion
outside. Click selects, focusin records the user's tab stop, horizontal arrows
wrap in reading direction, vertical tablists use vertical arrows, disabled tabs
are skipped, and Enter/Space activate in either mode. Host-driven controlled or
programmatic selection changes update `data-activation-direction` from the old
and new positions; gesture-driven changes carry the gesture's reading direction.
Focus continuity follows the same rule as other collection behaviors: replacing
the focused tab during a host render restores focus on `refresh()`, but focus is
not pulled back after the user explicitly leaves for an outside control.
`tabs-composition.test.ts` proves those facts with no primitive, including RTL,
manual activation, controlled rejection, unmounted panels, nested scope and
disposal.

Combobox text has two decisions that are easy to reimplement incorrectly:
`comboboxSelectedLabel` is the idle display text for a value, and
`comboboxEffectiveQuery` treats that exact label as no query so reopening a
selected combobox starts unfiltered. Once the text differs, the whole field is
the query again. `comboboxCreateText` trims create-row input and rejects exact
value duplicates or case-insensitive label duplicates. The combobox composition
proof uses these helpers with a host-owned input listener instead of binding the
filter directly to the field: display text and query are related, but they are
not the same state.

`bindSelection` deliberately does no keyboard selection: whether arrows select
is the list's model (selection-follows-focus vs selection-on-activate), and the
host composes that through roving's `onFocus` or its own activate handler. The
three list behaviors — roving, typeahead, selection — share one container
without interference, proven in `selection-composition.test.ts`.

Behaviors compose through the DOM, not shared state: `bindTypeahead` focuses
the matched item, the roving engine sees the focus event and moves its tab
stop, and neither knows the other exists. The proof is in
`lists-composition.test.ts` — typing "d" lands on "delta", and ArrowUp from
there moves to "gamma" because the roving engine followed the focus. Attach
both to the same container and the two contracts hold independently.

Inline editing composes with grid focus the same way. The grid binding ignores
movement keys whose target is inside an input, textarea, select or editable
element, so an open editor keeps its caret keys; the same arrows navigate the
grid again once the edit closes. `inline-edit-composition.test.ts` proves the
boundary on host-owned spreadsheet markup: typing replaces the value, Enter
and focus-out save, Escape cancels, a refused or pending commit stays open
without duplicating the request, the draft freezes while that request is
pending, and focus returns to the cell unless the user already moved it.

`bindTree` owns the tree facts that are unsafe to rederive while leaving row
markup and selection with the host. `rows()` is the visible projection the host
renders; expansion can be controlled or uncontrolled; focus is real DOM focus on
the current treeitem rather than `aria-activedescendant`; Right/Left implement
the branch/child/parent contract; typeahead moves without selecting; nested
editors keep caret and activation keys. The host's one render obligation is the
same as every collection behavior here: render the rows and call `refresh()`.
Expansion reports are the place to do that. `tree-composition.test.ts` proves
the stack on host markup, including controlled rejection, `reveal()` for hidden
search results, empty branches remaining expandable, nearest-ancestor fallback
after collapse, and focus continuity when a host re-render replaces the focused
row. That continuity deliberately does not pull focus back after the user moves
to a real outside control.

Tree reorder is `bindTree` plus `bindTreeReorder`, not a second tree. `bindTree`
continues to own visible rows, expansion and focus; `bindTreeReorder` only turns
a pointer gesture into a structural request. The host applies valid requests with
`moveTreeNode` when it accepts them, renders the new array and calls `refresh()`.
Wire `onExpandRequest` to `bindTree.expand` so hovering over a collapsed branch
can reveal its children while the document-level drag survives the re-render.

`bindTreeReorder` keeps mutation out of the DOM behavior. The pure foundation
answers the structural half: `validateTreeMove` rejects missing nodes, dropping
into self or a descendant, dropping inside a leaf and exceeding `maxDepth` with
the moved subtree; `moveTreeNode` returns the original array by reference for an
invalid request and otherwise copies only ancestors whose child arrays changed.
The DOM binding projects the drop with `@bevelo/dnd`'s tree projection: the
row under the pointer picks the gap, horizontal travel picks the depth (one
level per `indent` pixels, default 24, mirrored right to left), the rows around
the gap, `maxDepth` and the moved subtree's height clamp it, and a level the
shape or `canDrop` refuses falls back to the level above. The gap becomes
`before` its next sibling, `inside` its parent (as last child) or `after` the
last root. It writes `data-drop-position`,
supports host `canDrop` policy, scrolls overflow ancestors, suppresses only the
click produced by the drag and adopts replacement rows by id when expansion or a
host write re-renders the tree. `tree-reorder-composition.test.ts` proves those
contracts, including collapsed-target dwell expansion, controlled rejection,
depth constraints, cancellation and disposal. The tree APG defines no standard
reorder keyboard chord, so the binding does not invent a hidden one; products
that need keyboard reorder should expose an explicit move mode or menu action.

Tree checking stays narrower than the tree behavior. `bindTree` owns expansion,
focus and activation; `bindTreeChecked` only owns the check gesture and its
derived states; selection remains host state. That separation is what lets the
two compose on the same rows, proven in `tree-composition.test.ts` and
`tree-checked-composition.test.ts`: arrows keep moving, Space checks rather than
activating when checking is present, a checkbox press does not become a row
activation, and rows added after an expansion change are adopted by `refresh()`.
One browser trap is owned by the checking binding: a native checkbox toggles
itself around `click`, so the controlled state is written back from the
following `change` event rather than fighting the activation behavior inside
`click`.

Virtualization composes by replacing existence, not meaning. `createVirtualizer`
decides which rows may exist; selection, focus or checking still decide what
those rows mean. The host's one obligation is to re-sync meaning-bearing
attributes after a window render, because the old elements are gone.
`virtualizer-composition.test.ts` proves that boundary on a host-owned feed:
scroll bursts produce one render, `scrollToIndex` reports even when no scroll
event fires, `measureElement` replaces estimates in the geometry, and a
selection survives its row leaving and returning.

Async options are effects at the edge of a reducer. The pure machine owns the
hard decisions (only the newest generation may land, aborting does not prove a
response is gone, a failed query is not retyped into a retry loop); the behavior
owns only the clock, timer, `AbortController`, promise settlement and input
wiring. `async-options-composition.test.ts` proves the boundary on a host-owned
people picker: creation is inert until `start()`, previous items stay while a
new query loads, stale answers cannot land, page and cursor pagination append
through the same request contract, and rows produced by the behavior compose
with roving focus after the host renders them.

A scroll picker is continuous input, not a list renderer. `bindScrollPicker`
owns the gesture facts a pure picker cannot measure: wheel delta modes, pointer
capture, the quiet period that ends a wheel burst, release velocity, reduced
motion and the interruptible settle spring. The host still owns the ticks; each
`onMotion` snapshot carries fractional offsets and the host writes each tick's
transform directly, so motion never fans out through a parent CSS variable.
`scroll-picker-composition.test.ts` proves the boundary on a host-owned time
wheel: fractional wheel motion settles after quiet, pointer release settles at
once, fast samples become a fling, disabled ticks cannot take the value, wrapped
imperative moves travel to the nearest copy, and a new gesture interrupts the
spring from the frame value rather than the old target. Clicking a tick,
keyboard activation and listbox semantics stay host policy: wire them to
`setIndex()`, or compose the rows with roving/typeahead when the picker is
also a listbox.

Focus recovery is not popup focus return. `rememberFocus` hands focus back to
the invoker when a layer closes; `bindFocusRestoration` answers the harder
collection question after the focused item itself is deleted. It remembers the
key with the order that existed when focus was there, so recovery can prefer
the next surviving row over the first row and can ignore rows inserted after
the user left. `focus-restoration-composition.test.ts` proves that boundary on
a host-owned removable list, including the no-pullback rule when focus has
already moved outside.

`keepFocus` and `bindPressKeepsFocus` answer two smaller focus-preservation facts. The first is for framework replacement timing after a keyboard move: focus is restored only when it fell to the page, vanished, or sits on an ancestor of the replacement, so user movement to another control wins. The second cancels pointer and mouse focus movement inside an auxiliary region without cancelling activation, while native text entry inside the region still may take focus. `focus-keep-composition.test.ts` proves both boundaries on a host-owned combobox-style listbox.

Disclosure, filtering, focus rings and spatial movement are small edges of the
same rule. `bindDisclosure` owns activation and reachability but not unmounting;
`createLocalFilter` owns query and ordering but not rows; `bindFocusRing` owns
the ring attribute but not the focus style; `bindSpatialFocus` owns directional
geometry but not layout. Their composition proofs are
`disclosure-composition.test.ts`, `local-filter-composition.test.ts`,
`focus-ring-composition.test.ts` and `spatial-focus-composition.test.ts`.

`bindAccordion` is the collection form of that disclosure boundary. It owns the
shared open set, controlled rejection, single/multiple policy, the
non-collapsible lock, vertical trigger focus, activation without double-toggling
native buttons, trigger/panel ids and the per-panel opening/closing lifecycle.
The host still owns item markup, headings and removal. For an unmounted panel,
render it while `isOpen(value) || presence(value).mounted` is true: the first
half makes the entering panel exist, the second keeps an exiting panel alive.
Opening does not jump over its entry phase merely because the panel is rendered
after the value report; the transition starts on the `refresh()` that adopts
the panel. If the host re-renders during motion, the settle wait moves to the
replacement element instead of finishing against a detached one.
`accordion-composition.test.ts` proves those contracts, including controlled
acceptance/rejection, disabled triggers, focus restoration without pullback,
dynamic items, `openAll`/`closeAll`, interrupted exits and stale values left by
removed items.

`bindTextField` is the field-level edge of forms. It writes the platform hints
from `inputHints`, links label/description/error elements without discarding
references the host made outside the field, tracks dirty and touched state, and
runs the `validateText` rules at input, blur or manual timing. Validation is
not the same as revelation: a manual answer can be invalid while its error is
still hidden, and `validate({ reveal: true })` is the per-field half of a form
submit. Server answers enter through `setErrors()`; when the value changes
those errors become stale and the field returns to unknown rather than claiming
the server has passed a value it never saw. `text-field-composition.test.ts`
proves id wiring, hint attributes, reveal timing, live revalidation, dynamic
control replacement, reset and dispose.

`bindListField` is the forms counterpart for choice controls. It does not
own checking or radio movement; it reads the host value as a list, applies
`validateList`, tracks dirty/touched state, merges label/description/error ids
onto the group control, keeps server errors from masquerading as a fresh local
answer after the value changes, and exposes the `FormFieldController` surface.
`list-field-composition.test.ts` proves it with `bindRadioGroup`, native
checkboxes and `bindForm`, including controlled acceptance, required errors and
first-invalid focus.

`bindForm` is that coordination layer. It treats each field as a small
controller (`bindTextField` satisfies it structurally), reveals every answer on
submit, prevents an invalid submit, and focuses the first invalid control in
DOM order rather than registration order. A valid submit still proceeds
natively unless `onValidSubmit` is supplied; supplying it is how the host says
it owns sending. Native reset is task-timed because the browser restores values
after the reset event, not inside it, and a canceled reset leaves field
bookkeeping alone. `form-composition.test.ts` proves those contracts across two
host-rendered text fields, including disabled first-invalid controls, dynamic
field lists and dispose. Async server validation still belongs to the host:
fields can receive its answer through `setErrors()` after the valid local submit
has been claimed.

`createFileInput` is the composable file-upload edge. It reuses the public
`validateFiles` decision for picker, drop and paste so the three paths cannot
drift; `maxFiles` counts files already held, not only the arriving batch. The
behavior owns controlled/cancelable list writes, duplicate filtering, removal
and reset, trigger opening, dropzone `data-state`, paste files, native reset
task timing and the best-effort `DataTransfer` synchronization that lets a real
form carry files which arrived by drop or paste. Visible rows, previews,
progress, upload cancellation and removal markup stay with the host.
`file-input-composition.test.ts` proves shared validation, controlled and
canceled writes, total count rejection, single-file replacement, dragging state,
disabled gestures, reset cancellation, carrier synchronization and dispose.

`bindListbox` is the missing middle between roving focus and selection. Roving moves real DOM focus, which is right for interactive rows; a listbox instead keeps focus on the container and announces the active option through `aria-activedescendant`. The binding also owns the pieces a host usually gets wrong: controlled selection is re-read on `refresh()` rather than overwritten by a gesture, typeahead can reject a printable key so it falls through, and a combobox passes `focusOwner` so the input owns `aria-activedescendant` while forwarding navigation keys through `keydown(event)`. Pair that popup with `bindPressKeepsFocus` when pointer presses must not steal the caret. Without a focus owner, clicking a row focuses the container; activation in multiple mode toggles, shift-click ranges from the anchor, and Ctrl/Cmd+A is the foundation select-all toggle. `listbox-composition.test.ts` proves those contracts on host markup with no primitive.

`bindComboboxInput` is deliberately only the input half of a combobox. It does not filter, render rows, position the popup or decide selection; those belong to `createLocalFilter`/`createAsyncOptions`, the host, `positionElement` and `bindListbox`. What it owns is the keyboard policy that is unsafe to rederive: typing and Space belong to the query, closed Home/End belong to the caret, arrows open or move the list, Enter chooses, Escape closes, and Tab closes without being consumed. A closed popup clears the active descendant and drops `aria-controls`; `combobox-composition.test.ts` proves the full stack on host markup, including caret preservation on option presses and outside-press dismissal. The proof binds `bindDismissals` only while the popup is open: a closed combobox must not stay on the layer stack ahead of another popup.

`bindToggleGroup` owns the pressed value, not focus. It writes `aria-pressed`,
group orientation/type/disabled facts and consumes presses on disabled controls,
while controlled hosts answer through `value` plus `refresh()`. The binding does
not write `tabindex`: standalone, compose `createRovingFocus` on the group; in a
toolbar, compose one roving behavior over the toolbar's wider item selector.
That separation is the cross-scope rule — semantic grouping can nest, focus
scope cannot. `toggle-group-composition.test.ts` proves standalone formatting
buttons, controlled rejection, disabled guards, dynamic rows, nested group
boundaries and a toolbar whose arrows cross group and non-group controls with
exactly one tab stop.

`createShortcuts` in `@bevelo/shortcuts` is already the shared keyboard layer:
one document listener, platform-correct chords, inactive-by-default scopes,
element/layer awareness, typing guards, first-registration collision policy,
repeat and IME rejection, plus `keyshortcutsFor` for `aria-keyshortcuts`. Its
package tests prove dispatch and layering directly. Reach for it instead of
adding a component-local global keydown listener; Escape dismissal still belongs
to the popup layer stack unless the host explicitly registers Escape.

The popup composition, proven in `popup-composition.test.ts`: remember before
trapping (the trap may move focus), release the trap before handing focus back
(otherwise the trap pulls focus into the closing panel), in this order —

```ts
const handBack = rememberFocus();
const releaseTrap = trapFocus(panel);
const releaseDismiss = bindDismissals(panel, (reason) => {
  close();
  return true;             // the press is consumed, not passed through
});
// on close: releaseTrap(); panel.remove(); handBack();
```

The composition pattern, proven in `@bevelo/testing`'s
`behavior-composition.test.ts` — a channel rail that is not a kit component
passes the APG roving contract (`rovingSteps` from `@bevelo/testing`):

```ts
import { createRovingFocus } from "@bevelo/core";

const roving = createRovingFocus(container, {
  itemSelector: '[role="option"]',
  orientation: "vertical",
  loop: false,
});
roving.refresh();          // after the DOM changes, not per render of an item
// roving.destroy() removes the listeners; the host's markup is untouched.
```

Rules of the structural engines:

- The tab stop is a property of the container's DOM, never something the view
  renders — a patch that writes tabindex fights the engine.
- Call `refresh()` after items enter or leave; the engine does not watch.
- State attributes (`aria-selected`, `aria-checked`) are still the host's to
  write — the engine moves focus, it does not know what selection means.

## The contract

- `bind(scope)` delegates and resolves parts lazily inside the gesture; `bind(element)` attaches directly; `press(event, target)` is the imperative door for composed parts.
- Transient gesture facts go through `AttrSink` (`data-*-dragging`, `data-repeat-holding`, `--move-*` vars) — never into `view()`, so patches can't stomp a gesture and SSR never sees it.
- `attach()` reaches behaviors on host markup through `attachable()` + `restoringAttrs()` — host attributes come back on dispose.
- Multi-select, constraints (axis/aspect/grid), modes (touch/contain) are options or host composition — the factories stay single-gesture.
