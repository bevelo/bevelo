// The DOM half of a one-time code held in one field. The browser does the
// typing it can do itself, so its undo history stays whole; anything else
// (several characters at once, a full-width digit, a paste) is cleaned and
// written with `insertText`, which the history keeps too. The selection is
// moved so the slot under the caret is selected and typing replaces it, and a
// mouse press on the field lands on the slot under the pointer.
//
// @internal — the OTP field primitive's DOM binding.

import type { PrimitiveBoundContext } from "../primitive";
import type {
  OtpChangeReason,
  PrimitiveOtpFieldApi,
  PrimitiveOtpFieldOptions,
  PrimitiveOtpFieldState,
} from "../primitives/otp-field";
import { OTP_BADGE_SPACE, caretRange, fitsOtp, focusRange, insertOtp, insertedOtp, keyRange, pressRange } from "../primitives/otp-field-logic";
import type { OtpRange } from "../primitives/otp-field-logic";
import { afterFormReset } from "./form-carrier";
import { readDirection } from "./roving-dom";

type Context = PrimitiveBoundContext<PrimitiveOtpFieldOptions, PrimitiveOtpFieldState, PrimitiveOtpFieldApi>;

/** Password managers' own elements, which they put over a field they can fill. */
const BADGES = "[data-lastpass-icon-root], com-1password-button, [data-dashlanecreated]";

/** The field each api writes, for `focus()`. */
const fields = /* @__PURE__ */ new WeakMap<PrimitiveOtpFieldApi, HTMLInputElement>();

/** Moves focus to the field an api writes. */
export function focusOtpField(api: PrimitiveOtpFieldApi): void {
  fields.get(api)?.focus();
}

const quieted = /* @__PURE__ */ new WeakSet<Document | ShadowRoot>();

// The field's text is transparent, but the browser paints its selection and
// autofill colors over the slots, and only a stylesheet reaches those.
function quietHighlights(root: Node): void {
  const view = root.ownerDocument?.defaultView ?? (root as Document).defaultView;
  const Sheet = view?.CSSStyleSheet;
  const isRoot = (root as Document | ShadowRoot).adoptedStyleSheets !== undefined;
  if (!isRoot || Sheet === undefined || quieted.has(root as Document | ShadowRoot)) {
    return;
  }
  const scope = root as Document | ShadowRoot;
  quieted.add(scope);
  const field = '[data-slot="otp-input-control"]';
  const clear =
    "background:transparent!important;color:transparent!important;-webkit-text-fill-color:transparent!important;box-shadow:none!important";
  const sheet = new Sheet();
  for (const rule of [`${field}::selection{${clear}}`, `${field}:autofill{${clear}}`, `${field}:-webkit-autofill{${clear}}`]) {
    try {
      sheet.insertRule(rule, sheet.cssRules.length);
    } catch {
      // An engine without that selector skips the rule.
    }
  }
  scope.adoptedStyleSheets = [...scope.adoptedStyleSheets, sheet];
}

function hasFocus(el: HTMLElement): boolean {
  return (el.getRootNode() as Document | ShadowRoot).activeElement === el;
}

function reasonOf(event: Event): OtpChangeReason {
  const type = (event as InputEvent).inputType;
  return type === "historyUndo" ? "undo" : type === "historyRedo" ? "redo" : "input-change";
}

