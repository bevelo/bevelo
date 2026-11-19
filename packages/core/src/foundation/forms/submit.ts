// The form value carrier: the hidden companion input a control renders so a
// native form submission reads the state the component shows.
//
// The policy is one shape for every control that needs it: the carrier exists
// only when the host names the field (an unnamed input submits nothing, so the
// element would be noise), it is hidden from the accessibility tree and out of
// the tab order (it is a companion, not a second control), and it carries
// exactly the attributes a form reads — `type`, `name`, `value`, `checked`,
// `disabled`. What the carrier's `type` means:
//
//   "checkbox"  submits the checked state, like switch's companion
//   "hidden"    submits `value` unconditionally, like number-input's
//
// A control whose visible element is itself a native input (checkbox) does not
// use this: its input is the control, not a carrier.
//
// Pure — returns the attribute record; the component owns the Description.
//
// @experimental — the shape may change in any minor release; it becomes @stable when a component ships on it.

/** What a form value carrier needs to know. */
export interface FormValueCarrier {
  /** Form field name. Empty means the control submits nothing. */
  readonly name: string;
  /** `"checkbox"`/`"radio"` submit checked state; `"hidden"` submits `value`. */
  readonly type: "checkbox" | "radio" | "hidden";
  /** The submitted value. Omit for the checkbox "on" default. */
  readonly value?: string | undefined;
  /** For `"checkbox"`: the state the form reads. */
  readonly checked?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  /** The component's `data-slot` hook, e.g. `"switch-input"`. */
  readonly slot: string;
}

/**
 * The carrier's attributes, or `null` when the field is unnamed.
 *
 * `hidden` is set only for `"checkbox"`: a `type="hidden"` input is already
 * invisible, and the attribute would be noise. `data-form-value` marks the
 * element for tests and agents looking for what a form will submit.
 */
export function formValueCarrier(
  options: FormValueCarrier,
): Record<string, string | number | boolean | undefined> | null {
  if (options.name === "") {
    return null;
  }
  return {
    type: options.type,
    hidden: options.type === "hidden" ? undefined : true,
    "aria-hidden": "true",
    tabindex: -1,
    name: options.name,
    value: options.value,
    checked: options.type === "hidden" ? undefined : options.checked,
    disabled: options.disabled === true ? true : undefined,
    "data-form-value": "",
    "data-slot": options.slot,
  };
}
