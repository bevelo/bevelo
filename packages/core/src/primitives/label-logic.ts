// A label: the words beside a control, a required marker, and the one
// behaviour a label element needs that the browser does not give away — a click
// must not reach a disabled control.
//
// The same element is rendered by `field`, so the association (`for`), the
// required marker's aria-hidden and the disabled guard are written once, here.
//
// Internal module: not a public subpath.

import type { Description } from "../description";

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
   * The data-slot name this label answers to. A standalone label is
   * `label`; the same element inside a field is the field's caption, which the
   * stylesheet selects as `field-label`.
   */
  readonly slot?: string;
  /** The part name the label carries, when its owner publishes one (a field's
   * caption is the `label` part). A standalone label is its own root and marks
   * nothing. */
  readonly part?: string;
}

/** Whether a `<label>` activates and names this element by itself. */
function isLabelable(el: Element): boolean {
  return ["BUTTON", "INPUT", "METER", "OUTPUT", "PROGRESS", "SELECT", "TEXTAREA"].includes(el.tagName);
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
      // A repeated press selects the words, which a label's press should not do.
      mousedown: (event) => {
        if ((event as MouseEvent).detail > 1) {
          event.preventDefault();
        }
      },
      click: (event) => {
        // A label's default action is to activate its control. With no control
        // to activate — disabled, or wired to a control that does not exist —
        // the click stops at the label.
        if (options.disabled) {
          event.preventDefault();
          return;
        }
        // A control the browser cannot label, like a `span[role=radio]`, gets
        // the click and the focus the label would give a native one.
        const label = (event.target as Element | null)?.closest?.("label");
        const control =
          options.controlId === undefined || options.controlId === ""
            ? null
            : (label?.ownerDocument.getElementById(options.controlId) ?? null);
        const activatable = control as (Element & { click?: () => void; focus?: () => void }) | null;
        if (
          activatable !== null &&
          typeof activatable.click === "function" &&
          !isLabelable(activatable) &&
          !activatable.contains(event.target as Node)
        ) {
          activatable.click();
          // A group focuses its tab stop, like a radio group's checked radio.
          const target = (activatable.querySelector?.('[tabindex="0"]') ?? activatable) as { focus?: () => void };
          target.focus?.();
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

