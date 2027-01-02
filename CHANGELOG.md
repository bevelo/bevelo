# Changelog

## 0.1.18

`@bevelo/dom` 0.1.12.

- **A canvas behind a modal layer holds still.** A surface that pans or zooms by its own wheel handler, like a whiteboard with its context menu open, still moved behind the layer. Its wheel and pinch handlers now hear nothing outside the layer. The browser's own pinch zoom still works.

## 0.1.17

`@bevelo/dom` 0.1.11 and `@bevelo/motion` 0.1.8.

- **The page behind a modal layer holds still.** A modal menu, popover or dialog locked the document's scroll only, so a list or an editor with its own scrollbar still moved under the pointer. The wheel now does nothing outside the layer. Its own lists still scroll, and so does a layer opened from it. Pinch zoom still works.
- **Presence with a looping animation inside.** `usePresence` and `cssRunner` waited for every animation in the subtree, so a spinner or any other endless loop kept a closed element mounted, invisible and in the way of clicks. Loops without an end and paused animations are no longer waited for.

## 0.1.16

`@bevelo/virtual` 0.1.9.

- **Rows added above a list that follows other content.** While a header or other content above the list is still in view, a row added on top no longer moves the scroller and pushes that content away. Once the list's start is scrolled past, the first visible row keeps its pixel as before, and lists with `anchor: "end"` are unchanged.

## 0.1.15

`@bevelo/dom` 0.1.9, `@bevelo/core` 0.1.13 and `@bevelo/react` 0.1.14.

- **One panel's controller.** `createResizablePanelController()` with `controller` on a `ResizablePanel` collapses, expands, resizes and reads that panel, for a host that holds the panel rather than the group. An order given in the same commit as new bounds applies to those bounds.
- **`onResize` on a panel and `onDragging` on a handle.** A panel reports its own size however it changed. A handle reports a pointer drag as it starts, and as it ends, after the last size.
- **`inertWhenCollapsed`.** Turn it off for a panel whose content shows elsewhere while collapsed, like a sidebar that floats over the page.
- **Panels inside host components mount once.** Their content renders in the first commit and on the server, at the panel's own size, and is never mounted twice.
- **Presses beside a handle.** Where the page shows the resize cursor, a press always drags, even over content that handles presses itself, and the area is slightly wider (5 pixels each side of a thin line, 15 for touch). A layer inside a panel that covers the handle keeps its presses.
- **Bounds that move past an open panel** hold it at its minimum. It collapsed before when the minimum more than doubled its size, as in a window that narrows quickly.
- **The resize cursor goes with the handle.** When a drag ends past a limit, or a key, a lock or a resized window moves the handle from under a resting pointer, the page's cursor and `data-hovering` clear at once.
- **Prevented events.** A handle leaves a key or a double-click alone when the host prevented it.

## 0.1.14

`@bevelo/dom` 0.1.8 and `@bevelo/core` 0.1.12.

- **A field that takes focus as a nested layer mounts.** An `autoFocus` input in a popover opened from another popover no longer closes the outer one. Whether focus left a layer is decided once the running code finishes, so the order in which the new layer takes focus and registers does not matter.
- **`focus-out` as a close reason.** A non-modal popover that closes because focus left it reports `focus-out` to `onOpenChange`, with the event. It reported no reason before, which React showed as `dismiss`.

## 0.1.13

`@bevelo/react` 0.1.13.

- **Row order in an inline `Command`.** The highlight, the arrow keys and Enter follow the rows as they are drawn. Rows that mount above others later, such as async results over a "Create" row, or that move without remounting, no longer come last.

## 0.1.12

`@bevelo/core` 0.1.11 and `@bevelo/react` 0.1.12.

