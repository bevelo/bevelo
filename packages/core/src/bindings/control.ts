// The DOM bindings for the forms foundation. controlState is pure: it answers
// "which attributes express these flags" and documents three traps (indeterminate
// outranks checked, read-only on a checkable has no native spelling, checked and
// indeterminate are live properties rather than attributes). These bindings own
// the traps' DOM side: property writing, the activation guard a non-native
// control needs, and the hidden carrier input a form submission reads.
//
// Internal module: not a public subpath.

import { controlState, isEditable } from "../foundation/forms/control";
import type { ControlFlags, ControlRole } from "../foundation/forms/control";
import { formValueCarrier } from "../foundation/forms/submit";
import type { FormValueCarrier } from "../foundation/forms/submit";

/** Options for {@link bindControl}. */
export interface ControlBindingOptions {
  readonly role: ControlRole;
  /** Initial flags. Everything optional; absent means false. */
  readonly flags?: ControlFlags;
}

/** The handle a control binding returns. */
export interface ControlBinding {
  /** Re-expresses the control for new flags; omitted flags keep their value. */
  update(flags: ControlFlags): void;
  /** Whether the control can currently be changed by the person. */
  editable(): boolean;
  /** Tears the activation guard down. Written attributes stay the host's. */
  dispose(): void;
}

function writeAttributes(element: HTMLElement, attributes: Readonly<Record<string, string | boolean | undefined>>, previous: Readonly<Record<string, string | boolean | undefined>>): void {
  for (const key of Object.keys(previous)) {
    if (!(key in attributes)) {
      element.removeAttribute(key);
    }
  }
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) {
      element.removeAttribute(key);
    } else if (value === true) {
      element.setAttribute(key, "");
    } else {
      element.setAttribute(key, value);
    }
  }
}

/**
 * Binds one control element to the forms foundation.
 *
 * Two things only a binding can do:
 *
 * - `checked` and `indeterminate` are written as live DOM properties on a
 *   native input. Attributes with those names do nothing after the parser, so
 *   a host spreading the attribute record alone ships a control that never
 *   checks.
 * - A non-native control (a div with role="switch") has no browser guard: a
 *   click on a disabled one still fires. The binding consumes activation
 *   events while the control is not editable, which is the behavior a native
 *   input gets for free.
 */
export function bindControl(element: HTMLElement, options: ControlBindingOptions): ControlBinding {
  let flags: ControlFlags = { ...options.flags };
  let written: Readonly<Record<string, string | boolean | undefined>> = {};

  function apply(): void {
    const state = controlState(options.role, flags);
    writeAttributes(element, state.attributes, written);
    written = state.attributes;
    if (element instanceof HTMLInputElement) {
      element.checked = state.checked;
      element.indeterminate = state.indeterminate;
    }
  }

  const guard = (event: Event): void => {
    if (isEditable(controlState(options.role, flags))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  element.addEventListener("click", guard, true);
  apply();

  return {
    update(next) {
      flags = { ...flags, ...next };
      apply();
    },
    editable() {
      return isEditable(controlState(options.role, flags));
    },
    dispose() {
      element.removeEventListener("click", guard, true);
    },
  };
}

/** The handle a form-carrier binding returns. */
export interface FormCarrierBinding {
  /** Re-syncs the carrier for new options. */
  update(options: FormValueCarrier): void;
  /** The carrier input, or undefined while the field is unnamed. */
  input(): HTMLInputElement | undefined;
  /** Removes the carrier. The host element is untouched. */
  dispose(): void;
}

/**
 * Keeps a hidden companion input inside the host element's parent, so a native
 * form submission reads what a custom control shows. The binding creates the
 * input when the field gains a name and removes it when the name goes away —
 * an unnamed input submits nothing, so its presence would be noise.
 */
export function bindFormCarrier(host: HTMLElement, options: FormValueCarrier): FormCarrierBinding {
  let current = options;
  let carrier: HTMLInputElement | undefined;

  function apply(): void {
    const attributes = formValueCarrier(current);
    if (attributes === null) {
      carrier?.remove();
      carrier = undefined;
      return;
    }
    if (carrier === undefined) {
      carrier = document.createElement("input");
      host.insertAdjacentElement("afterend", carrier);
    }
    for (const [key, value] of Object.entries(attributes)) {
      if (value === undefined) {
        carrier.removeAttribute(key);
      } else if (value === true) {
        carrier.setAttribute(key, "");
      } else {
        carrier.setAttribute(key, String(value));
      }
    }
    if (current.type !== "hidden") {
      carrier.checked = current.checked === true;
    }
  }

  apply();

  return {
    update(next) {
      current = next;
      apply();
    },
    input() {
      return carrier;
    },
    dispose() {
      carrier?.remove();
      carrier = undefined;
    },
  };
}
