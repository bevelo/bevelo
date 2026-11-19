// Forms is a foundation domain: the bookkeeping, the rules and the attribute
// maths every field shares. Pure — no DOM, no clock — so a form can be modelled,
// validated and tested without mounting anything.
//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.

export { controlState, isEditable } from "./control";
export type { CheckState, ControlFlags, ControlRole, ControlState } from "./control";

export {
  errorMessages,
  firstError,
  isEmptyValue,
  isListValue,
  isValid,
  validateList,
  validateText,
  valuesMatch,
} from "./field";
export type {
  FieldError,
  FieldReason,
  FieldValue,
  ListRule,
  MessageOverrides,
  TextRule,
  ValidationResult,
} from "./field";

export {
  canSubmit,
  createFormState,
  errorMessage,
  fieldError,
  fieldStateOf,
  invalidFields,
  isDirty,
  isTouched,
  pendingFields,
  reduceForm,
  resetForm,
  showsErrors,
  untouchedField,
} from "./state";
export type { FieldState, FieldValidity, FormEvent, FormState } from "./state";

export { inputHints, INPUT_KINDS } from "./hints";
export type { EnterKeyHint, InputHintOptions, InputHints, InputKind, InputMode } from "./hints";

export { formValueCarrier } from "./submit";
export type { FormValueCarrier } from "./submit";

export { matchesAccept, parseAccept, readFiles } from "./files";
export type { AcceptPattern, FileLike, FileRejectCode, FileRejection, FileRules } from "./files";
