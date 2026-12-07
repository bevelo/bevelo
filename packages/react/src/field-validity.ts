// The validity a `<Field>` reads from the control it holds: whether the browser's
// own validation found a problem, which of its flags is set, and its message.
// A submit that the browser blocks reveals the problem, and the control's
// later input keeps it current. A form-associated custom element inside the
// field, from any library, counts too.
//
// Internal: not exported from any public subpath.

import { createContext, useLayoutEffect, useEffect, useState } from "react";
import type { MutableRefObject } from "react";

/** The browser's validity flags a `FieldError` may match. */
export const VALIDITY_KEYS = [
  "valueMissing",
  "typeMismatch",
  "patternMismatch",
  "tooLong",
  "tooShort",
  "rangeUnderflow",
  "rangeOverflow",
  "stepMismatch",
  "badInput",
  "customError",
] as const;

/** One of the browser's validity flags. */
export type ValidityKey = (typeof VALIDITY_KEYS)[number];

/** What the field's control reports about its own validity. */
export type ControlValidity = {
  /** Whether a blocked submit or an `invalid` event revealed the problem. */
  readonly revealed: boolean;
  /** Whether the browser's validation passes. A control it does not check passes. */
  readonly valid: boolean;
  /** The flags that are set, by name. */
  readonly flags: Readonly<Partial<Record<ValidityKey, boolean>>>;
  /** The browser's message for the current problem. */
  readonly message: string;
  /** Whether the control itself is required. */
  readonly required: boolean;
};

const PASSING: ControlValidity = { revealed: false, valid: true, flags: {}, message: "", required: false };

/** The control the field last pointed at, read back by id. */
function controlOf(id: string | undefined): HTMLElement | null {
  if (id === undefined || id === "" || typeof document === "undefined") {
    return null;
  }
  const element = document.getElementById(id);
  if (element === null) {
    return null;
  }
  // A button has a `validity` too, but it never validates, so it is not the field's control.
  if ("validity" in element && (element as { willValidate?: boolean }).willValidate !== false) {
    return element as HTMLElement;
  }
  // A button-shaped checkbox holds its form control beside the button, inside the same field.
  const inField = element.closest<HTMLElement>('[data-slot="field"]')?.querySelector<HTMLElement>("input, select, textarea");
  return inField ?? null;
}

/** Whether an element is a form-associated custom element that validates. */
function isCustomControl(element: Element): element is HTMLElement {
  return element.localName.includes("-") && "validity" in element && (element as { willValidate?: boolean }).willValidate === true;
}

/**
 * The element whose validity is the field's: its own control, unless that one
 * passes and a custom element in the same field does not.
 */
function problemOf(control: HTMLElement | null, field: HTMLElement | null): HTMLElement | null {
  const passes = (element: HTMLElement): boolean => {
    const { willValidate, validity } = element as HTMLInputElement;
    return !willValidate || validity.valid;
  };
  if (field === null || (control !== null && !passes(control))) {
    return control;
  }
  for (const element of field.getElementsByTagName("*")) {
    if (isCustomControl(element) && !passes(element) && element.closest('[data-slot="field"]') === field) {
      return element;
    }
  }
  return control;
}

/** The validity the control reports now, keeping whether it was revealed. */
function readControl(element: HTMLElement | null, revealed: boolean): ControlValidity {
  if (element === null) {
    return revealed ? { ...PASSING, revealed } : PASSING;
  }
  const control = element as HTMLInputElement;
  if (!control.willValidate) {
    return { ...PASSING, revealed };
  }
  const state = control.validity;
  const flags: Partial<Record<ValidityKey, boolean>> = {};
  for (const key of VALIDITY_KEYS) {
    if (state[key]) {
      flags[key] = true;
    }
  }
  return {
    revealed,
    valid: state.valid,
    flags,
    message: state.valid ? "" : control.validationMessage,
    required: control.required === true,
  };
}

