// Shared DOM bindings for Sub-wave 8B form and text-input primitives.
//
// Each binder attaches strictly to the mounted DOM element once the primitive
// instance is awake, leaving SSR and primitive state computation DOM-free.
//
// @internal — shared across core primitive slots.
//
// @stable — follows semver.

import { createRepeat } from "../interactions/repeat";
import type { Repeat } from "../interactions/repeat";
import type { PrimitiveBoundContext } from "../primitive";
import type { PrimitiveFileInputApi, PrimitiveFileInputState } from "../primitives/file-input";
import type { PrimitiveNumberInputApi, PrimitiveNumberInputState } from "../primitives/number-input";
import type { PrimitiveOtpInputApi, PrimitiveOtpInputState } from "../primitives/otp-input";
import type {
  PrimitivePasswordInputApi,
  PrimitivePasswordInputState,
} from "../primitives/password-input";
import type { PrimitiveTokenInputApi, PrimitiveTokenInputState } from "../primitives/token-input";
import type { PrimitiveOptions } from "../primitive";

// ---------------------------------------------------------------------------
// Text input & textarea (focus-on-clear/Escape + textarea resize/autoResize)
// ---------------------------------------------------------------------------

interface TextFieldController {
  control: HTMLInputElement | HTMLTextAreaElement | null;
}

const textFieldControllers = new WeakMap<object, TextFieldController>();

function textFieldControllerFor(api: object): TextFieldController {
  let controller = textFieldControllers.get(api);
  if (controller === undefined) {
    controller = { control: null };
    textFieldControllers.set(api, controller);
  }
  return controller;
}

/** Binds focus-on-Escape and textarea layout (`resize`, `autoResize`) on `control`. */
export function bindTextControl<
  Options extends PrimitiveOptions,
  State,
  Api extends object,
>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const controller = textFieldControllerFor(ctx.api);
  const isInput = typeof HTMLInputElement === "function" && el instanceof HTMLInputElement;
  const isTextarea = typeof HTMLTextAreaElement === "function" && el instanceof HTMLTextAreaElement;
  if (isInput || isTextarea) {
    controller.control = el;
  }

  const syncTextareaLayout = (): void => {
    if (isInput || isTextarea) {
      const current = ctx.get() as { readonly value?: unknown };
      if (typeof current.value === "string" && el.value !== current.value) {
        el.value = current.value;
      }
    }
    if (!isTextarea) {
      return;
    }
    const current = ctx.get() as {
      readonly resize?: string;
      readonly autoResize?: boolean;
    };
    const resize = current.resize ?? el.getAttribute("data-resize") ?? "vertical";
    const autoResize = current.autoResize ?? el.hasAttribute("data-autoresize");
    el.style.resize = resize;
    if (autoResize) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  };

  syncTextareaLayout();
  const stopCommit = ctx.onCommit?.(syncTextareaLayout);

  const onKeyDown = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.key !== "Escape") {
      return;
    }
    const state = ctx.get() as {
      readonly clearable?: boolean;
      readonly disabled?: boolean;
      readonly readOnly?: boolean;
    };
    const clearable = state.clearable === true || el.hasAttribute("data-clearable");
    const disabled = state.disabled === true || el.hasAttribute("data-disabled");
    const readOnly = state.readOnly === true || el.hasAttribute("data-readonly");
    if (clearable && !disabled && !readOnly && (isInput || isTextarea)) {
      el.focus();
    }
  };
  el.addEventListener("keydown", onKeyDown);

  return () => {
    stopCommit?.();
    el.removeEventListener("keydown", onKeyDown);
    if (controller.control === el) {
      controller.control = null;
    }
  };
}

/** Binds focus-back-to-control when the clear button is clicked. */
export function bindTextClear<
  Options extends PrimitiveOptions,
  State,
  Api extends object,
>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, State, Api>,
): () => void {
  const controller = textFieldControllerFor(ctx.api);
  const onClick = (): void => {
    controller.control?.focus();
  };
  el.addEventListener("click", onClick);
  return () => {
    el.removeEventListener("click", onClick);
  };
}

// ---------------------------------------------------------------------------
// OTP input (focusIndex/focusRequest -> cell focus)
// ---------------------------------------------------------------------------

/** Executes primitive `focusRequest`s by focusing the matching cell `[data-index]`. */
export function bindOtpRoot<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveOtpInputState, PrimitiveOtpInputApi>,
): () => void {
  let lastRequest = 0;

  const syncFocus = (): void => {
    const current = ctx.get();
    if (current.focusRequest === 0 || current.focusRequest === lastRequest || !el.isConnected) {
      return;
    }
    lastRequest = current.focusRequest;
    const cell = el.querySelector<HTMLElement>(`[data-index="${current.focusIndex}"]`);
    cell?.focus();
  };

  syncFocus();
  return ctx.onCommit?.(syncFocus) ?? (() => {});
}

