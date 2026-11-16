// A label: the words beside a control, a required marker, and the one
// behaviour a label element needs that the browser does not give away — a click
// must not reach a disabled control.
//
// The same element is rendered by `field`, so the association (`for`), the
// required marker's aria-hidden and the disabled guard are written once, here.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Description } from "../render";

/** Everything a `<label>` element needs, whether it is this component's root or
 * a field's caption. */
export interface LabelPartsOptions {
  /** The visible words. Never includes the marker: that is added here. */
  readonly text: string;
  /** Id of the control this label names; omitted when the host has none. */
  readonly controlId?: string;
  /** Id the label element itself carries, so a control can point back at it. */
  readonly labelId?: string;
  readonly required: boolean;
  readonly disabled: boolean;
  /**
   * The reference slot name this label answers to. A standalone label is
   * `label`; the same element inside a field is the field's caption, which the
   * ported stylesheets select as `field-label`.
   */
  readonly slot?: string;
  /** The part name the label carries, when its owner publishes one (a field's
   * caption is the `label` part). A standalone label is its own root and marks
   * nothing. */
  readonly part?: string;
}

/** Builds a `<label>` description. Exported so `field` renders the same label
 * instead of re-deriving its ARIA. */
export function labelParts(options: LabelPartsOptions): Description {
  return {
    tag: "label",
    attrs: {
      "data-slot": options.slot ?? "label",
      "data-part": options.part,
      for: options.controlId || undefined,
      id: options.labelId || undefined,
      "data-disabled": options.disabled ? "" : undefined,
      "data-required": options.required ? "" : undefined,
    },
    on: {
      click: (event) => {
        // A label's default action is to activate its control. With no control
        // to activate — disabled, or wired to a control that does not exist —
        // the click stops at the label.
        if (options.disabled) {
          event.preventDefault();
        }
      },
    },
    children: [
      options.text,
      options.required
        ? {
            tag: "span",
            attrs: { "aria-hidden": "true", "data-required-marker": "" },
            // Hidden from the accessible name on purpose: "Name star" is not
            // the label, "Name" is; the asterisk is a visual convention.
            children: ["*"],
          }
        : null,
    ],
  };
}

export const label = defineComponent({
  name: "label",
  props: {
    label: prop.text(""),
    /** The id of the control the label is for. */
    for: prop.text(""),
    required: prop.boolean(false),
    disabled: prop.boolean(false),
  },
  setup({ props }) {
    return {
      view() {
        const p = props();
        return labelParts({
          text: p.label,
          controlId: p["for"],
          required: p.required,
          disabled: p.disabled,
        });
      },
    };
  },
});