- **Panel props on popovers and dialogs.** `PopoverContent` and `DialogContent` pass the event handlers written on them (`onKeyDown`, `onPointerDown`, and the rest) to the panel, and accept a `role`: `dialog`, `alertdialog`, `menu` or `listbox` on a popover, `dialog` or `alertdialog` on a dialog. A popover panel composes its pointer handlers with the host's; a dialog panel calls the host's `onSubmit` before its own.
- **Tooltip content mounted later.** A trigger no longer throws when its `TooltipContent` is not mounted, for example `{open && <TooltipContent />}`. With no content, a press, hover or focus shows nothing.
- **`TabsPanel` `keepMounted`.** A composed panel with `keepMounted` stays mounted, hidden and inert, while it is inactive, even when the tabs set `mountAllPanels={false}`. The core primitive takes the same flag on a tab item.
- **`hsb` colour format.** `ColorPicker` and `formatColor` write `hsb(h, s%, b%)` (`hsba` with alpha), and read `hsb()` text back. HSB channel inputs are not added: the composed picker still offers red, green, blue and alpha.

## 0.1.10

`@bevelo/core` and `@bevelo/react`, with `@bevelo/virtual` 0.1.8.

### Cell grids

- **Area fill.** `createCellFill` takes an `area` option, and `bindCellOperations` and `useCellOperations` take `fillArea`, which fills a selected rectangle up, down, left or right. The direction is the axis the pointer is farther outside the rectangle on, and a tie keeps the axis the drag was already on. Each commit reports the normalised source, the new cells, the direction and whether Alt was held. Single-cell `source` fills keep their existing behaviour and types.
- **Extend on double click.** `extend` on `createCellFill`, `fill` and `fillArea` receives the source rectangle once when the handle is double clicked, and starts no fill.

### Virtual lists

- **Content after the list.** A list followed by other content in the same scroller no longer moves the view when rows are removed or measured. `scrollToEnd` and `atEnd` refer to the end of the scroller.
- **Removed rows.** `useVirtualizer` no longer returns rows past a smaller `count` in the render that shrinks it.

## 0.1.9

`@bevelo/core` and `@bevelo/react`.

- **Focus in a popover mounted only while open.** A non-modal popover with `keepMounted={false}` moves focus into its panel when it opens, as a popover that stays mounted does. A panel that is open from the start still leaves focus where it was.
- **`TabsPanel` hook order.** A composed `TabsPanel` that mounts when its tab is selected (`mountAllPanels={false}`) no longer makes React report "Expected static flag was missing".

## 0.1.8

`@bevelo/dnd`, `@bevelo/core`, `@bevelo/react`, `@bevelo/solid`, `@bevelo/vue` and `@bevelo/web`.

### Drag and drop

- **Preview-true pointer placement.** A pointer drag in its own list swaps a neighbour once the preview's leading edge passes the neighbour's midpoint, so half a row of travel swaps two equal rows and a row no longer lands one slot short. A drag entering a list from elsewhere takes the slot its preview covers most, so every row gives way after half a row, the last or only one included. A zone with `hitPoint: "pointer"` still takes the slot under the pointer.
- **Spacing between rows.** Sibling shifts, the placeholder and the closing of the origin count the spacing between rows. A list of one row uses the source list's. A slot's cross position comes from the track's measured geometry when it keeps it.
- **Room in the hovered lane.** Board bindings grow the lane a row from elsewhere hovers, so its own rows stay inside it. A list also keeps a drag that entered it over the room its opened gap takes past its last row, so the end stays reachable in a list with no space below.
- **Release outside a board.** Strict sortable boards accept `dropOutside: "nearest"`, which drops a row released outside every container in the nearest one. The default, `"cancel"`, still puts it back.

## 0.1.7

### Sortable