// ---------------------------------------------------------------------------
// Password input (caret snapshot on toggle mousedown + restore on reveal swap)
// ---------------------------------------------------------------------------

interface PasswordController {
  control: HTMLInputElement | null;
  caret: { readonly start: number; readonly end: number } | null;
  previousShown: boolean | null;
}

const passwordControllers = new WeakMap<object, PasswordController>();

function passwordControllerFor(api: object): PasswordController {
  let controller = passwordControllers.get(api);
  if (controller === undefined) {
    controller = { control: null, caret: null, previousShown: null };
    passwordControllers.set(api, controller);
  }
  return controller;
}

/** Binds caret restoration after the reveal toggle flips the input's type. */
export function bindPasswordControl<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitivePasswordInputState, PrimitivePasswordInputApi>,
): () => void {
  const controller = passwordControllerFor(ctx.api);
  const node = typeof HTMLInputElement === "function" && el instanceof HTMLInputElement ? el : null;
  if (node !== null) {
    controller.control = node;
  }
  controller.previousShown = ctx.get().shown;

  const syncRevealCaret = (): void => {
    const shown = ctx.get().shown;
    if (controller.previousShown === null) {
      controller.previousShown = shown;
      return;
    }
    if (controller.previousShown === shown) {
      return;
    }
    controller.previousShown = shown;
    const saved = controller.caret;
    controller.caret = null;
    if (node === null || saved === null) {
      return;
    }
    node.type = shown ? "text" : "password";
    node.focus();
    node.setSelectionRange(saved.start, saved.end);
  };

  const stopCommit = ctx.onCommit?.(syncRevealCaret);
  return () => {
    stopCommit?.();
    if (controller.control === el) {
      controller.control = null;
    }
  };
}

/** Snapshots active selection on toggle mousedown before focus can move. */
export function bindPasswordToggle<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitivePasswordInputState, PrimitivePasswordInputApi>,
): () => void {
  const controller = passwordControllerFor(ctx.api);
  const onMouseDown = (): void => {
    const node = controller.control;
    if (node === null) {
      return;
    }
    controller.caret =
      typeof document !== "undefined" && document.activeElement === node
        ? { start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 }
        : null;
  };
  el.addEventListener("mousedown", onMouseDown);
  return () => {
    el.removeEventListener("mousedown", onMouseDown);
  };
}

// ---------------------------------------------------------------------------
// File input (DataTransfer sync, native change settle, form reset, trigger open)
// ---------------------------------------------------------------------------

interface FileInputController {
  hidden: HTMLInputElement | null;
}

const fileInputControllers = new WeakMap<object, FileInputController>();

function fileInputControllerFor(api: object): FileInputController {
  let controller = fileInputControllers.get(api);
  if (controller === undefined) {
    controller = { hidden: null };
    fileInputControllers.set(api, controller);
  }
  return controller;
}

function setInputFiles(input: HTMLInputElement, files: readonly File[]): void {
  if (typeof DataTransfer !== "function") {
    return;
  }
  const current = Array.from(input.files ?? []);
  if (
    current.length === files.length &&
    current.every((file, index) => file === files[index])
  ) {
    return;
  }
  const transfer = new DataTransfer();
  for (const file of files) {
    transfer.items.add(file);
  }
  input.files = transfer.files;
}

/** Binds the hidden `<input type="file">` DataTransfer sync, settle, and form reset. */
export function bindFileInputHidden<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveFileInputState, PrimitiveFileInputApi>,
): () => void {
  const controller = fileInputControllerFor(ctx.api);
  const input = typeof HTMLInputElement === "function" && el instanceof HTMLInputElement ? el : null;
  if (input === null) {
    return () => {};
  }
  controller.hidden = input;
  setInputFiles(input, ctx.api.files());

  const syncFiles = (): void => {
    setInputFiles(input, ctx.api.files());
  };
  const stopCommit = ctx.onCommit?.(syncFiles);

  const settle = (): void => {
    queueMicrotask(() => {
      if (input.isConnected) {
        setInputFiles(input, ctx.api.files());
      }
    });
  };
  input.addEventListener("change", settle);

  const owner = input.form;
  const onReset = (event: Event): void => {
    ctx.api.reset(event);
    queueMicrotask(() => {
      if (input.isConnected) {
        setInputFiles(input, ctx.api.files());
      }
    });
  };
  owner?.addEventListener("reset", onReset);

  return () => {
    stopCommit?.();
    input.removeEventListener("change", settle);
    owner?.removeEventListener("reset", onReset);
    if (controller.hidden === input) {
      controller.hidden = null;
    }
  };
}

/** Opens the native picker for an instance whose hidden input is bound. */
export function openFileInputPicker(api: PrimitiveFileInputApi): void {
  fileInputControllers.get(api)?.hidden?.click();
}

