# platform — specification (the layer every overlay will need)

Goal: the one module that touches the document on behalf of components: focus, inert
background, scroll lock, a layer stack, announcements, and portalling. Today the
renderer can only mount into the element's parent; overlays need a portal target and a
stack, and every later component (dialog, drawer, popover, tooltip, toast, menu,
select) is blocked on this.

Read first: COMPONENT-GUIDE.md, packages/core/src/{render,component,signal}.ts, and
how the existing components use mount().

## Files (only these)
- packages/core/src/platform.ts
- packages/core/test/platform.test.ts
- packages/core/src/render.ts — you MAY extend it for portals (see below), keeping its
  existing behaviour and tests green; that is the only shared file you may touch, and
  only if you keep the change additive and documented.

## Required API (packages/core/src/platform.ts)

1. **Layer stack**
   - `pushLayer(element: HTMLElement, options: { modal?: boolean }): Layer` where
     `Layer = { readonly id: number; dismiss(reason: DismissReason): void; release(): void }`
     pushLayer registers a document keydown listener for Escape that calls
     `options.onDismiss?.(reason)` on the TOP layer only.
   - `layers(): readonly HTMLElement[]` (bottom to top), `isTopLayer(element)`,
     `layerRoot(doc?): HTMLElement` (returns a lazily created<div
     data-ui-kit-layer-root> appended to body), `setLayerRoot(root)`.
2. **Dismissal**
   - `DismissReason = "escape-key" | "outside-press"`.
   - `bindDismissals(element, onDismiss: (reason: DismissReason, event: Event) => boolean | void): () => void`:
     Escape (through the layer stack) and a pointerdown outside the element's *layer
     subtree*, resolved with composedPath so a press inside a portalled child counts as
     inside. Returning false means "not handled" and the press continues.
3. **Focus**
   - `focusables(root: Element): HTMLElement[]` (tabbable filter: not disabled, not
     hidden, tabindex != -1, visible by offsetParent or explicit tabindex).
   - `focusFirst(root, options?: { fallback?: HTMLElement })`, `trapFocus(root): () => void`
     (Tab wraps inside root, focus that escapes is pulled back).
   - `restoreFocus(): void` + `rememberFocus(): () => void` (remember the active element
     and restore it on release, if it is still connected).
4. **Background inertness and scroll**
   - `setInertOuter(inert: boolean, except?: HTMLElement[]): () => void` — marks siblings
     of the layer root inert, restores exactly what it changed.
   - `lockScroll(doc?): () => void` — counted page scroll lock that preserves the
     scrollbar gap; nested locks only unlock on the last release.
5. **Announcements**
   - `announce(text, { priority?: "polite" | "assertive" }): void` and
     `setAnnouncer(fn | undefined)` for tests; two lazily created live regions
     (role=status / role=alert), clearing the region before writing so the same text
     twice is read twice.
6. **Portal target for the renderer**
   - In render.ts: a Description gains `portal?: boolean`. A portalled root is appended
     to `layerRoot()` instead of its natural parent, and `patchElement` keeps updating
     it in place; a component's `mount` still receives it. Document that a portalled
     part is outside the component's own DOM subtree, so queries must go through the
     element returned to `mount`, not `root.querySelector`.

## Tests (>= 25 tests)
Layer order and top-only Escape; bindDismissals for Escape and outside press
(composedPath); focusables filtering; focusFirst/trapFocus wrap; remember/restore;
setInertOuter restores only what it changed; lockScroll counting and gap preservation;
announce writes the region and setAnnouncer intercepts; portal mounts under the layer
root and patches in place. jsdom.