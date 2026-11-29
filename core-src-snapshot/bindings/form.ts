// Form-level validation orchestration as a composable DOM behavior. Individual
// fields own their own validation lifecycle (`bindTextField` is the first such
// field); this binding owns the facts only the form can know: submit order,
// whether the invalid answer stops submission, which invalid field comes first
// in the page, and the task timing of a native reset. It does not own values,
// validation rules or what a valid submission means.
//
// @experimental — the shape may change in any minor release.

import type { ValidationResult } from "../foundation/forms";

/** The per-field surface a form can coordinate. `bindTextField` satisfies it structurally. */
export interface FormFieldController {
  /** The field's form name, used in reports. */
  name(): string;
  /** The field's focusable control, when rendered. */
  control(): HTMLElement | undefined;
  /** Runs validation. `reveal` is true for a submit attempt. */
  validate(options?: { readonly reveal?: boolean }): ValidationResult;
  /** Moves focus to the field. */
  focus(): boolean;
  /** Returns field bookkeeping to the host-restored value after a form reset. */
  reset(): void;
}

/** The answer to validating every registered field. */
export interface FormValidationResult {
  readonly valid: boolean;
  /** Invalid field names, in DOM order where controls are rendered. */
  readonly invalidFields: readonly string[];
  readonly results: ReadonlyMap<FormFieldController, ValidationResult>;
}

/** Options for {@link bindForm}. */
export interface FormBindingOptions {
  /** Fields to validate. A getter is re-read on every submit so dynamic forms can re-render first. */
  readonly fields: readonly FormFieldController[] | (() => readonly FormFieldController[]);
  /** Called for a valid submit. Supplying it means the binding prevents the native submit and the host owns sending. */
  readonly onValidSubmit?: (event: Event) => void;
  /** Called after an invalid submit has been prevented and focus policy ran. */
  readonly onInvalidSubmit?: (invalidFields: readonly string[], event: Event) => void;
  /** Focus the first invalid control in DOM order. Defaults to true. */
  readonly focusInvalid?: boolean;
}

/** The handle a form binding returns. */
export interface FormBinding {
  /** Reveals and validates every field without submitting. */
  validate(): FormValidationResult;
  /** The last validation's invalid field names; empty before the first validation. */
  invalidFields(): readonly string[];
  /** Resets every registered field immediately. Native form resets defer this until the browser has restored values. */
  reset(): void;
  /** Removes listeners and any pending native-reset callback. */
  dispose(): void;
}

function orderedFields(fields: readonly FormFieldController[]): readonly FormFieldController[] {
  return fields
    .map((field, index) => ({ field, index, control: field.control() }))
    .sort((left, right) => {
      if (left.control === undefined && right.control === undefined) return left.index - right.index;
      if (left.control === undefined) return 1;
      if (right.control === undefined) return -1;
      if (left.control === right.control) return left.index - right.index;
      const position = left.control.compareDocumentPosition(right.control);
      if ((position & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) return -1;
      if ((position & Node.DOCUMENT_POSITION_PRECEDING) !== 0) return 1;
      return left.index - right.index;
    })
    .map((entry) => entry.field);
}

/**
 * Binds submit/reset orchestration for a host-rendered form.
 *
 * A valid submit proceeds natively unless `onValidSubmit` is supplied. An
 * invalid submit is always prevented: allowing it would send values the form
 * has just proven wrong and skip the error revelation that is the way out.
 */
export function bindForm(form: HTMLFormElement, options: FormBindingOptions): FormBinding {
  let lastInvalid: readonly string[] = [];
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const fields = (): readonly FormFieldController[] =>
    orderedFields(typeof options.fields === "function" ? options.fields() : options.fields);

  function validate(): FormValidationResult {
    const results = new Map<FormFieldController, ValidationResult>();
    const invalid: string[] = [];
    for (const field of fields()) {
      const result = field.validate({ reveal: true });
      results.set(field, result);
      if (!result.valid) {
        invalid.push(field.name());
      }
    }
    lastInvalid = invalid;
    return { valid: invalid.length === 0, invalidFields: invalid, results };
  }

  function resetFields(): void {
    for (const field of fields()) {
      field.reset();
    }
    lastInvalid = [];
  }

  const onSubmit = (event: Event): void => {
    if (event.defaultPrevented) return;
    const result = validate();
    if (!result.valid) {
      event.preventDefault();
      if (options.focusInvalid !== false) {
        for (const field of fields()) {
          if (result.results.get(field)?.valid === false && field.focus()) break;
        }
      }
      options.onInvalidSubmit?.(result.invalidFields, event);
      return;
    }
    if (options.onValidSubmit !== undefined) {
      event.preventDefault();
      options.onValidSubmit(event);
    }
  };

  const onReset = (event: Event): void => {
    if (resetTimer !== undefined) {
      clearTimeout(resetTimer);
    }
    resetTimer = setTimeout(() => {
      resetTimer = undefined;
      if (!disposed && !event.defaultPrevented) {
        resetFields();
      }
    }, 0);
  };

  form.addEventListener("submit", onSubmit, true);
  form.addEventListener("reset", onReset);

  return {
    validate,
    invalidFields() {
      return [...lastInvalid];
    },
    reset: resetFields,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (resetTimer !== undefined) {
        clearTimeout(resetTimer);
        resetTimer = undefined;
      }
      form.removeEventListener("submit", onSubmit, true);
      form.removeEventListener("reset", onReset);
    },
  };
}