/** Opens the native picker by forwarding trigger clicks to the hidden file input. */
export function bindFileInputTrigger<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveFileInputState, PrimitiveFileInputApi>,
): () => void {
  const controller = fileInputControllerFor(ctx.api);
  const onClick = (event: Event): void => {
    event.preventDefault();
    controller.hidden?.click();
  };
  el.addEventListener("click", onClick);
  return () => {
    el.removeEventListener("click", onClick);
  };
}

// ---------------------------------------------------------------------------
// Number input (stepper press-and-hold repeat + focus restoration)
// ---------------------------------------------------------------------------

interface NumberInputController {
  control: HTMLInputElement | null;
  repeat: Repeat | null;
  steppers: number;
}

const numberInputControllers = new WeakMap<object, NumberInputController>();

function numberInputControllerFor(api: PrimitiveNumberInputApi): NumberInputController {
  let controller = numberInputControllers.get(api);
  if (controller === undefined) {
    controller = { control: null, repeat: null, steppers: 0 };
    numberInputControllers.set(api, controller);
  }
  return controller;
}

/** Tracks the spinbutton `<input>` element so steppers can restore focus after presses. */
export function bindNumberInputControl<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveNumberInputState, PrimitiveNumberInputApi>,
): () => void {
  const controller = numberInputControllerFor(ctx.api);
  if (typeof HTMLInputElement === "function" && el instanceof HTMLInputElement) {
    controller.control = el;
  }
  return () => {
    if (controller.control === el) {
      controller.control = null;
    }
  };
}

/** Binds press-and-hold `createRepeat` and click focus restoration on increment/decrement buttons. */
export function bindNumberInputStep<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveNumberInputState, PrimitiveNumberInputApi>,
): () => void {
  const controller = numberInputControllerFor(ctx.api);
  controller.repeat ??= createRepeat({
    tick: (button) => {
      controller.control?.focus();
      ctx.api.step(button.getAttribute("data-step") === "down" ? -1 : 1);
    },
  });
  controller.steppers += 1;
  const release =
    typeof HTMLElement === "function" && el instanceof HTMLElement
      ? controller.repeat.bind(el)
      : undefined;
  const onClick = (): void => {
    controller.control?.focus();
  };
  el.addEventListener("click", onClick);

  return () => {
    el.removeEventListener("click", onClick);
    release?.();
    controller.steppers -= 1;
    if (controller.steppers <= 0) {
      controller.repeat?.dispose();
      controller.repeat = null;
      controller.steppers = 0;
    }
  };
}

// ---------------------------------------------------------------------------
// Token input (chip roving focus + focus return to editor on removal)
// ---------------------------------------------------------------------------

interface TokenInputController {
  chips: Element | null;
  editor: HTMLInputElement | null;
}

const tokenInputControllers = new WeakMap<object, TokenInputController>();

function tokenInputControllerFor(api: object): TokenInputController {
  let controller = tokenInputControllers.get(api);
  if (controller === undefined) {
    controller = { chips: null, editor: null };
    tokenInputControllers.set(api, controller);
  }
  return controller;
}

/** Registers the chips container so chip arrow navigation can locate `[data-token-id]`. */
export function bindTokenInputChips<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveTokenInputState, PrimitiveTokenInputApi>,
): () => void {
  const controller = tokenInputControllerFor(ctx.api);
  controller.chips = el;
  return () => {
    if (controller.chips === el) {
      controller.chips = null;
    }
  };
}

/** Registers the token editor `<input>` so removals return focus there. */
export function bindTokenInputEditor<Options extends PrimitiveOptions>(
  el: Element,
  ctx: PrimitiveBoundContext<Options, PrimitiveTokenInputState, PrimitiveTokenInputApi>,
): () => void {
  const controller = tokenInputControllerFor(ctx.api);
  if (typeof HTMLInputElement === "function" && el instanceof HTMLInputElement) {
    controller.editor = el;
  }
  return () => {
    if (controller.editor === el) {
      controller.editor = null;
    }
  };
}

/** Moves DOM focus to the token editor or active chip without framework adapter glue. */
export function requestTokenInputFocus(
  api: PrimitiveTokenInputApi,
  target: "editor" | "chip",
): void {
  const controller = tokenInputControllers.get(api);
  if (controller === undefined) {
    return;
  }
  if (target === "editor") {
    controller.editor?.focus();
    return;
  }
  const container = controller.chips;
  const focusId = api.focusId();
  if (container === null || focusId === "") {
    return;
  }
  for (const candidate of container.querySelectorAll<HTMLElement>("[data-token]")) {
    if (candidate.getAttribute("data-token-id") === focusId) {
      candidate.focus();
      return;
    }
  }
}
