// A text field as a composable DOM behavior. The forms foundation owns the
// rule interpreter and the platform hint table; this binding owns the DOM facts
// they cannot express: label/description/error id wiring, input events, dirty
// and touched lifecycle, validation timing, aria-invalid and the visibility of
// the host's error element. The host still owns the markup, the value itself,
// the label copy and any richer error rendering.
//
// Form-level submission is deliberately outside this binding. `validate({ reveal: true })`
// is the per-field half a form loop calls before it decides whether the form may send;
// server errors arrive through `setErrors()`.
//
// @experimental — the shape may change in any minor release.

import {
  inputHints,
  validateText,
} from "../foundation/forms";
import type {
  FieldError,
  InputKind,
  MessageOverrides,
  TextRule,
  ValidationResult,
  InputHintOptions,
} from "../foundation/forms";
import { createInstanceId } from "../id";

const DEFAULT_CONTROL_SELECTOR = "[data-field-control], input:not([type='hidden']), textarea";
const DEFAULT_LABEL_SELECTOR = "[data-field-label], label";
const DEFAULT_DESCRIPTION_SELECTOR = "[data-field-description]";
const DEFAULT_ERROR_SELECTOR = "[data-field-error]";

/** When validation runs without being asked. */
export type TextFieldValidationTiming = "input" | "blur" | "manual";

/** Options for {@link bindTextField}. */
export interface TextFieldBindingOptions {
  /** Platform keyboard and autofill kind. Omit it for a host-managed plain input. */
  readonly kind?: InputKind;
  /** What the Return key says when `kind` is present. */
  readonly enter?: InputHintOptions["enter"];
  /** An autofill token the host knows better than the kind's default. */
  readonly autocomplete?: string;
  /** Rules interpreted by the forms foundation. */
  readonly rules?: readonly TextRule[];
  /** Translated copy keyed by failure reason. */
  readonly messages?: MessageOverrides;
  /** Validation timing. Defaults to `"blur"`, then revalidates live once an error has been revealed. */
  readonly validateOn?: TextFieldValidationTiming;
  /** Control selector inside the root. Defaults to `[data-field-control]`, a non-hidden input, or textarea. */
  readonly controlSelector?: string;
  /** Label selector inside the root. Defaults to `[data-field-label]` or a label. */
  readonly labelSelector?: string;
  /** Description selector inside the root. Defaults to `[data-field-description]`. */
  readonly descriptionSelector?: string;
  /** Error selector inside the root. Defaults to `[data-field-error]`. */
  readonly errorSelector?: string;
  /** Write the first error message into an error element. Defaults to true; set false when the host renders its own error content. */
  readonly writeMessage?: boolean;
  /** Reports every state change after the DOM facts have been written. */
  readonly onState?: (state: TextFieldState) => void;
}


/** The visible state of one text field. */
export interface TextFieldState {
  readonly value: string;
  readonly initialValue: string;
  readonly dirty: boolean;
  readonly touched: boolean;
  readonly validity: "unknown" | "valid" | "invalid";
  readonly errors: readonly FieldError[];
  /** The first error, whether or not it may currently be shown. */
  readonly error: FieldError | undefined;
  /** The error that may currently be shown. */
  readonly visibleError: FieldError | undefined;
}

/** The handle a text-field binding returns. */
export interface TextFieldBinding {
  /** The control's form field name, or empty string when unnamed. */
  name(): string;
  /** The control currently adopted by the field. */
  control(): HTMLInputElement | HTMLTextAreaElement | undefined;
  /** Moves focus to the control. Returns false when no control is rendered. */
  focus(): boolean;
  /** Current value and validation lifecycle state. */
  state(): TextFieldState;
  /** Runs validation now. Passing `reveal` is the field-level half of a form submit. */
  validate(options?: { readonly reveal?: boolean }): ValidationResult;
  /** Installs errors produced outside the local rules, like a server answer, and reveals them by default. */
  setErrors(errors: readonly FieldError[], options?: { readonly reveal?: boolean }): void;
  /** Returns touched/dirty/validation bookkeeping to the control's current value as its new initial value. */
  reset(): void;
  /** Re-adopts host-rendered elements and rewrites ids, descriptions and state. */
  refresh(): void;
  /** Removes listeners. Written attributes stay the DOM's facts. */
  dispose(): void;
}

