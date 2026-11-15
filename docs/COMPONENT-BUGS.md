# Component bugs found while writing examples

> **Third pass (an external review against the reference kit).** The findings below that were
> marked "fixed or decided" were not all fixed: `image-cropper`'s slider was still inside
> `role="img"`, and several components still pointed `aria-controls` at panels that are never
> mounted. Those are fixed now, with a gate rather than a promise:
> `pnpm check:a11y` mounts all 277 examples and fails on a dangling reference, a duplicate id, a
> control with no accessible name, focusable content inside `aria-hidden`, or a focusable control
> nested in a presentational-children role. See docs/GAP-ANALYSIS.md, "What the third pass
> changed", for the StrictMode, server-render and SVG findings that came out of the same review.
>
> **Status: all 40 findings are fixed or decided, each with a test that fails without the fix.** The rest
> are listed below with what they need. A second round closed the accessibility items and the
> SSR ids: carousel has a real pause control with counted pausing, accordion triggers sit in a
> heading, switch/toggle take `ariaLabel`/`labelledBy`, toast/textarea/picker names are
> overridable, and every component that owns ids takes `id` (generated ids are allocated only
> when used, so server and client agree).

## Fixed

| # | finding | fix |
|---|---|---|
| #1 | calendar: disabled dates reachable by arrows | `isDateDisabled` is part of the focus bounds; movement skips in the key's direction and gives up at the grid edge; a fully disabled month has no tab stop |
| #2 | carousel: focusable content in inactive slides | inactive slides are `inert` as well as `aria-hidden` |
| #6 | autocomplete: Home/End stolen while closed | only claimed while the popup is open |
| #7 | button: keyboard submit did not submit | a native submit/reset button keeps its native click; synthesis only for other roots |
| #9 | popover: `role=dialog` while closed | role, name and `aria-modal` exist only while open |
| #18 | slider: no controlled value, no accessible name | `value`, `onValueChange`, `label`, `labelledBy`; controlled gestures report without writing |
| #19 | React cannot pass JSX into `Child[]` content | `toChildren()` converts React nodes into descriptions; `createReactComponent` applies it to a `children` prop declared as a list; composition refusals are errors with actionable messages |
| #20 | select: cannot express "controlled, empty" | `null` means controlled and empty; `SelectValueChange` widened; clear reports `null` |
| #21 | menu: host `checked` did not win | controlled when `item.checked` is present; radio siblings only rewritten when uncontrolled |
| #23 | waterfall: `onVisibleChange` unreachable | `height` prop makes the root its own scroll container |
| #25 | virtual-list/waterfall: `role=list` misuse | rows are direct listitems with `aria-setsize`/`aria-posinset`; `aria-rowcount` gone; the spacer is aria-hidden and last |
| #26 | scroll-area: dead tab stop | `tabindex=0` only while an enabled axis overflows |
| #27 | sortable: no keyboard instructions, fixed 20px steps | hidden instructions element referenced from the list and every item; steps are one measured slot |
| #29 | menu: Tab did not close | Tab/Shift+Tab close without preventing the key |
| #31 | date-picker: `disabled` ignored when `open` is controlled | `disabled` starts closed and closes on change |
| #35 | resizable: sizes stop summing to 100 when limits clamp | seeding redistributes the residual, or refuses when nothing has room; every reported gesture sums to 100 |
| #36 | resizable: separator ARIA range unachievable | range comes from the pair's reachable interval |
| #37 | date-picker: controlled `open` not synced into the machine | the props effect drives the graph |
| #38 | select: clear pointer-only, `aria-controls` dangling | Delete clears on the trigger; `aria-controls` only while open |
| #39 | listbox: typeahead swallowed unmatched keys | `preventDefault` only on a match |
| #2b | carousel: no pause control (WCAG 2.2.2) | a visible pause/play button whenever autoplay is configured |
| #4 | unnameable icon-only controls | `ariaLabel`/`labelledBy` on switch and toggle; `dismissLabel` on toast; `clearLabel` on textarea; the date picker's name derives from its field label |
| #5 | accordion triggers were bare buttons | `headingLevel` wraps each trigger in a heading |
| #8 | carousel autoplay pause not counted | focus, hover and the control each hold a reason |
| #15 | SSR-unstable generated ids | an `id` prop everywhere ids are owned, with lazy counter allocation |
| #34 | date-input picker name was hard-coded | derived from the field label, overridable |
| #11 | switch: `name`/`value` were dead props | a named switch renders a hidden checkbox, so it submits (and a disabled switch submits nothing) |
| #12 | `clearable` latched at creation | documented as creation-time; toggle-group icon slot added instead (#24) |
| #24 | toggle-group items had no icon slot | `icon` (description children, `aria-hidden`) before the label |
| #29 | menu typeahead matched one character | prefix buffer with an injected expiry, cleared by arrows and by close |
| #30 | command had no outside press or focus trap | `bindDismissals` + `trapFocus` while open, focus restored on close |
| #33 | trigger-menu hard-coded closeOnSelect/hoverDelay | forwarded, plus `disabled` on the trigger |
| #40 | shared stylesheet did not lay out vertical bars, waterfall, scroll-area, separators | rules added and validated with lightningcss |
| #12 | input: `clearable` latched at creation | the root is a stable wrapper, so the button and Escape appear and disappear with the prop (textarea still latches — the same change is pending there) |
| #14 | rating could not reach a tenth star | digits clamp to `max`, arrows/End reach the top, `0` clears |
| #31 | date-picker had no mouse affordance | a picker button opens the panel and Escape returns focus to it |
| #13/#16/#17 | ids from counters, dialog without a close control, toast strings only | documented as contracts: pass `id` for SSR, render the close control, compose toast text before passing it |

