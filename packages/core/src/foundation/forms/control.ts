// Forms is a foundation domain: the flags a form control is given (checked,
// disabled, read-only, required) and the state an actual element has to carry to
// express them. The mapping is not obvious — a native checkbox has no read-only
// state, `checked` and `indeterminate` are live DOM properties rather than
// attributes, and an element with a role needs the ARIA spelling instead of the
// native one — so it lives here once, tested, instead of in every control.
//
// The alternative was each component writing its own aria/data attributes: that
// is how the checkbox in one component ends up `aria-disabled="true"` while the
// switch beside it uses the native `disabled` attribute, and one of them is
// skipped by Tab and the other is not.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

/** The roles a form control can take. */
export type ControlRole = "checkbox" | "switch" | "radio" | "textbox" | "spinbutton";

/** What a checkable control reports, including the third state a checkbox has
 * and a switch does not. */
export type CheckState = "checked" | "unchecked" | "mixed";

/** What the host tells the control. Everything is optional: an absent flag is
 * false, which is how a prop with `boolean(false)` arrives. */
export interface ControlFlags {
  readonly checked?: boolean;
  /** A checkbox's third state: its value is neither on nor off. */
  readonly indeterminate?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly invalid?: boolean;
  /** The element is a real `input`/`textarea`, so the flags that have native
   * forms use them; otherwise every flag becomes an ARIA attribute. */
  readonly native?: boolean;
}

/** What an element needs to express the flags it was given. */
export interface ControlState {
  /** The tri-state a checkable control is in; undefined for a text control. */
  readonly check: CheckState | undefined;
  readonly disabled: boolean;
  readonly readOnly: boolean;
  readonly required: boolean;
  /** Live DOM state on a native input: `checked` and `indeterminate` are
   * properties, and setting them as attributes does nothing. */
  readonly checked: boolean;
  readonly indeterminate: boolean;
  /** Attributes to spread on the element: native ones where they exist, ARIA
   * ones where they do not, plus the `data-` hooks a stylesheet reads. */
  readonly attributes: Readonly<Record<string, string | boolean | undefined>>;
}

function isCheckable(role: ControlRole): boolean {
  return role === "checkbox" || role === "switch" || role === "radio";
}

/**
 * The state one control element needs for the flags it was given.
 *
 * Three decisions are worth knowing about, because each one is a bug in the
 * naive mapping:
 *
 * - `indeterminate` outranks `checked`. A partially checked checkbox is
 *   "mixed" even while some of its items are checked; that is what the third
 *   state means.
 * - Read-only on a checkable control becomes `aria-disabled`, not the native
 *   `disabled` attribute. A native checkbox ignores `readonly`, and using
 *   `disabled` instead would take the control out of the tab order and stop its
 *   label being announced — a read-only control must still be reachable.
 * - A native element gets `disabled`/`required`/`readonly` attributes; an
 *   element with a role gets `aria-disabled`/`aria-required`/`aria-readonly`,
 *   which is the only spelling an assistive technology reads for a `<button
 *   role="checkbox">`.
 */
export function controlState(
  role: ControlRole,
  flags: ControlFlags = {},
): ControlState {
  const checkable = isCheckable(role);
  const native = flags.native === true;
  const disabled = flags.disabled === true;
  const readOnly = flags.readOnly === true;
  const required = flags.required === true;
  const invalid = flags.invalid === true;
  const indeterminate = checkable && flags.indeterminate === true;
  const checked = checkable && flags.checked === true;
  const check: CheckState | undefined = !checkable
    ? undefined
    : indeterminate
      ? "mixed"
      : checked
        ? "checked"
        : "unchecked";

  const attributes: Record<string, string | boolean | undefined> = {};
  if (checkable) {
    // A role needs the ARIA state; a native input needs the property, which is
    // returned above. Both are written when both are true, because a wrapper
    // that carries the role is often around the input.
    attributes["aria-checked"] =
      check === "mixed" ? "mixed" : check === "checked" ? "true" : "false";
    attributes["data-state"] = check;
  }
  if (disabled) {
    attributes["data-disabled"] = "";
    if (native) {
      attributes.disabled = true;
    } else {
      attributes["aria-disabled"] = "true";
    }
  }
  if (readOnly) {
    if (checkable) {
      // No native spelling exists for this one.
      attributes["aria-disabled"] = "true";
      attributes["data-readonly"] = "";
    } else if (native) {
      attributes.readonly = true;
      attributes["data-readonly"] = "";
    } else {
      attributes["aria-readonly"] = "true";
      attributes["data-readonly"] = "";
    }
  }
  if (required) {
    if (native) {
      attributes.required = true;
    } else {
      attributes["aria-required"] = "true";
    }
  }
  if (invalid) {
    attributes["aria-invalid"] = "true";
    attributes["data-invalid"] = "";
  }
  return {
    check,
    disabled,
    readOnly,
    required,
    checked,
    indeterminate,
    attributes,
  };
}

/** Whether the control the flags describe can be changed by the person. */
export function isEditable(state: ControlState): boolean {
  return !state.disabled && !state.readOnly;
}
