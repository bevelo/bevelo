// The DOM half of a composed password field. It switches the field between
// text and password without losing the caret, brings focus back to the field
// after a pointer press on the toggle, hides the password before the browser
// reads a submitted form, after a reset and when the page is hidden, and
// reports a disabled fieldset around the field.
//
// @internal — the password field primitive's DOM binding.

import type { PrimitiveBoundContext } from "../primitive";
import type {
  PasswordVisibleChangeReason,
  PrimitivePasswordFieldApi,
  PrimitivePasswordFieldOptions,
  PrimitivePasswordFieldState,
} from "../primitives/password-field";
import { afterFormReset, inDisabledFieldset } from "./form-carrier";

type Context = PrimitiveBoundContext<PrimitivePasswordFieldOptions, PrimitivePasswordFieldState, PrimitivePasswordFieldApi>;

type Selection = readonly [number, number, "forward" | "backward" | "none"];

interface FieldRecord {
  readonly control: HTMLInputElement;
  /** Where the caret was when the field last lost focus. */
  selection: Selection | undefined;
}

const fields = /* @__PURE__ */ new WeakMap<PrimitivePasswordFieldApi, FieldRecord>();

const typeOf = (visible: boolean): string => (visible ? "text" : "password");

/** Moves focus to the field an api writes. */
export function focusPasswordField(api: PrimitivePasswordFieldApi): void {
  fields.get(api)?.control.focus();
}

// Switches the field between text and password, keeping the caret and the
// selection of a focused field. Chromium and WebKit move the caret to the start
// after a mouse press that switched the type, so it goes back once more a frame
// later, unless the user has typed since.
function showText(el: HTMLInputElement, visible: boolean): void {
  const type = typeOf(visible);
  const focused = el.ownerDocument.activeElement === el;
  const { selectionStart: start, selectionEnd: end, selectionDirection: direction, value } = el;
  if (el.type !== type) {
    el.type = type;
  }
  if (!focused || start === null || end === null) {
    return;
  }
  const restore = (): void => {
    if (el.ownerDocument.activeElement === el && el.value === value && el.type === type) {
      el.setSelectionRange(start, end, direction ?? undefined);
    }
  };
  restore();
  el.ownerDocument.defaultView?.requestAnimationFrame(restore);
}

/**
 * A press on the toggle. A press from a pointer brings focus back to the field,
 * with its caret, so typing goes on; keys and screen readers keep focus on the
 * toggle, which says whether it's pressed.
 */
export function pressPasswordToggle(api: PrimitivePasswordFieldApi, event: unknown): void {
  api.toggleVisible({ reason: "toggle-press", event });
  const record = fields.get(api);
  const pointer = typeof MouseEvent === "function" && event instanceof MouseEvent && event.detail > 0;
  if (!pointer || record === undefined) {
    return;
  }
  const el = record.control;
  if (el.ownerDocument.activeElement === el) {
    return;
  }
  el.focus({ preventScroll: true });
  if (record.selection !== undefined) {
    el.setSelectionRange(...record.selection);
  }
}

/** Binds the field: its type, focus loss, a fieldset, and hiding on submit, reset and page hide. */
export function bindPasswordFieldControl(el: Element, ctx: Context): () => void {
  if (typeof HTMLInputElement !== "function" || !(el instanceof HTMLInputElement)) {
    return () => {};
  }
  const { api } = ctx;
  const record: FieldRecord = { control: el, selection: undefined };
  fields.set(api, record);
  const doc = el.ownerDocument;
  const view = doc.defaultView;

  let shown = ctx.get().visible;
  if (el.type !== typeOf(shown)) {
    showText(el, shown);
  }
  // Only a change of visibility, not every keystroke, which also reaches subscribers.
  const stopVisible = ctx.subscribe(() => {
    const visible = ctx.get().visible;
    if (visible !== shown) {
      shown = visible;
      showText(el, visible);
    }
  });

  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (run: () => void): void => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, 0);
    timers.add(timer);
  };

  // The field changes at once, before any framework renders, and follows the
  // state again a task later, in case the change was canceled or is controlled.
  const hide = (reason: PasswordVisibleChangeReason, event?: Event): void => {
    if (!ctx.get().visible) {
      return;
    }
    showText(el, false);
    api.setVisible(false, { reason, event });
    later(() => {
      const visible = ctx.get().visible;
      if (el.type !== typeOf(visible)) {
        showText(el, visible);
      }
    });
  };

  // Captured, so the field is a password field before the page's own submit
  // handlers run, and before the browser decides whether to offer to save it.
  const onSubmit = (event: Event): void => {
    if (event.target === el.form) {
      hide("form-submit", event);
    }
  };
  // A password typed since the reset stays, hidden like the one before it.
  let cancelReset: (() => void) | undefined;
  const onReset = (event: Event): void => {
    if (event.target !== el.form) {
      return;
    }
    cancelReset?.();
    cancelReset = afterFormReset(el, event, (edited) => {
      if (!edited) {
        api.setValue(ctx.get().initial);
      }
      hide("reset");
    });
  };
  // Browsers keep a text field's value in session history and the back-forward
  // cache, but never a password's.
  const onPageHide = (event: Event): void => hide("page-hide", event);
  // The caret is kept for a pointer press on the toggle that brings focus back.
  const onFocusOut = (): void => {
    api.setCapsLock(false);
    if (el.selectionStart !== null && el.selectionEnd !== null) {
      record.selection = [el.selectionStart, el.selectionEnd, el.selectionDirection ?? "none"];
    }
  };

  doc.addEventListener("submit", onSubmit, true);
  doc.addEventListener("reset", onReset, true);
  view?.addEventListener("pagehide", onPageHide);
  el.addEventListener("focusout", onFocusOut);

  const syncFieldset = (): void => api.setFormDisabled(inDisabledFieldset(el));
  syncFieldset();
  const observer = new MutationObserver(syncFieldset);
  for (let fieldset = el.parentElement?.closest("fieldset"); fieldset; fieldset = fieldset.parentElement?.closest("fieldset")) {
    observer.observe(fieldset, { attributes: true, attributeFilter: ["disabled"] });
  }

  return () => {
    stopVisible();
    doc.removeEventListener("submit", onSubmit, true);
    doc.removeEventListener("reset", onReset, true);
    view?.removeEventListener("pagehide", onPageHide);
    el.removeEventListener("focusout", onFocusOut);
    observer.disconnect();
    cancelReset?.();
    for (const timer of timers) {
      clearTimeout(timer);
    }
    if (fields.get(api) === record) {
      fields.delete(api);
    }
  };
}
