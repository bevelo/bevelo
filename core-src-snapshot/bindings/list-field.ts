// A choice/list field as a composable DOM behavior. bindRadioGroup or the
// host's checkbox controls own the value gestures; this field owns the forms
// lifecycle around that value: dirty/touched bookkeeping, validateList rules,
// label/description/error wiring, aria-invalid, server-error replacement and
// the FormFieldController surface bindForm already understands.
//
// @experimental — the shape may change in any minor release.

import { validateList, valuesMatch } from "../foundation/forms";
import type { FieldError, ListRule, MessageOverrides, ValidationResult } from "../foundation/forms";
import { createInstanceId } from "../id";

const DEFAULT_CONTROL_SELECTOR = "[data-field-control], [role='radiogroup'], [role='group'], select, input:not([type='hidden'])";
const DEFAULT_LABEL_SELECTOR = "[data-field-label], label";
const DEFAULT_DESCRIPTION_SELECTOR = "[data-field-description]";
const DEFAULT_ERROR_SELECTOR = "[data-field-error]";

/** When list-field validation runs without being asked. */
export type ListFieldValidationTiming = "change" | "blur" | "manual";

/** Options for {@link bindListField}. */
export interface ListFieldBindingOptions {
  /** Host value: one scalar choice or a list of checked values. Empty string means no choice. A getter is re-read after gestures and on refresh. */
  readonly value?: string | readonly string[] | (() => string | readonly string[] | undefined);
  /** Rules interpreted by the forms foundation's validateList. */
  readonly rules?: readonly ListRule[];
  /** Translated copy keyed by failure reason. */
  readonly messages?: MessageOverrides;
  /** Validation timing. Defaults to change, then revalidates live once an error has been revealed. */
  readonly validateOn?: ListFieldValidationTiming;
  /** Form name when the control does not carry one, or a getter for dynamic forms. */
  readonly name?: string | (() => string);
  /** Control or group selector inside the root. */
  readonly controlSelector?: string;
  readonly labelSelector?: string;
  readonly descriptionSelector?: string;
  readonly errorSelector?: string;
  /** Write the first error message into the error element. Defaults to true. */
  readonly writeMessage?: boolean;
  readonly onState?: (state: ListFieldState) => void;
}

/** The visible state of one choice/list field. */
export interface ListFieldState {
  readonly value: readonly string[];
  readonly initialValue: readonly string[];
  readonly dirty: boolean;
  readonly touched: boolean;
  readonly validity: "unknown" | "valid" | "invalid";
  readonly errors: readonly FieldError[];
  readonly error: FieldError | undefined;
  readonly visibleError: FieldError | undefined;
}

/** The handle a list-field binding returns. */
export interface ListFieldBinding {
  name(): string;
  control(): HTMLElement | undefined;
  focus(): boolean;
  state(): ListFieldState;
  validate(options?: { readonly reveal?: boolean }): ValidationResult;
  setErrors(errors: readonly FieldError[], options?: { readonly reveal?: boolean }): void;
  reset(): void;
  refresh(): void;
  dispose(): void;
}

function normalize(value: string | readonly string[] | undefined): readonly string[] {
  if (value === undefined || value === "") return [];
  return typeof value === "string" ? [value] : [...value];
}

function readInitialTokens(element: HTMLElement, attribute: string, initial: WeakMap<HTMLElement, readonly string[]>): readonly string[] {
  let tokens = initial.get(element);
  if (tokens === undefined) {
    tokens = (element.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean);
    initial.set(element, tokens);
  }
  return tokens;
}

/**
 * Binds one host-rendered choice field. A controlled host applies its value
 * after the gesture and calls refresh(); uncontrolled DOM controls are read
 * directly after the same event.
 */
