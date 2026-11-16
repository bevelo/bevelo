// A checkbox, in either of its two host shapes.
//
// Native (`input[type=checkbox]`): the browser owns the toggle, the form value
// and Space; the component only reads the `change` event and keeps the
// `indeterminate` *property* in step, because that state has no attribute and a
// stylesheet cannot see it.
//
// Button (`button[role=checkbox]`): the component owns the toggle and its
// keyboard path, since a button's native activation would otherwise turn Enter
// into a toggle where APG says Space is the key.
//
// Markup, in both modes, is the reference's: `[data-slot="checkbox"]` is the
// drawn box and holds the `[data-slot="checkbox-indicator"]` mark (and, in the
// native mode, the input that carries the state); the visible label is outside
// it. The ported reference stylesheet clamps `[data-slot="checkbox"]` to the
// 16px box, so label text inside it would be clipped — the box is the control
// and the text is a row around it.
//
// The outer label is the convenience shape (`label` given): the component
// renders `label[data-slot="label"]` > box + text, and the label's own
// activation makes the whole row a target for the native input or the button.
// Without `label` the component renders the bare control as its root, the shape
// a host gets when it composes its own label around it
// (`<label data-slot="label"><Checkbox/></label>`).
//
// The shape is a creation-time choice: the runtime replaces an element whose
// root tag changes, so an instance keeps the shape it was built with.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Child, Description } from "../render";

/** What `data-state` reports, in the vocabulary a stylesheet needs. */
export type CheckboxState = "checked" | "unchecked" | "indeterminate";