- **Stable row identity.** Strict sortable item and handle parts accept a stable `itemId` in React, Vue, Solid and Svelte composition, and the high-level adapters pass row identity through the kernel. A controlled reorder can no longer transiently reassign one row's attributes to another row or move the roving tab stop away from the row that was just dragged.
- **Data-driven rich rows.** The React and Solid `Sortable` facades accept typed row objects and a `renderItem` callback; the Vue `item` slot and Svelte `item` snippet receive the item, row state and `handleProps`. `itemClassName` puts host classes on the generated row element. Hosts can render controls inside a row without wiring item refs, handles or engine instances themselves.
- **Production list options.** Strict sortable lists and boards accept `itemLabel`, `disabledIds`, `hysteresis` and `preview`, so accessible names, non-draggable rows with disabled state, targeting tolerance and drag previews are part of the controlled contract rather than host-side engine wiring. The data-driven facades announce the row label by default and `itemLabel` overrides it.
- **Commit metadata.** Strict lists emit `onSortCommit` with `{ ids, activeIds }` while the existing `onSortChange` order callback and `bevelo-sort-change` event keep their original shape. The React, Solid, Vue and Svelte facades pass the moved ids as `onReorder`/`reorder`'s second argument, and web components expose the object through `bevelo-sort-commit`.
- **External handle geometry.** Strict sortable lists accept `hitSlop`, exposing the drag engine's hit-frame expansion through the controlled contract so a visual handle in a gutter outside the list can still own a strictly vertical drag.
- **Pointer hit projection.** Strict sortable lists and boards accept `hitPoint: "pointer"`, so compact rows can target insertion positions from the pointer instead of the dragged preview centre. This keeps the end of the final row or grouped container reachable when the preview centre has already moved outside the container.
- **Vertical grouped containers.** Strict sortable boards accept `containerFlow: "vertical"`. Idle arrow focus reads vertically stacked groups as one top-to-bottom sequence, and keyboard drags can cross a container edge into the adjacent group.
- **Grouped handle semantics.** Strict sortable board handles are aria-hidden visual handles like flat-list handles; keyboard interaction stays on the row.
- **Empty grouped containers.** Strict board empty-container placeholders use `role="listitem"`, keeping a list container semantically valid while an empty drop target is present.
- **Board commit metadata.** Strict boards emit `onBoardCommit` with `{ containers, activeIds }` while `onBoardChange` keeps its original shape. Vue emits `board-commit`, and web components dispatch a `board-commit` event with the same object.

## 0.1.6

### Drag and drop

- **Scoped editor blocks.** `editorBlocks()` keeps an empty scoped zone as a valid append target, and keyboard lifting starts from the item's logical slot when its center is clipped outside the zone frame.

## 0.1.5

### Cell grids

- **Complex cell editors.** Clipboard and deletion input inside text-entry controls keeps propagating to editors and parent surfaces, while non-text nested-grid input remains owned by the bound grid. `bindCellSelection` and `useCellSelection` accept `focusTarget`, so keyboard focus can land on a cell's inner trigger while Bevelo still owns focus timing, virtual reveal retry and pointer-release restoration.

### Drag and drop

- **Nested cell keyboard input.** Keyboard lifting starts only when the drag item or handle itself is the key event target, so Space or Enter bubbled from nested cell content does not prevent cell-grid behavior or accidentally start a row drag.

## 0.1.4

### Drag and drop

- **External drag-handle clipping.** `hitSlop` expands a zone's hit frame after ordinary scroll clipping, so a handle in a gutter outside a horizontally scrolling table can still own a strictly vertical drag.

## 0.1.3

### Drag and drop

- **External drag handles.** A zone spec accepts `hitSlop`, expanding its hit frame independently of the measured track so handles in an external gutter can start vertical drags without changing slot projection.

## 0.1.2

0.1.1 was not published to npm; its intended changes are included here.

### Drag and drop

- **Repeated pointer drags.** Rebinding an item while its drop settles no longer lets the deferred old detach disable the live registration, so a second pointer drag can start after a committed reorder.
- **Virtual drag focus restoration.** `virtualZones()` now reveals the interaction primary before releasing end-of-keyboard-drag retention, so cancel/drop focus restoration remains stable after deep virtual scrolling.
- **Multi-selection table reorder.** `axisOverlap({ multiSelection: "indicator" })` keeps sibling rows in place during a multi-row carry and exposes exact `before`/`after` target facts for a compact insertion indicator, so virtualized tables do not pay layout cost proportional to selection size.

### Canvas