export function bindListField(root: HTMLElement, options: ListFieldBindingOptions = {}): ListFieldBinding {
  const controlSelector = options.controlSelector ?? DEFAULT_CONTROL_SELECTOR;
  const labelSelector = options.labelSelector ?? DEFAULT_LABEL_SELECTOR;
  const descriptionSelector = options.descriptionSelector ?? DEFAULT_DESCRIPTION_SELECTOR;
  const errorSelector = options.errorSelector ?? DEFAULT_ERROR_SELECTOR;
  const timing = options.validateOn ?? "change";
  const instanceId = createInstanceId("list-field");
  const initialDescriptions = new WeakMap<HTMLElement, readonly string[]>();
  const initialLabels = new WeakMap<HTMLElement, readonly string[]>();

  const readValue = () => normalize(typeof options.value === "function" ? options.value() : options.value);
  let initialValue = readValue();
  let lastValue = initialValue;
  let dirty = false;
  let touched = false;
  let revealed = false;
  let validity: ListFieldState["validity"] = "unknown";
  let errors: readonly FieldError[] = [];
  let errorsAreExternal = false;
  let disposed = false;

  function control(): HTMLElement | undefined {
    return root.querySelector<HTMLElement>(controlSelector) ?? undefined;
  }

  function validateNow(): ValidationResult {
    return validateList(readValue(), options.rules ?? [], options.messages ?? {});
  }

  function currentState(): ListFieldState {
    const visible = validity === "invalid" && (touched || revealed) ? errors[0] : undefined;
    return {
      value: readValue(),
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
    if (element.id === "") element.id = `${instanceId}-control`;

    const label = root.querySelector<HTMLElement>(labelSelector);
    let labelId: string | undefined;
    if (label !== null) {
      if (label instanceof HTMLLabelElement && (element instanceof HTMLInputElement || element instanceof HTMLSelectElement)) {
        if (!label.contains(element)) label.htmlFor = element.id;
      } else {
        if (label.id === "") label.id = `${instanceId}-label`;
        labelId = label.id;
      }
    }
    const labelTokens = [
      ...readInitialTokens(element, "aria-labelledby", initialLabels),
      ...(labelId === undefined ? [] : [labelId]),
    ];
    if (labelTokens.length > 0) element.setAttribute("aria-labelledby", [...new Set(labelTokens)].join(" "));
    else element.removeAttribute("aria-labelledby");

    const descriptionIds: string[] = [];
    const description = root.querySelector<HTMLElement>(descriptionSelector);
    if (description !== null) {
      if (description.id === "") description.id = `${instanceId}-description`;
      descriptionIds.push(description.id);
    }
    const errorElement = root.querySelector<HTMLElement>(errorSelector);
    if (errorElement !== null) {
      if (errorElement.id === "") errorElement.id = `${instanceId}-error`;
      const visible = state.visibleError;
      errorElement.toggleAttribute("hidden", visible === undefined);
      if (visible === undefined) {
        errorElement.removeAttribute("data-reason");
      } else {
        errorElement.setAttribute("data-reason", visible.reason);
        if (options.writeMessage !== false && errorElement.textContent !== visible.message) {
          errorElement.textContent = visible.message;
        }
        descriptionIds.push(errorElement.id);
      }
    }
    const inherited = readInitialTokens(element, "aria-describedby", initialDescriptions);
    const describedBy = [...new Set([...inherited, ...descriptionIds])].join(" ");
    if (describedBy === "") element.removeAttribute("aria-describedby");
    else element.setAttribute("aria-describedby", describedBy);

    if (state.validity === "invalid") element.setAttribute("aria-invalid", "true");
    else element.removeAttribute("aria-invalid");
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

  function syncValueLifecycle(validateChange: boolean): void {
    const next = readValue();
    const changed = !valuesMatch(next, lastValue);
    dirty = !valuesMatch(next, initialValue);
    if (!changed) {
      write();
      return;
    }
    lastValue = next;
    const hadExternalErrors = errorsAreExternal;
    errorsAreExternal = false;
    clearAnswer();
    if (!hadExternalErrors && validateChange && (timing === "change" || revealed || touched)) {
      const result = validateNow();
      commitValidation(result);
      if (timing === "change" && !result.valid) revealed = true;
    }
    write();
  }

  const onGesture = (): void => {
    syncValueLifecycle(true);
  };

  const onFocusOut = (event: FocusEvent): void => {
    if (!(event.target instanceof Node) || !root.contains(event.target)) return;
    if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return;
    touched = true;
    if (timing !== "manual") commitValidation(validateNow());
    write();
  };

  root.addEventListener("change", onGesture);
  root.addEventListener("input", onGesture);
  root.addEventListener("click", onGesture);
  root.addEventListener("keydown", onGesture);
  root.addEventListener("focusout", onFocusOut);
  write();

  return {
    name() {
      if (options.name !== undefined) return typeof options.name === "function" ? options.name() : options.name;
      const element = control();
      if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement) return element.name;
      return root.querySelector<HTMLInputElement>("input[name]")?.name ?? "";
    },
    control,
    focus() {
      const element = control();
      if (element === undefined) return false;
      const target = element.tabIndex >= 0
        ? element
        : element.querySelector<HTMLElement>('[tabindex="0"], input:not([type="hidden"]), select, button') ?? element;
      target.focus();
      return target.ownerDocument.activeElement === target;
    },
    state: currentState,
    validate(validateOptions = {}) {
      if (validateOptions.reveal === true) revealed = true;
      const result = validateNow();
      commitValidation(result);
      write();
      return result;
    },
    setErrors(nextErrors, setOptions = {}) {
      errorsAreExternal = nextErrors.length > 0;
      validity = nextErrors.length === 0 ? "valid" : "invalid";
      errors = nextErrors;
      if (setOptions.reveal !== false) revealed = true;
      write();
    },
    reset() {
      initialValue = readValue();
      lastValue = initialValue;
      dirty = false;
      touched = false;
      revealed = false;
      errorsAreExternal = false;
      clearAnswer();
      write();
    },
    refresh() {
      syncValueLifecycle(false);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeEventListener("change", onGesture);
      root.removeEventListener("input", onGesture);
      root.removeEventListener("click", onGesture);
      root.removeEventListener("keydown", onGesture);
      root.removeEventListener("focusout", onFocusOut);
    },
  };
}