Also fixed while integrating the examples (see the table at the end of this file).

Writing examples for all 57 components turned out to be the best audit the kit has had:
every example exercises the real public API, so anything the API cannot express, or
expresses wrongly, shows up. These are the findings, with the fix each needs. They are
recorded here rather than fixed silently, because a few of them are API decisions.

## Fixed during integration

| finding | fix |
|---|---|
| The React adapter re-parented a portalled root into its container, defeating the portal | the adapter now places an element only when it has no parent, leaving a renderer-placed portal where the layer root put it |
| Docs API table was empty for every hyphenated component (kebab folder name vs camelCase export) | `exportNameFor()` maps the subpath to the export, including `switch` → `switchControl` |
| Docs source links pointed at `otp.tsx` for `otp-input-*` | the link uses the component name, not the first segment of the example id |
| Docs keyboard table would collide on duplicate key strings | the row key is `keys:does` |
| Progress/meter/slider fills could not be styled: the stylesheet read custom properties the components never set | the stylesheet reads `data-percent` through `attr()` with a typed fallback |
| Duplicate keyboard rows, stale example modules | removed the old `examples/src/{button,slider}.tsx`; the registry is generated |

## Component bugs, highest impact first

### Accessibility

1. **calendar — disabled dates are still reachable.** `isDateDisabled` is not consulted by
   `moveFocus`/`resolveFocus`, so arrow keys land on a blocked date, it becomes the roving
   tab stop, and Enter then silently does nothing. APG expects disabled dates to be
   skipped. Fix: pass the predicate into `moveFocus` and skip, like every other component's
   disabled handling; add a test that arrowing over a blocked run lands on the next enabled day.
2. **carousel — focusable content inside inactive slides stays tabbable.** Inactive slides are
   `aria-hidden` but not `hidden`/`inert`, which is the classic aria-hidden-focus violation.
   Fix: `inert` (or `hidden`) on inactive slides, and a test that Tab does not reach them.
   Also no visible pause/play control for autoplay (WCAG 2.2.2); stop-on-focus/hover alone is
   not sufficient for a control that moves by itself.