function same(a: ControlValidity, b: ControlValidity): boolean {
  if (a.revealed !== b.revealed || a.valid !== b.valid || a.message !== b.message || a.required !== b.required) {
    return false;
  }
  return VALIDITY_KEYS.every((key) => (a.flags[key] === true) === (b.flags[key] === true));
}

/** What a `FieldError` decides its own visibility from, and what its default text is. */
export type FieldValidity = {
  /** The `invalid` the field was given, when the host decides it. */
  readonly external: boolean | undefined;
  /** Whether the problem shows: the host's `invalid`, else a revealed problem. */
  readonly shown: boolean;
  /** Whether the field is invalid, by the host or by the browser's validation. */
  readonly bad: boolean;
  readonly disabled: boolean;
  /** The `error` the host passed, which shows whatever the validity. */
  readonly explicit: string;
  readonly flags: Readonly<Partial<Record<ValidityKey, boolean>>>;
};

/** The field's validity, published to its error parts. */
export const FieldValidityContext = createContext<FieldValidity | null>(null);

/** Whether an error part shows, by its `match`, the way the browser's validation reads it. */
export function errorShown(match: boolean | ValidityKey | undefined, validity: FieldValidity | null): boolean {
  if (typeof match === "boolean") {
    return match;
  }
  if (validity === null) {
    return true;
  }
  const validityShown = validity.shown && validity.bad && !validity.disabled;
  if (typeof match === "string") {
    return validityShown && validity.external === undefined && validity.flags[match] === true;
  }
  return validity.explicit !== "" || validityShown;
}

/**
 * The control's validity, kept current while the field is mounted.
 *
 * The control is found by the id the field gives it, which is read from `idRef`
 * after the field renders, so the listeners always name the current control.
 * `fieldRef` is the field's element, searched for custom elements.
 */
export function useControlValidity(
  idRef: MutableRefObject<string | undefined>,
  fieldRef: MutableRefObject<HTMLElement | null>,
): ControlValidity {
  const [state, setState] = useState<ControlValidity>(PASSING);

  const update = (reveal: boolean) => {
    const element = problemOf(controlOf(idRef.current), fieldRef.current);
    setState((previous) => {
      const next = readControl(element, previous.revealed || reveal);
      return same(previous, next) ? previous : next;
    });
  };

  // A render can change the control or the rules it checks, so every commit reads it again.
  useLayoutEffect(() => {
    update(false);
  });

  useEffect(() => {
    const onEvent = (event: Event) => {
      const target = event.target;
      const own = target !== null && controlOf(idRef.current) === target;
      const custom =
        target instanceof Element &&
        isCustomControl(target) &&
        fieldRef.current !== null &&
        target.closest('[data-slot="field"]') === fieldRef.current;
      if (!own && !custom) {
        return;
      }
      update(event.type === "invalid");
      // Bubbling events run after the control's own handlers, but a control may
      // set its message a render later, so the validity is read again after that.
      setTimeout(() => update(false));
    };
    // A form reset hides a revealed problem, and the control reads its cleared value after the reset.
    const onReset = (event: Event) => {
      const element = controlOf(idRef.current) as HTMLInputElement | null;
      const form = element === null ? fieldRef.current?.closest("form") : element.form;
      if (form !== event.target) {
        return;
      }
      setState((previous) => (previous.revealed ? { ...previous, revealed: false } : previous));
      setTimeout(() => update(false));
    };
    // `invalid` does not bubble, so it is listened for in the capture phase.
    document.addEventListener("invalid", onEvent, true);
    const bubbling = ["input", "change", "focusout"] as const;
    for (const type of bubbling) {
      document.addEventListener(type, onEvent);
    }
    document.addEventListener("reset", onReset);
    return () => {
      document.removeEventListener("invalid", onEvent, true);
      for (const type of bubbling) {
        document.removeEventListener(type, onEvent);
      }
      document.removeEventListener("reset", onReset);
    };
    // `update` reads only the ref and setState, so the listeners stay valid across renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return state;
}
