// A field as a headless primitive: the ids that tie a caption, a hint and an
// error message to a control the host owns, plus the attributes of the boxes
// they live in.
//
// It owns no control and no content. The control is the host's (its own props —
// value, type, items — belong to it), and the words are the adapter's: a
// primitive has no children slot, so the caption's text and the required marker
// are rendered by whichever adapter places the parts. What this file decides is
// the part of a field that is behaviour: which ids exist, when a message is
// described, when the caption's click is swallowed, and which of the two shapes
// (`div` or `fieldset`) the root holds.
//
// The caption's attributes come from `labelParts`, so the `for`, the required
// marker's aria-hidden and the disabled click guard are written once, for the
// standalone label and for a field's caption.
//
// Ids: `id` wins; without one the adapter's `idSeed` (React's useId, Solid's
// createUniqueId) makes a stable, document-unique id that agrees across a server
// render and hydration; a primitive constructed without either falls back to a
// creation counter, deterministic and enough for a single render.
//
// @stable

import { labelParts } from "./label-logic";
import { fieldLinks } from "./field-links";
import type { FieldLinks } from "./field-links";
import { definePrimitive } from "../primitive";
import type { Description } from "../description";

export type PrimitiveFieldOptions = {
  /** The control's id prefix. Pass it for a stable id in server-rendered output. */
  id?: string;
  /** An adapter-supplied id seed, used when `id` is absent. */
  idSeed?: string;
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  /** The field is known-good; invalid wins when both are set. */
  valid?: boolean;
  /** Several fields that belong together, rendered as a native fieldset. */
  items?: readonly unknown[];
  /** Composed mode: the parts are placed by the host, so they exist even while
   * their text props are empty. */
  parts?: boolean;
};

export type PrimitiveFieldState = {
  controlId: string;
  labelId: string;
  hintId: string;
  errorId: string;
  label: string;
  hint: string;
  error: string;
  required: boolean;
  disabled: boolean;
  invalid: boolean;
  valid: boolean;
  /** Composed mode: empty captions and messages still have elements. */
  composed: boolean;
  /** `items` was given, so the root holds a fieldset instead of a control. */
  set: boolean;
};

export type PrimitiveFieldApi = {
  /** Id the control should carry (`id`). */
  controlId: () => string;
  /** Id of the rendered caption, for `aria-labelledby`. */
  labelId: () => string;
  /** Space-separated hint/error ids for the control's `aria-describedby`. */
  describedBy: () => string;
  /**
   * The naming attributes one element rendered inside the field takes: a
   * control or composite group with no name of its own is named by the label
   * and described by the hint and error. Adapters apply it to every part they
   * render under a field.
   */
  linksFor: (tag: string, attrs: Readonly<Record<string, unknown>>) => FieldLinks;
};

// Field ids must be unique per instance and stable across renders, or a control
// wired to them loses its label the first time the host updates props. A
// creation counter is deterministic; nothing here reads a clock or randomness.
// An adapter that knows a stable seed — React's useId, Solid's createUniqueId —
// supplies `idSeed`, which is what makes a server render and its hydration agree.
let sequence = 0;

function controlIdOf(options: PrimitiveFieldOptions, previous?: string): string {
  if (options.id !== undefined && options.id !== "") {
    return options.id;
  }
  if (options.idSeed !== undefined && options.idSeed !== "") {
    return `ui-field-${options.idSeed}`;
  }
  return previous ?? `ui-field-${(sequence += 1)}`;
}

function stateOf(
  options: PrimitiveFieldOptions,
  previousControlId?: string,
): PrimitiveFieldState {
  const controlId = controlIdOf(options, previousControlId);
  return {
    controlId,
    labelId: `${controlId}-label`,
    hintId: `${controlId}-hint`,
    errorId: `${controlId}-error`,
    label: options.label ?? "",
    hint: options.hint ?? "",
    error: options.error ?? "",
    required: options.required === true,
    disabled: options.disabled === true,
    invalid: options.invalid === true,
    valid: options.valid === true,
    composed: options.parts === true,
    set: Array.isArray(options.items) && options.items.length > 0,
  };
}

/** The caption's description, which carries the association and the guard. */
function labelDescription(state: PrimitiveFieldState): Description {
  return labelParts({
    text: state.label,
    controlId: state.controlId,
    labelId: state.labelId,
    required: state.required,
    disabled: state.disabled,
    slot: "field-label",
    part: "label",
  });
}