- **Selection style.** A session takes a selection style: outline colour and width, handle size and shape, and the marquee's look. The marquee selects live while it is dragged. An element may skip its selection outline, and may offer only some resize handles; named handles stay visible on short sides.
- **Connectors.** A curved connector takes a `bend`, which moves the curve's middle by exactly itself. Dragging a connector carries the two elements it joins. A press within 8 screen px of the line hits it at any zoom.
- **Outlines.** A session may give each element an outline, a polygon or an ellipse, through `connectorOutline`. Connector ends then sit on that outline instead of the box: side ports, unset ends, point anchors and elbow end legs. `endPoint`, `sidePorts`, `outlineCrossing`, `nearestOnOutline` and `insideOutline` are exported for hosts that snap ends.
- **Elbow bend.** An elbow connector takes `bend` too: its middle segment moves across itself by the matching part of the offset.
- **Free ends.** A connector end may be a point on the canvas instead of an element: `fromPoint` or `toPoint`. It is drawn to that point, moves when the connector is dragged, and is copied with the connector. An element trait `points` names the point fields a drag moves.

## 0.1.0 — first public release

The first public release of Bevelo: a headless UI kit whose components are defined once in a framework-neutral kernel and rendered by thin adapters for five frameworks.

### Packages

- **Kernel.** `@bevelo/core` holds signals, `PropSchema`, `definePrimitive`, `bindPart` and the headless state machines for 85 components. `@bevelo/runtime` and `@bevelo/dom` supply the frame loop, measurement cache, layers, dismissal, focus management and portals.
- **Adapters.** `@bevelo/react` (React 19), `@bevelo/vue` (Vue 3), `@bevelo/solid` (SolidJS), `@bevelo/svelte` (Svelte 5) and `@bevelo/web` (custom elements) export the same 85 components. Vue components support `v-model` and emit typed events; Svelte components have typed props and `bind:` on their controlled state; form controls in `@bevelo/web` are form-associated custom elements. A lower-level headless parts layer is published at `<component>/parts` (experimental).
- **Engines.** `@bevelo/motion` (springs, keyframes, layout animation, presence, gestures), `@bevelo/dnd` (sensors, collision, sorting), `@bevelo/virtual` (variable-size lists and grids), `@bevelo/query` (async server-state caching, deduplication, retry, hydration, persistence and cross-tab sync), `@bevelo/canvas` (camera, culling, dirty-rect paint, connectors), `@bevelo/date` (civil dates, calendars, formatting) and `@bevelo/shortcuts` (scoped, layer-aware keyboard shortcuts).
- **Styling and tooling.** `@bevelo/styles` (design tokens and an optional base layer keyed off data attributes), `@bevelo/icons` (icons as path data) and `@bevelo/testing` (`mount`, `checkAria`, `checkPattern`, `checkDirection`, `checkServer`).

### Capabilities

