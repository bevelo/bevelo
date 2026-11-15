# positioning + anchored overlays — popover, tooltip, hover-card

Read COMPONENT-GUIDE.md, src/platform.ts and components/{button,calendar}.ts.

## Files
- packages/core/src/engines/positioning.ts
- packages/core/src/components/{popover,tooltip,hover-card}.ts
- packages/core/test/{positioning,popover,tooltip,hover-card}.test.ts
Files: only packages/core/src/{components/<name>.ts,engines/<x>.ts} and packages/core/test/{<name>.test.ts,<x>.test.ts} as listed. Never edit shared files (src/{signal,machine,render,component,index,platform}.ts, package.json, configs) or another package.

## engines/positioning.ts (pure maths + one DOM binding, >= 12 tests)
`type Placement = "top"|"top-start"|"top-end"|"bottom"|"bottom-start"|"bottom-end"|"left"|"left-start"|"left-end"|"right"|"right-start"|"right-end"`.
`computePosition({ anchor: Rect, floating: Size, viewport: Size, placement, offset = 8, padding = 8 }): { x, y, placement }` — pure, flips to the opposite side when the preferred side overflows, then to the perpendicular side, then shifts along the axis to stay inside `padding`; returns the placement it actually used.
`positionElement(anchor: Element, floating: Element, options): { update(): void; destroy(): void; placement(): Placement }` — reads rects, writes `transform: translate(x,y)` and `data-placement`; one ResizeObserver on the floating element and one window scroll/resize listener, all removed on destroy.
Tests: every preferred placement, flip on overflow, shift clamp, offset/padding, placement returned, binding writes transform and updates on resize, destroy removes listeners.

## popover (>= 14 tests)
Props: open, defaultOpen, disabled, modal (false), placement, offset, label, onOpenChange, children (list of Child). Renders a trigger wrapper? No: the host owns the trigger — the component renders ONLY the panel, which is `portal: true` and absolutely positioned against an anchor element passed as the `anchor` prop (fn returning Element | undefined). Elements: div[role=dialog][aria-label][data-state][data-placement]. Opens/closes through the machine (`closed|open`), uses platform bindDismissals (Escape + outside press), focusFirst on open when modal, trapFocus when modal, setInertOuter+lockScroll when modal, rememberFocus/restoreFocus around open. api: open(), close(), toggle(), isOpen().

## tooltip (>= 12 tests)
Props: label (the text), open, defaultOpen, delayDuration (400), closeDelay (100), anchor (fn), placement, id, onOpenChange. Renders div[role=tooltip][id] with the text, portal: true, positioned through the engine; never takes focus (no trap, no focusFirst), Escape dismisses through platform, pointer/focus open-close is the host's job through api.show()/hide() — the component provides `show()`, `hide()`, `isOpen()` and the delays are implemented in the component with an injected scheduler prop (`schedule` fn (fn, ms) => handle, default a setTimeout wrapper).

## hover-card (>= 12 tests)
Props: open, defaultOpen, openDelay (300), closeDelay (150), anchor (fn), placement, label, children, onOpenChange. A non-interactive-content popover: div[role=dialog][aria-label], portal, positioned; api.show()/hide()/isOpen(); Escape closes; no focus trap; delays through the same injected scheduler pattern as tooltip. Document how it differs from popover (no focus management, richer content than tooltip).