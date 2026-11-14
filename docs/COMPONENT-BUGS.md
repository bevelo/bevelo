# Component bugs found while writing examples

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