3. **image-cropper — an interactive control inside `role=img`.** The viewport is `role=img`
   and contains the crop area `role=slider`; ARIA makes descendants of `img` presentational,
   so the slider's name and value may not be announced. Fix: move the slider out of the
   `role=img` subtree (sibling overlay) or drop `role=img` in favour of a labelled group.
4. **Nameable controls.** `switch` has no way to be named when it is icon-only (`label` is
   used as visible text only), `toggle` can only be named by its icon's text, and `toast`'s
   dismiss button plus `textarea`'s clear button have hardcoded English names. Fix: an
   `ariaLabel` prop on the three, and a `dismissLabel`/`clearLabel` override.
5. **accordion — triggers are bare buttons.** APG recommends a heading (or `aria-level`)
   around each accordion trigger so the sections appear in landmark navigation. Fix: a
   `headingLevel` prop that renders the trigger inside the heading element.

### Behaviour

6. **autocomplete — Home/End are stolen while the popup is closed.** They open the popup and
   highlight an option instead of moving the text caret. Fix: only claim Home/End when the
   popup is open, like the combobox does.
7. **button — keyboard submit does not submit.** `keydown` calls `preventDefault` on Enter/Space
   for every element, which suppresses the native click that submits a form. Fix: let the
   native path run for `type="submit"/"reset"` on a real `<button>` (and keep the
   synthesized activation only for non-button roots).
8. **carousel — autoplay pause is not reference-counted.** Focus and pointer hover each
   pause/resume independently, so leaving focus while the pointer is still over the region
   resumes autoplay under the pointer. Fix: count reasons.
9. **popover — a closed popover still renders `role=dialog` and its label**, kept out of the
   a11y tree only by `hidden`. That contradicts the module's own header. Fix: drop the role
   while closed (the renderer keeps the element, the attributes are the contract).
10. **image-cropper — `onCropChange` fires from `mount`**, i.e. during the render that creates
    the instance; a React host storing it in state gets a "update during render" warning.
    Fix: report on the next microtask, or only when the value changes after the first frame.
11. **switch — `name`/`value` are dead props.** They are written to a `type=button` element
    that does not participate in form submission. Fix: render a hidden input, or document the
    prop as reserved for a form-association layer.
12. **input/textarea — `clearable` is latched at creation** because the root tag would change;
    a host that turns it on later gets neither the button nor Escape-to-clear. Fix: always
    render the wrapper and hide the button instead.

### Consistency and polish

13. **`pagination.page` is always controlled** while `radio`/`password-input` offer
    controlled *and* uncontrolled forms. Fix: add `defaultPage`.
14. **`rating` cannot reach a tenth star** through its `1..9` shortcuts, and a re-render with
    an unchanged `value` does not reset user edits (documented, but surprising).
15. **Generated ids use module counters** (`password-input-hint-1`, `field-1`, …): fine on the
    client, fragile under SSR, where the server and client counters must agree. Fix: take an
    `id` prop everywhere and document that SSR hosts must pass it.
16. **`dialog` has no close control** of its own (only `alert-dialog` does), so the
    `"close-press"` dismissal reason is unreachable from a plain dialog.
17. **`toast` messages are strings only** and its dismiss name is hardcoded; content
    composition would need the `Child[]` channel every other component has.

## What this says about the kit

None of the above is architectural: they are individually small, each has a test that will
pin it, and the platform/domains underneath held up under 57 components. The two that
deserve a decision before code are #3 (role=img vs interactive crop handle) and #12
(wrapper-at-creation), because both change a component's DOM shape.
---

## Second pass — what the remaining example agents found

These arrived after the first list was written; they are recorded with the fix each needs.

### API cannot express the use case

18. **`slider` has no controlled path and no accessible name.** No `value` prop, no change
    callback (a React host can only poll `instance.api.value`), and no `label`/`aria-labelledby`,
    so the `role=slider` element cannot satisfy its name requirement. This is the clearest gap
    the examples exposed: a slider is the one component a host will always control.