export const checkbox = defineComponent({
  name: "checkbox",
  props: {
    /** Controlled checked state. Left out, the checkbox keeps its own. */
    checked: prop.data<boolean>(),
    /** Starting state when the host does not control `checked`. */
    defaultChecked: prop.boolean(false),
    /** The mixed state; a property on the native input, never an attribute. */
    indeterminate: prop.boolean(false),
    disabled: prop.boolean(false),
    /** Refuses every toggle while staying focusable and announcing the value. */
    readOnly: prop.boolean(false),
    /** Marks the control invalid for stylesheets and assistive technology. */
    invalid: prop.boolean(false),
    required: prop.boolean(false),
    name: prop.text(""),
    value: prop.text(""),
    label: prop.text(""),
    /** Render `button[role=checkbox]` instead of a native input. */
    renderAsButton: prop.boolean(false),
    /** Custom content for the drawn mark, replacing what the stylesheet draws
     * there (a tick or a dash). It renders inside the same
     * `span[data-indicator][aria-hidden=true]` wrapper, so a host can put an
     * icon or an SVG in the mark without it becoming part of the checkbox's
     * accessible name — the name still comes from the label. */
    indicator: prop.list<Child>([]),
    onChange: prop.fn<(checked: boolean) => void>().aliasedAs("onCheckedChange"),
  },
  setup({ props, scope, signal }) {
    let root: HTMLElement | undefined;
    let control: HTMLInputElement | undefined;

    const asButton = props.peek().renderAsButton;
    // The outer label is the convenience shape; without it the control is the
    // root. Fixed for the instance, like `renderAsButton`: the root tag cannot
    // change across patches.
    const labelled = props.peek().label !== "";

    const internalChecked = signal(props.peek().checked ?? props.peek().defaultChecked);
    const internalIndeterminate = signal(props.peek().indeterminate);

    // A controlled `checked` wins outright, so a host can veto a toggle. A
    // toggle also clears `indeterminate` locally; without this bookkeeping the
    // next render would read the unchanged prop and put the mixed state
    // straight back.
    let seenIndeterminate = props.peek().indeterminate;
    scope.effect(() => {
      const p = props();
      if (p.indeterminate !== seenIndeterminate) {
        seenIndeterminate = p.indeterminate;
        internalIndeterminate.set(p.indeterminate);
      }
    });

    const readChecked = (): boolean => props.peek().checked ?? internalChecked.peek();
    const readIndeterminate = (): boolean => internalIndeterminate.peek();

    /** Writes the derived state into the two properties the browser renders
     * from, and only when they differ. Called from the effect after a state
     * change and directly from an interaction: a controlled checkbox whose host
     * rejects the toggle must snap back before anything paints it. */
    const syncDom = (): void => {
      if (!control) {
        return;
      }
      const p = props.peek();
      const checked = p.checked ?? internalChecked.peek();
      const indeterminate = internalIndeterminate.peek();
      if (control.checked !== checked) {
        control.checked = checked;
      }
      if (control.indeterminate !== indeterminate) {
        control.indeterminate = indeterminate;
      }
    };

    const toggle = (): void => {
      const p = props.peek();
      if (p.disabled || p.readOnly) {
        return;
      }
      // A mixed checkbox becomes checked; it never becomes unchecked.
      const next = internalIndeterminate.peek() ? true : !readChecked();
      internalChecked.set(next);
      internalIndeterminate.set(false);
      p.onChange?.(next);
      syncDom();
    };

    // Property, not attribute: `indeterminate` and `checked` are live state the
    // browser exposes as properties, and only the properties drive rendering.
    scope.effect(() => {
      const p = props();
      const checked = p.checked ?? internalChecked();
      const indeterminate = internalIndeterminate();
      if (!control) {
        return;
      }
      if (control.checked !== checked) {
        control.checked = checked;
      }
      if (control.indeterminate !== indeterminate) {
        control.indeterminate = indeterminate;
      }
    });

    // The wrapper is always rendered: it is the mark's stable hook, the same one
    // a standalone checkbox has always had. Custom content replaces only what
    // would be drawn inside it, so the accessible name is untouched and the
    // state hooks (data-state) keep working with a custom mark.
    //
    // The wrapper is also the drawn mark, so it is the component's one named
    // part: `data-part="indicator"` names the element a host may want to own.
    // The box is the element around it and carries the reference slot.
    const indicator = (state: CheckboxState, custom: readonly Child[]): Description => {
      const attrs = {
        "aria-hidden": "true",
        "data-indicator": "",
        "data-part": "indicator",
        "data-slot": "checkbox-indicator",
        "data-state": state,
      };
      return custom.length > 0
        ? { tag: "span", attrs, children: [...custom] }
        : { tag: "span", attrs };
    };

    return {
      api: {
        checked(): boolean {
          return readChecked();
        },
        indeterminate(): boolean {
          return readIndeterminate();
        },
        toggle,
        focus() {
          if (asButton) {
            (root?.matches('[role="checkbox"]')
              ? root
              : root?.querySelector<HTMLElement>('[role="checkbox"]')
            )?.focus();
            return;
          }
          control?.focus();
        },
      },
      mount(element) {
        root = element;
        if (!asButton) {
          control = element.querySelector("input") ?? undefined;
          if (control) {
            control.checked = readChecked();
            control.indeterminate = readIndeterminate();
          }
        }
        return () => {
          root = undefined;
          control = undefined;
        };
      },
      view() {
        const p = props();
        const checked = p.checked ?? internalChecked();
        const indeterminate = internalIndeterminate();
        const state: CheckboxState = indeterminate
          ? "indeterminate"
          : checked
            ? "checked"
            : "unchecked";
        const text: Description | null = p.label
          ? { tag: "span", attrs: { "data-label": "" }, children: [p.label] }
          : null;

        if (asButton) {
          const box: Description = {
            tag: "button",
            attrs: {
              type: "button",
              role: "checkbox",
              "data-slot": "checkbox",
              "aria-checked": indeterminate ? "mixed" : checked ? "true" : "false",
              name: p.name || undefined,
              value: p.value || undefined,
              "aria-disabled": p.disabled ? "true" : undefined,
              // Focusable but not tabbable while disabled: the Switch pattern,
              // so a focused checkbox that becomes disabled does not lose focus
              // to the document body.
              tabindex: p.disabled ? -1 : 0,
              "data-state": state,
              "data-disabled": p.disabled ? "" : undefined,
              "data-readonly": p.readOnly ? "" : undefined,
              "data-invalid": p.invalid ? "" : undefined,
              "data-required": p.required ? "" : undefined,
              // The reference's checked vocabulary: presence is the state, so a
              // stylesheet can read a checkbox without knowing data-state.
              "data-checked": checked ? "" : undefined,
              "data-unchecked": checked ? undefined : "",
              "data-indeterminate": indeterminate ? "" : undefined,
              "aria-readonly": p.readOnly ? "true" : undefined,
              "aria-invalid": p.invalid ? "true" : undefined,
            },
            on: {
              click: () => toggle(),
              keydown: (event) => {
                if (!(event instanceof KeyboardEvent)) {
                  return;
                }
                if (event.key === " " || event.key === "Spacebar") {
                  event.preventDefault();
                  toggle();
                } else if (event.key === "Enter") {
                  // A button activates on Enter by default; a checkbox does not.
                  event.preventDefault();
                }
              },
            },
            // The mark is inside the box: the box is what the stylesheet sizes
            // and paints, the indicator is only the glyph.
            children: [indicator(state, p.indicator)],
          };
          if (!labelled) {
            return box;
          }
          return {
            tag: "label",
            attrs: {
              "data-slot": "label",
              "data-state": state,
              "data-disabled": p.disabled ? "" : undefined,
            },
            children: [box, text],
          };
        }

        // The native shape: the box is a span around the input and the mark; the
        // input is the labelled control, so a click anywhere on the wrapping
        // label (or on the host's own label) still reaches it.
        const box: Description = {
          tag: "span",
          attrs: {
            "data-slot": "checkbox",
            "data-state": state,
            "data-disabled": p.disabled ? "" : undefined,
            "data-readonly": p.readOnly ? "" : undefined,
            "data-invalid": p.invalid ? "" : undefined,
            "data-required": p.required ? "" : undefined,
            "data-checked": checked && !indeterminate ? "" : undefined,
            "data-indeterminate": indeterminate ? "" : undefined,
          },
          children: [
            {
              tag: "input",
              attrs: {
                type: "checkbox",
                "data-slot": "checkbox-input",
                checked: checked ? true : undefined,
                disabled: p.disabled ? true : undefined,
                required: p.required ? true : undefined,
                // A native checkbox has no readonly attribute; the ARIA state is
                // the only way to say it, and the change handler enforces it.
                "aria-readonly": p.readOnly ? "true" : undefined,
                "aria-invalid": p.invalid ? "true" : undefined,
                name: p.name || undefined,
                value: p.value || undefined,
                "data-state": state,
              },
              on: {
                // Space and Enter on the input are the browser's. Reading
                // `change` is what keeps this from handling them twice.
                change: (event) => {
                  if (!(event.target instanceof HTMLInputElement)) {
                    return;
                  }
                  // A readonly checkbox refuses the edit: the browser already
                  // flipped the property, so put the computed value back.
                  if (props.peek().readOnly) {
                    syncDom();
                    return;
                  }
                  const next = event.target.checked;
                  internalChecked.set(next);
                  internalIndeterminate.set(false);
                  props.peek().onChange?.(next);
                  syncDom();
                },
              },
            },
            indicator(state, p.indicator),
          ],
        };

        if (!labelled) {
          return box;
        }
        return {
          tag: "label",
          attrs: {
            "data-slot": "label",
            "data-state": state,
            "data-disabled": p.disabled ? "" : undefined,
          },
          children: [box, text],
        };
      },
    };
  },
});