function readInitialTokens(element: HTMLElement, attribute: string, initial: WeakMap<HTMLElement, readonly string[]>): readonly string[] {
  let tokens = initial.get(element);
  if (tokens === undefined) {
    tokens = (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean);
    initial.set(element, tokens);
  }
  return tokens;
}

function writeInputHints(control: HTMLElement, options: TextFieldBindingOptions): void {
  if (options.kind === undefined || !(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)) {
    return;
  }
  const hints = inputHints(options.kind, {
    ...(options.enter === undefined ? {} : { enter: options.enter }),
    ...(options.autocomplete === undefined ? {} : { autocomplete: options.autocomplete }),
  });
  control.setAttribute("autocomplete", hints.autocomplete);
  control.setAttribute("inputmode", hints.inputmode);
  control.setAttribute("enterkeyhint", hints.enterkeyhint);
  control.setAttribute("autocapitalize", hints.autocapitalize);
  control.setAttribute("autocorrect", hints.autocorrect);
  control.setAttribute("spellcheck", hints.spellcheck ? "true" : "false");
}

function setHidden(element: HTMLElement, hidden: boolean): void {
  element.toggleAttribute("hidden", hidden);
}

/**
 * Binds the text field inside one host-rendered root.
 *
 * Creation wires listeners but does not validate: a required empty field is not
 * invalid before the person or the form has asked the question. Input clears a
 * stale answer, blur answers it, and once an error has been revealed typing
 * answers it again immediately. That timing is what keeps a required field
 * quiet on first render without leaving an old error over corrected text.
 */