19. **React cannot put JSX inside components that take `children: Child[]`** — button, dialog,
    carousel, collapsible, field, hover-card, popover, resizable, scroll-area, waterfall,
    menu item icons, toolbar icons. The adapter needs a channel that turns React elements into
    descriptions (or components need a render-prop), otherwise the kit's composition story is
    "write description objects by hand". Highest-value item on this list.
20. **`select` cannot express "controlled, nothing selected"**: `value === undefined` means
    uncontrolled, so a host applying `onValueChange(undefined)` silently loses control.
21. **`menu` `checked` is not controlled** (its own comment says otherwise), so `trigger-menu`
    cannot offer controlled checkbox/radio items at all.
22. **`virtual-list` has no row-render bridge**: a host must fill `[data-index]` placeholders
    from a `MutationObserver`. A `renderItem`-shaped seam (or description children) is needed.
23. **`waterfall` cannot scroll through its own API**: no height prop and no class pass-through,
    so `onVisibleChange` is unreachable (the root grows to its content).
24. **`toggle-group` items have no icon slot** (only `label`), and `toolbar` is the only
    icon-capable control — an icon formatting bar cannot be built.

### Accessibility

25. **`virtual-list` and `waterfall` misuse `role=list`**: `aria-rowcount` belongs to
    table/grid/treegrid, and neither has `listitem` children directly under the list (a spacer
    `div` sits between). Use `role=feed`/`aria-setsize` or fix the structure.
26. **`scroll-area` keeps a dead tab stop**: `tabindex=0` even when nothing overflows and both
    bars are hidden, so Tab lands on a region whose keys do nothing.
27. **`sortable` keyboard drag has no instructions** (`aria-describedby` per APG) and steps a
    fixed 20px (40 with Shift) rather than one slot, so reordering takes several presses.
28. **`menubar` Escape only fires while focus is in the bar**, so a host-owned popup has to
    handle it; APG expects the menu bar to own that.
29. **`menu` does not close on Tab** and its typeahead matches one character (no buffer).
30. **`command` has no outside-press dismissal and no focus trap**, so a palette can be left
    open and Tab can escape it.
31. **`date-picker` has no mouse affordance to open its panel** (no click on the field, no
    toggle button), and ignores `disabled` when a host controls `open`.
32. **`color-picker` does not restore focus to its trigger on close.**
33. **`checkbox` in button shape writes `data-required` but not `aria-required`.**
34. **`date-input`'s picker button is hard-coded to "Choose date"**, so several date fields on
    a page produce identical names.

### Correctness

35. **`resizable` breaks its own "sizes sum to 100" invariant when limits clamp**: with two
    panels capped at 40%, it reports `[40, 40]` and leaves 20% empty.
36. **`resizable` separator ARIA range is unachievable**: `aria-valuemin/max` come from one
    panel while movement is bounded by the pair.
37. **`date-picker` never syncs a controlled `open` into its machine**, so a host-opened panel
    leaves the state graph closed (closing still reports).
38. **`select`: clear is pointer-only** (the × is `tabindex=-1`, Delete/Backspace unhandled) and
    the trigger's `aria-controls` points at a listbox that only exists while open.
39. **`listbox` typeahead calls `preventDefault()` even when nothing matches** (swallows typing).
40. **`token-input` refuses duplicates silently** (no callback) and fires `onInputValueChange`/
    `onQueryChange` redundantly; `toolbar`/`waterfall`/`menubar` vertical orientation is not laid
    out by the shared stylesheet (`[role=toolbar]`/`[role=menubar]` are row-only).

## Order I would fix them in

1. **#19 (React composition for `Child[]`)** — it blocks honest examples for a dozen components
   and is the difference between a kit you can build a page with and one you cannot.
2. **#18 (slider controlled + named)** — a control that cannot be controlled or named.
3. **#25, #26, #27, #21** — the accessibility/structure bugs that a real screen reader hits.
4. **#35, #36, #37** — invariants that are stated in the code and not true.
5. The rest, each with a test that fails before the fix.