- **Accessibility.** Components follow the WAI-ARIA Authoring Practices for roles, states and keyboard interaction, and work in both reading directions.
- **Server rendering.** Core renders a component's markup as a string with no DOM (`toMarkup`), and the React adapter's server markup matches what hydration produces.
- **Agent surface.** `snapshot()`, `query()` and `act()` describe a mounted interface by role, name and state, and drive it through the same events a person would.
- **Styling.** Components emit `data-part` and state attributes instead of classes, so a theme is a token override and a variant is one selector.
- **Hybrid popups.** Menus can render inline inside a host popover, so strict command rows can compose with product controls while the host owns placement, dismissal and focus handoff.
- **Column resize.** `@bevelo/core/column-resize` owns fixed-pixel table column resize sessions, including pointer preview, cancellation, keyboard steps and RTL direction, while the host owns widths and layout. `@bevelo/react/column-resize` exposes the behavior as `useColumnResize`.
- **Cell ranges.** `createCellRange` can share the host runtime frame, so a rectangular selection can resample a stationary pointer while virtual rows scroll without making non-virtual consumers carry the frame runtime. It can also be replaced programmatically with an explicit change cause for host-owned selection state.
- **Cell keyboard selection.** `createCellSelection` owns logical active-cell, anchor and range state for grid keyboard movement, reusing grid focus geometry for arrows, Home/End, pages, RTL and disabled cells while the host owns reveal, DOM focus, data and editing.
- **Cell clipboard.** `createCellClipboard` owns logical grid copy/paste exchange: exact internal matrix payloads, formula-injection-safe public TSV, single-value range fill, clamped matrix paste and post-paste selection while the host owns cell data, coercion, commits and permissions.
- **Cell fill handles.** `createCellFill` owns same-column fill-handle gestures, transient inclusive previews, release fallback, cancellation and nested-grid ownership while the host owns values, cloning, validation, batching, persistence and undo grouping.
- **Cell deletion.** `createCellDeletion` owns logical Delete/Backspace clearing geometry, text-entry refusal, host eligibility filtering, row-major batch commits and nested-grid ownership while the host owns cell meaning, cleared values, validation, persistence and undo grouping.
- **Cell selection binding.** `bindCellSelection` composes logical cell selection and pointer rectangles with the DOM lifecycle a virtual cell grid repeats: keyboard routing, roving tab stops, selection attributes, focus tracking, virtual reveal retry and teardown, while hosts keep data, editing, clipboard and business behavior. Its `ignore` selector also keeps embedded drag or fill controls from activating or reclaiming cell selection focus. `select(range, active)` can restore a programmatic range without losing the interaction edge, which lets hosts remap semantic row or column identity across committed reorder operations. `@bevelo/react/cell-selection` exposes the binding as `useCellSelection`, with React-owned synchronization, disposal, active-cell retention and selective `useCellSelectionActive`/`useCellSelectionRange` subscriptions.
- **Cell operation composition.** `@bevelo/core/cell-operations` composes clipboard, deletion, fill and gesture-driven autoscroll around one logical cell selection, including press-scoped pointer tracking, transient `data-in-fill-preview` projection for mounted virtual cells and lifecycle teardown. `@bevelo/react/cell-operations` exposes it as `useCellOperations` with React-owned structural rebinding, post-commit preview synchronization, latest callbacks and disposal while hosts keep data, editors, validation, persistence and undo.
- **Checkbox row ranges.** `@bevelo/core/foundation/lists` exports `toggleRangeIn` for additive and subtractive Shift-checkbox ranges over logical scoped row order. Hosts keep semantic row state and can compose it with scoped select-all plus the dnd `selection()` plugin so noncontiguous rows such as 1, 3 and 5 carry contiguously in visual order across a virtual collection.
- **Inline editing.** `@bevelo/core/inline-edit` owns in-place editing sessions, including Enter/F2 activation, printable-key replacement, Enter/Tab/focus-out saves, configurable Escape save-or-cancel behavior, refusal handling, pre-mount typed-draft buffering and focus restoration while hosts own markup, values, validation, navigation, persistence and undo. `plaintextEditAdapter` adds plaintext-only `contenteditable` text and caret support with opt-in in-session draft undo and caret-edge arrow navigation; directional navigation is reported separately from persistence so unchanged drafts can still move host selection.
- **Trigger sessions.** `@bevelo/core/trigger-session` owns slash, mention and command-argument sessions independently of the editor, and the React, Solid, Vue, Svelte and Web trigger-menu editor adapters use it. Native input and textarea editing ships in the core, and a rich editor can implement the same offset, geometry, composition and undoable-replacement seam; `isTriggerSessionEditor` is the shared structural guard for that seam. Trigger matching and filtering helpers now use the same nearest-valid-trigger and accent-aware semantics.
- **Editor session boundary.** Trigger-menu editor mode uses `@bevelo/core/trigger-session` as its only session implementation. `textFieldAdapter` wraps a native field with the same core session editor, while rich editors implement `TriggerSessionEditor` directly.
- **Verification.** Examples are checked for accessibility, server rendering and keyboard patterns, with browser layout checks, end-to-end tests and per-subpath size budgets.

### Type contracts

- Overlay placement inputs (`side`, `align`, `padding`, `boundary`, `anchor` and `arrow`) are typed as the values the positioning engine accepts instead of `unknown`. Dialog-family dismissal reasons are modeled as shared base reasons plus component-specific extensions, so the core and React adapters no longer rely on `as never` at those boundaries. Solid composition uses explicit opaque handle/render boundary types, and its combobox and sortable props name the value and root-state types they transport. Vue composition types optional popup props without present-`undefined` values, names the text-or-object change values emitted by date and time inputs, and uses the kernel's `Child` descriptions for menu and toggle-group icons instead of opaque arrays.