/** Binds the field: typing, paste, the selection, presses, a form reset and a badge. */
export function bindOtpFieldControl(el: HTMLInputElement, ctx: Context): () => void {
  const { api } = ctx;
  const state = ctx.get;
  const controlled = (): boolean => ctx.options().value !== undefined;
  fields.set(api, el);

  // The insert being written, so the change it causes reports its reason.
  let inserting: { reason: OtpChangeReason; event: Event } | undefined;
  // Set while this binding writes the field, so its own listeners skip it.
  let writing = false;
  // Set after a controlled change until its owner had the chance to pass it back.
  let awaitingOwner = false;
  // Whether the last edit deleted, until the caret moves another way.
  let afterDelete = false;
  let pointerType = "";

  const readTooShort = (): void => api.setTooShort(el.validity.tooShort);

  const select = (range: OtpRange, direction?: "forward" | "backward"): void => {
    el.setSelectionRange(range.start, range.end, direction);
    api.select(range);
  };

  // Puts the code in the field, and the selection after it.
  const show = (): void => {
    if (awaitingOwner) {
      return;
    }
    const { value, length } = state();
    if (el.value === value) {
      readTooShort();
      return;
    }
    writing = true;
    el.value = value;
    writing = false;
    // A value written from code is never too short in the browser's eyes.
    api.setTooShort(false);
    if (hasFocus(el)) {
      select(focusRange(value.length, length));
    }
  };

  // Mirrors the field's selection, first moving a collapsed caret onto the
  // character under it. Right after a deletion the caret stays put, so the
  // next character goes back where the deleted one was.
  const followSelection = (): void => {
    if (!hasFocus(el)) {
      return;
    }
    const caret = { start: el.selectionStart ?? 0, end: el.selectionEnd ?? 0 };
    const next =
      afterDelete && caret.start === caret.end ? null : caretRange(caret, state().selection, el.value.length, state().length);
    if (next === null) {
      api.select(caret);
    } else {
      select(next, next.direction);
    }
  };

  // Puts a code back, with the caret where the refused text began.
  const restore = (value: string): void => {
    const extra = Math.max(0, el.value.length - value.length);
    const caret = Math.max(0, (el.selectionStart ?? el.value.length) - extra);
    writing = true;
    el.value = value;
    writing = false;
    el.setSelectionRange(caret, caret);
  };

  const typed = (event: Event): void => {
    if (writing) {
      return;
    }
    afterDelete = ((event as InputEvent).inputType ?? "").startsWith("delete");
    const { value: previous, type, length } = state();
    let next = el.value;
    if (next !== previous && !(next.length <= length && fitsOtp(next, type))) {
      // An input method owns its text until it commits.
      if ((event as InputEvent).isComposing === true) {
        return;
      }
      const cleaned = insertedOtp(next, type);
      next = cleaned !== null && cleaned.length <= length ? cleaned : previous;
      restore(next);
    }
    if (next !== previous) {
      const cause = inserting ?? { reason: reasonOf(event), event };
      if (api.accept(next, cause.reason, cause.event)) {
        if (controlled()) {
          // The owner passes the code back on its next render; until then the
          // field keeps what was typed and its caret.
          awaitingOwner = true;
          queueMicrotask(() => {
            awaitingOwner = false;
            show();
          });
        }
      } else {
        restore(previous);
      }
    }
    readTooShort();
    followSelection();
  };

  // Replaces the whole value the way typing would, so undo brings it back.
  const insert = (value: string, reason: OtpChangeReason, event: Event): void => {
    inserting = { reason, event };
    try {
      el.setSelectionRange(0, el.value.length);
      const done = el.ownerDocument.execCommand?.("insertText", false, value) === true;
      if (!done || el.value !== value) {
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    } finally {
      inserting = undefined;
    }
  };

  // Several characters at once: a paste, a drop, autofill, a suggested code.
  const insertMany = (text: string, reason: OtpChangeReason, event: Event): void => {
    const { value, type, length } = state();
    const code = insertedOtp(text, type);
    if (code === null) {
      return;
    }
    const range = { start: el.selectionStart ?? value.length, end: el.selectionEnd ?? value.length };
    const next = insertOtp(value, range, code, length);
    if (next !== value) {
      insert(next, reason, event);
    }
  };

  const editable = (): boolean => !state().disabled && !state().readOnly;

  // A press lands on the field, which covers the slots; the slot is the one under the point.
  const slotAt = (event: MouseEvent): number | undefined => {
    const hits = el.ownerDocument.elementsFromPoint?.(event.clientX, event.clientY) ?? [];
    for (const hit of hits) {
      if (hit.getAttribute("data-slot") === "otp-input-slot" && el.parentElement?.contains(hit) === true) {
        return Number(hit.getAttribute("data-index") ?? 0);
      }
    }
    return undefined;
  };

  // A mouse press selects the slot under it: the browser would put the caret
  // in the squeezed text instead. Touch keeps the browser's own handling,
  // which a phone needs for its paste menu, and selects on click.
  const press = (event: MouseEvent): void => {
    afterDelete = false;
    const index = slotAt(event);
    if (index === undefined || state().disabled) {
      return;
    }
    if (event.type === "mousedown") {
      event.preventDefault();
      el.focus();
    }
    select(pressRange(index, el.value.length, state().length));
  };

  // A password manager adds its badge on focus. With room beside the slots,
  // the field reaches past the last one so the badge lands there.
  const checkBadge = (): void => {
    const root = el.parentElement;
    if (root === null || el.ownerDocument.querySelector(BADGES) === null) {
      return;
    }
    const view = el.ownerDocument.defaultView;
    api.setPushBadge(view === null || root.getBoundingClientRect().right + OTP_BADGE_SPACE <= view.innerWidth);
  };

  const onBeforeInput = (event: InputEvent): void => {
    const kind = event.inputType;
    if (inserting !== undefined || !kind.startsWith("insert")) {
      return;
    }
    if (kind === "insertCompositionText" || kind === "insertFromPaste") {
      return;
    }
    const text = event.data ?? event.dataTransfer?.getData("text/plain") ?? "";
    // One character the code takes is typing, which the browser does itself.
    if (text.length <= 1 && fitsOtp(text, state().type)) {
      return;
    }
    event.preventDefault();
    insertMany(text, "input-change", event);
  };

  const onPaste = (event: ClipboardEvent): void => {
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!editable() || text === "") {
      return;
    }
    event.preventDefault();
    insertMany(text, "paste", event);
  };

  const onFocus = (): void => {
    api.setFocused(true);
    select(focusRange(el.value.length, state().length));
    const view = el.ownerDocument.defaultView;
    if (view !== null) {
      view.requestAnimationFrame(checkBadge);
    }
  };

  const onBlur = (): void => api.setFocused(false);

  // Arrows, Home and End move one slot at a time, here rather than after the
  // browser moved the caret, whose selectionchange comes too late for a key
  // typed right after. With a modifier they extend the selection natively.
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Backspace" && event.key !== "Delete") {
      afterDelete = false;
    }
    if (event.isComposing || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const next = keyRange(event.key, state().selection, el.value.length, state().length, readDirection(el) === "rtl");
    if (next === null) {
      return;
    }
    event.preventDefault();
    select(next);
  };

  const onPointerDown = (event: PointerEvent): void => {
    pointerType = event.pointerType;
  };
  const onMouseDown = (event: MouseEvent): void => {
    if (pointerType === "mouse" && event.button === 0) {
      press(event);
    }
  };
  const onClick = (event: MouseEvent): void => {
    if (pointerType !== "mouse") {
      press(event);
    }
  };

  // A code typed since the reset stays.
  let cancelReset: (() => void) | undefined;
  const onReset = (event: Event): void => {
    if (event.target !== el.form || controlled()) {
      return;
    }
    cancelReset?.();
    cancelReset = afterFormReset(el, event, (edited) => {
      if (!edited) {
        api.reset(event);
        show();
      }
    });
  };

  // Going back to a page, the browser puts back what was typed.
  const { value, type, length } = state();
  if (!controlled() && el.value !== "" && el.value !== value && el.value.length <= length && fitsOtp(el.value, type)) {
    api.accept(el.value, "restore");
  } else {
    show();
  }
  quietHighlights(el.getRootNode());
  if (hasFocus(el)) {
    api.setFocused(true);
  }

  const doc = el.ownerDocument;
  const stop = ctx.subscribe(show);
  el.addEventListener("beforeinput", onBeforeInput);
  el.addEventListener("paste", onPaste);
  el.addEventListener("input", typed);
  // Browsers differ on whether an input event follows the end of a composition.
  el.addEventListener("compositionend", typed);
  el.addEventListener("focus", onFocus);
  el.addEventListener("blur", onBlur);
  el.addEventListener("keydown", onKeyDown);
  el.addEventListener("pointerdown", onPointerDown);
  el.addEventListener("mousedown", onMouseDown);
  el.addEventListener("click", onClick);
  el.addEventListener("select", followSelection);
  doc.addEventListener("selectionchange", followSelection);
  doc.addEventListener("reset", onReset, true);
  return () => {
    stop();
    cancelReset?.();
    if (fields.get(api) === el) {
      fields.delete(api);
    }
    el.removeEventListener("beforeinput", onBeforeInput);
    el.removeEventListener("paste", onPaste);
    el.removeEventListener("input", typed);
    el.removeEventListener("compositionend", typed);
    el.removeEventListener("focus", onFocus);
    el.removeEventListener("blur", onBlur);
    el.removeEventListener("keydown", onKeyDown);
    el.removeEventListener("pointerdown", onPointerDown);
    el.removeEventListener("mousedown", onMouseDown);
    el.removeEventListener("click", onClick);
    el.removeEventListener("select", followSelection);
    doc.removeEventListener("selectionchange", followSelection);
    doc.removeEventListener("reset", onReset, true);
  };
}