export function bindTextField(root: HTMLElement, options: TextFieldBindingOptions = {}): TextFieldBinding {
  const controlSelector = options.controlSelector ?? DEFAULT_CONTROL_SELECTOR;
  const labelSelector = options.labelSelector ?? DEFAULT_LABEL_SELECTOR;
  const descriptionSelector = options.descriptionSelector ?? DEFAULT_DESCRIPTION_SELECTOR;
  const errorSelector = options.errorSelector ?? DEFAULT_ERROR_SELECTOR;
  const timing = options.validateOn ?? "blur";
  const instanceId = createInstanceId("text-field");
  const initialDescriptions = new WeakMap<HTMLElement, readonly string[]>();
  const initialLabels = new WeakMap<HTMLElement, readonly string[]>();

  let initialValue = control()?.value ?? "";
  let dirty = false;
  let touched = false;
  let revealed = false;
  let validity: TextFieldState["validity"] = "unknown";
  let errors: readonly FieldError[] = [];
  let errorsAreExternal = false;
  let disposed = false;

  function control(): HTMLInputElement | HTMLTextAreaElement | undefined {
    const element = root.querySelector<HTMLElement>(controlSelector);
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      return element;
    }
    return undefined;
  }

  function validateNow(): ValidationResult {
    return validateText(control()?.value ?? "", options.rules ?? [], options.messages ?? {});
  }

  function currentState(): TextFieldState {
    const value = control()?.value ?? "";
    const visible = validity === "invalid" && (touched || revealed) ? errors[0] : undefined;
    return {
      value,
      initialValue,
      dirty,
      touched,
      validity,
      errors,
      error: errors[0],
      visibleError: visible,
    };
  }

  function write(): void {
    const element = control();
    const state = currentState();
    root.toggleAttribute("data-dirty", state.dirty);
    root.toggleAttribute("data-touched", state.touched);
    root.toggleAttribute("data-invalid", state.visibleError !== undefined);
    root.setAttribute("data-validity", state.validity);
    if (element === undefined) {
      options.onState?.(state);
      return;
    }

    if (element.id === "") {
      element.id = `${instanceId}-control`;
    }
    writeInputHints(element, options);

    const label = root.querySelector<HTMLElement>(labelSelector);
    let internalLabelId: string | undefined;
    if (label !== null) {
      if (label instanceof HTMLLabelElement) {
        if (!label.contains(element)) {
          label.htmlFor = element.id;
        }
      } else {
        if (label.id === "") {
          label.id = `${instanceId}-label`;
        }
        internalLabelId = label.id;
      }
    }
    const labelTokens = [
      ...readInitialTokens(element, "aria-labelledby", initialLabels),
      ...(internalLabelId === undefined ? [] : [internalLabelId]),
    ];
    if (labelTokens.length > 0) {
      element.setAttribute("aria-labelledby", [...new Set(labelTokens)].join(" "));
    } else {
      element.removeAttribute("aria-labelledby");
    }

    const description = root.querySelector<HTMLElement>(descriptionSelector);
    const descriptionIds: string[] = [];
    if (description !== null) {
      if (description.id === "") {
        description.id = `${instanceId}-description`;
      }
      descriptionIds.push(description.id);
    }

    const errorElement = root.querySelector<HTMLElement>(errorSelector);
    if (errorElement !== null) {
      if (errorElement.id === "") {
        errorElement.id = `${instanceId}-error`;
      }
      const visible = state.visibleError;
      setHidden(errorElement, visible === undefined);
      if (visible === undefined) {
        errorElement.removeAttribute("data-reason");
      } else {
        errorElement.setAttribute("data-reason", visible.reason);
        if (options.writeMessage !== false && errorElement.textContent !== visible.message) {
          errorElement.textContent = visible.message;
        }
      }
      if (visible !== undefined) {
        descriptionIds.push(errorElement.id);
      }
    }

    const inherited = readInitialTokens(element, "aria-describedby", initialDescriptions);
    const describedBy = [...new Set([...inherited, ...descriptionIds])].join(" ");
    if (describedBy === "") {
      element.removeAttribute("aria-describedby");
    } else {
      element.setAttribute("aria-describedby", describedBy);
    }

    const invalid = state.validity === "invalid";
    if (invalid) {
      element.setAttribute("aria-invalid", "true");
    } else {
      element.removeAttribute("aria-invalid");
    }
    element.toggleAttribute("data-invalid", state.visibleError !== undefined);
    element.toggleAttribute("data-dirty", state.dirty);
    element.toggleAttribute("data-touched", state.touched);
    options.onState?.(state);
  }

  function clearAnswer(): void {
    validity = "unknown";
    errors = [];
  }

  function commitValidation(result: ValidationResult): void {
    errorsAreExternal = false;
    validity = result.valid ? "valid" : "invalid";
    errors = result.errors;
  }

  const onInput = (event: Event): void => {
    if (event.target !== control()) return;
    dirty = (control()?.value ?? "") !== initialValue;
    const hadExternalErrors = errorsAreExternal;
    errorsAreExternal = false;
    clearAnswer();
    if (!hadExternalErrors && (timing === "input" || revealed || touched)) {
      const result = validateNow();
      commitValidation(result);
      if (timing === "input" && !result.valid) {
        revealed = true;
      }
    }
    write();
  };

  const onFocusOut = (event: FocusEvent): void => {
    if (event.target !== control()) return;
    touched = true;
    if (timing !== "manual") {
      commitValidation(validateNow());
    }
    write();
  };

  root.addEventListener("input", onInput);
  root.addEventListener("focusout", onFocusOut);
  write();

  return {
    name() {
      return control()?.name ?? "";
    },
    control,
    focus() {
      const element = control();
      if (element === undefined) return false;
      element.focus();
      return element.ownerDocument.activeElement === element;
    },
    state: currentState,
    validate(validateOptions = {}) {
      if (validateOptions.reveal === true) {
        revealed = true;
      }
      const result = validateNow();
      commitValidation(result);
      write();
      return result;
    },
    setErrors(nextErrors, setOptions = {}) {
      errorsAreExternal = nextErrors.length > 0;
      validity = nextErrors.length === 0 ? "valid" : "invalid";
      errors = nextErrors;
      if (setOptions.reveal !== false) {
        revealed = true;
      }
      write();
    },
    reset() {
      initialValue = control()?.value ?? "";
      dirty = false;
      touched = false;
      revealed = false;
      errorsAreExternal = false;
      clearAnswer();
      write();
    },
    refresh() {
      dirty = (control()?.value ?? "") !== initialValue;
      write();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeEventListener("input", onInput);
      root.removeEventListener("focusout", onFocusOut);
    },
  };
}
