# layout batch — scroll-area, resizable, tree

Read COMPONENT-GUIDE.md, components/{virtual-list,sortable}.ts and @ui-kit/{virtual,dnd,motion}.

## Files
- packages/core/src/components/{scroll-area,resizable,tree}.ts
- packages/core/test/{scroll-area,resizable,tree}.test.ts
Files: only the ones listed. Never edit shared files (src/{signal,machine,render,component,index,platform}.ts, package.json, configs) or another package.

Each >= 14 tests (tree >= 18).

## scroll-area
Props: orientation (choice vertical|horizontal|both, default vertical), scrollbarSize (8), label,
children, onScroll (fn ({ x, y })). Renders a root div[data-orientation][tabindex=0][role=region]
[aria-label] containing a viewport div with overflow auto and two custom scrollbars (div[data-axis]
with a thumb div) that reflect the scroll position and are hidden when content fits. Dragging a thumb
scrolls proportionally (pointer + keyboard on the thumb: arrows/Home/End). Scroll events are batched
through an injected scheduler (same pattern as virtual-list) and report through onScroll.

## resizable
Props: direction (choice horizontal|vertical, default horizontal), panels (list of { id, min?, max?,
defaultSize }), disabled, label, onResize (fn (sizes: number[])), children. Renders a div[data-direction]
with one div[data-panel] per entry and a separator between them: div[role=separator][aria-orientation]
[aria-valuenow][aria-valuemin][aria-valuemax][tabindex=0] with data-index. Pointer drag and keyboard
(arrows step 10, Shift = 1, Home/End to min/max) resize the adjacent pair while keeping the total
constant and respecting each panel's min/max; onResize reports the new sizes as percentages.

## tree
Props: items (list of { id, label, children?: same shape, disabled?, expanded? }), expanded
(list of ids), defaultExpanded, selected (string | undefined), disabled, label, indent (16),
onExpandedChange, onSelect. Renders ul[role=tree][aria-label] with li[role=treeitem][aria-level]
[aria-expanded][aria-selected][tabindex roving] rows; arrows: Up/Down move, Right expands or moves in,
Left collapses or moves out, Home/End to the ends, Enter/Space selects, typeahead by first letter.
Flatten the visible rows for roving focus; disabled items are skipped. data-level, data-expanded.