export const fieldPrimitive = /* @__PURE__ */ definePrimitive<
  PrimitiveFieldOptions,
  PrimitiveFieldState,
  PrimitiveFieldApi
>({
  name: "field",
  defaults: {
    label: "",
    hint: "",
    error: "",
    required: false,
    disabled: false,
    invalid: false,
    valid: false,
    parts: false,
  },
  options: {
    id: "id",
    idSeed: "id",
    label: "string",
    hint: "string",
    error: "string",
    required: "boolean",
    disabled: "boolean",
    invalid: "boolean",
    valid: "boolean",
    items: "list",
    parts: "boolean",
  },
  state: (options) => stateOf(options),
  sync: (options, state) => stateOf(options, state.controlId),
  api: ({ get }) => {
    const ids = {
      labelId: () => get().labelId,
      describedBy: () => {
        const current = get();
        const described: string[] = [];
        // A composed field's description part holds its own words, which the hint option leaves empty.
        if (current.hint || current.composed) {
          described.push(current.hintId);
        }
        if (current.error) {
          described.push(current.errorId);
        }
        return described.join(" ");
      },
    };
    return {
      controlId: () => get().controlId,
      ...ids,
      linksFor: (tag, attrs) => fieldLinks(tag, attrs, ids),
    };
  },
  slots: (_state) => ({
    root: {
      tag: "div",
      selects: (current) => [
        current.disabled,
        current.invalid,
        current.valid,
        current.required,
        current.set,
      ],
      attrs: (current) => ({
        "data-slot": "field",
        "data-disabled": current.disabled ? "" : undefined,
        "data-invalid": current.invalid ? "" : undefined,
        "data-valid": current.valid && !current.invalid ? "" : undefined,
        "data-required": current.required ? "" : undefined,
        "data-set": current.set ? "" : undefined,
      }),
    },
    // The caption, the two messages and the set's three boxes always exist as
    // parts: a headless adapter decides whether to place them (an empty caption
    // with no text and no composed mode is not rendered), and a host that places
    // `FieldLabel` must find its part here.
    label: {
      tag: "label",
      selects: (current) => [
        current.label,
        current.required,
        current.disabled,
        current.controlId,
        current.labelId,
      ],
      state: (current) => ({
        text: current.label,
        required: current.required,
        disabled: current.disabled,
      }),
      attrs: (current) => labelDescription(current).attrs ?? {},
      on: (current) => labelDescription(current).on ?? {},
    },
    description: {
      tag: "div",
      selects: (current) => [current.hint, current.hintId],
      state: (current) => ({ text: current.hint }),
      attrs: (current) => ({
        id: current.hintId,
        "data-hint": "",
        "data-part": "description",
        "data-slot": "field-description",
      }),
    },
    error: {
      tag: "div",
      selects: (current) => [current.error, current.errorId],
      state: (current) => ({ text: current.error }),
      attrs: (current) => ({
        id: current.errorId,
        "data-error": "",
        "data-part": "error",
        "data-slot": "field-error",
      }),
    },
    set: {
      tag: "fieldset",
      when: (current) => current.set,
      selects: (current) => [current.set, current.disabled, current.hint, current.hintId],
      attrs: (current) => ({
        // A fieldset disables every control inside it natively, which is the one
        // thing a div-shaped group cannot do.
        disabled: current.disabled ? true : undefined,
        // The hint describes the group too, not only each control in it.
        "aria-describedby": current.hint === "" ? undefined : current.hintId,
        "data-part": "set",
        "data-slot": "field-set",
        "data-disabled": current.disabled ? "" : undefined,
      }),
    },
    legend: {
      tag: "legend",
      when: (current) => current.set,
      selects: (current) => [current.set, current.labelId, current.required],
      attrs: (current) => ({
        id: current.labelId,
        "data-part": "legend",
        "data-slot": "field-legend",
        "data-required": current.required ? "" : undefined,
      }),
    },
    group: {
      tag: "div",
      when: (current) => current.set,
      selects: (current) => [current.set],
      attrs: () => ({
        "data-part": "group",
        "data-slot": "field-group",
      }),
    },
  }),
});
