// The DOM half of the number input: write the text into the field, refuse
// typing that can't become a number, step on the wheel, hold a step button to
// repeat, drag a scrub area with the pointer locked, and send the form the
// `input` and `change` events a native field would. Every adapter binds the
// parts it renders with these functions.
//
// @internal — the number input primitive's DOM bindings.

import type { PrimitiveBoundContext } from "../primitive";
import type {
  NumberInputStepSize,
  PrimitiveNumberInputApi,
  PrimitiveNumberInputOptions,
  PrimitiveNumberInputState,
} from "../primitives/number-input";
import { afterFormReset, formOf } from "./form-carrier";

type Context = PrimitiveBoundContext<PrimitiveNumberInputOptions, PrimitiveNumberInputState, PrimitiveNumberInputApi>;

/** The elements one number input renders, found by its api. */
interface Rendered {
  root: HTMLElement | null;
  control: HTMLInputElement | null;
}

const rendered = /* @__PURE__ */ new WeakMap<object, Rendered>();

function renderedOf(api: PrimitiveNumberInputApi): Rendered {
  let found = rendered.get(api);
  if (found === undefined) {
    found = { root: null, control: null };
    rendered.set(api, found);
  }
  return found;
}

/** Focuses the field, with its text selected when asked. */
export function focusNumberInput(api: PrimitiveNumberInputApi, select = false): void {
  const control = renderedOf(api).control;
  if (control === null) {
    return;
  }
  control.focus({ preventScroll: true });
  if (select) {
    control.select();
  }
}

const sizeOf = (event: { shiftKey?: boolean; altKey?: boolean }): NumberInputStepSize =>
  event.shiftKey === true ? "large" : event.altKey === true ? "small" : "step";

/** Binds the root: the page's language, a form reset, and the form's events. */
export function bindNumberInputRoot(element: HTMLElement, ctx: Context): () => void {
  const parts = renderedOf(ctx.api);
  parts.root = element;
  const lang = element.closest("[lang]")?.getAttribute("lang");
  const nav = element.ownerDocument.defaultView?.navigator;
  ctx.api.setPageLocale(lang !== undefined && lang !== null && lang !== "" ? lang : (nav?.language ?? null));

  // Like a native field's: `input` as the value changes, `change` once it's committed.
  const stopWatching = ctx.api.watch((notice) => {
    const target = element.querySelector('input[data-slot="number-input-hidden-input"]') ?? element;
    target.dispatchEvent(new Event(notice, { bubbles: true }));
  });

  // A value typed or stepped to since the reset stays.
  const form = formOf(element, ctx.options().form);
  let cancelReset: (() => void) | undefined;
  const onReset = (event: Event): void => {
    cancelReset?.();
    cancelReset = afterFormReset(element, event, (edited) => {
      if (edited) {
        return;
      }
      ctx.api.reset();
      // The form put back the field's default text; the field shows the value.
      if (parts.control !== null) {
        parts.control.value = ctx.api.text();
      }
    });
  };
  form?.addEventListener("reset", onReset);
  return () => {
    cancelReset?.();
    stopWatching();
    form?.removeEventListener("reset", onReset);
    if (parts.root === element) {
      parts.root = null;
    }
  };
}

/** Binds the field: its text, the typing it refuses, and the wheel. */
export function bindNumberInputControl(input: HTMLInputElement, ctx: Context): () => void {
  const parts = renderedOf(ctx.api);
  parts.control = input;
  // The text is written here too, so a renderer that leaves the property alone still shows it.
  const write = (): void => {
    const text = ctx.api.text();
    if (input.value !== text) {
      input.value = text;
    }
  };
  write();
  const stopWriting = ctx.subscribe(write);

  // An edit that couldn't become a number, like a letter, never lands. Deleting always does.
  const onBeforeInput = (event: Event): void => {
    const edit = event as InputEvent;
    if (edit.defaultPrevented || edit.isComposing || !edit.inputType.startsWith("insert") || edit.data === null) {
      return;
    }
    const begin = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? begin;
    if (!ctx.api.accepts(input.value.slice(0, begin) + edit.data + input.value.slice(end))) {
      edit.preventDefault();
    }
  };

  // Only a focused field takes the wheel, so the page still scrolls past it.
  // A wheel has no release, so a pause commits.
  let wheelTimer: ReturnType<typeof setTimeout> | undefined;
  const onWheel = (event: WheelEvent): void => {
    if (event.defaultPrevented || ctx.options().wheel !== true || event.ctrlKey) {
      return;
    }
    if (input.ownerDocument.activeElement !== input) {
      return;
    }
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.deltaY === 0) {
      return;
    }
    event.preventDefault();
    ctx.api.stepBy(event.deltaY < 0 ? 1 : -1, sizeOf(event), "wheel", event);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => ctx.api.commit(event), 300);
  };

  input.addEventListener("beforeinput", onBeforeInput);
  input.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    clearTimeout(wheelTimer);
    stopWriting();
    input.removeEventListener("beforeinput", onBeforeInput);
    input.removeEventListener("wheel", onWheel);
    if (parts.control === input) {
      parts.control = null;
    }
  };
}

const REPEAT_DELAY = 400;
const REPEAT_INTERVAL = 60;

/**
 * Binds a step button: a press steps once and holding repeats, until the
 * button is released, disabled or the value reaches its bound. The release
 * commits.
 */
export function bindNumberInputButton(button: HTMLElement, ctx: Context, direction: 1 | -1): () => void {
  const reason = direction > 0 ? "increment-press" : "decrement-press";
  const view = button.ownerDocument.defaultView ?? window;
  let pointer: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: PointerEvent | undefined;

  const blocked = (): boolean => button.hasAttribute("disabled") || !ctx.api.canStep(direction);
  const tick = (event: PointerEvent): boolean => ctx.api.stepBy(direction, sizeOf(event), reason, event);

  const repeat = (): void => {
    timer = undefined;
    if (pointer === undefined || last === undefined || blocked()) {
      return;
    }
    tick(last);
    timer = setTimeout(repeat, REPEAT_INTERVAL);
  };

  const end = (event: Event): void => {
    const pointerEvent = event as PointerEvent;
    if (pointer === undefined || (typeof pointerEvent.pointerId === "number" && event.type !== "blur" && pointerEvent.pointerId !== pointer)) {
      return;
    }
    pointer = undefined;
    clearTimeout(timer);
    timer = undefined;
    view.removeEventListener("pointerup", end);
    view.removeEventListener("pointercancel", end);
    view.removeEventListener("blur", end);
    ctx.api.commit(event);
  };

  const down = (event: PointerEvent): void => {
    if (pointer !== undefined || event.button !== 0 || event.isPrimary === false || blocked()) {
      return;
    }
    // Focus stays where it is, so a phone's keyboard stays as it was.
    event.preventDefault();
    if (event.pointerType === "mouse") {
      focusNumberInput(ctx.api);
    }
    pointer = event.pointerId;
    last = event;
    view.addEventListener("pointerup", end);
    view.addEventListener("pointercancel", end);
    view.addEventListener("blur", end);
    tick(event);
    timer = setTimeout(repeat, REPEAT_DELAY);
  };
  // A long press would raise the context menu mid-gesture.
  const onContextMenu = (event: Event): void => {
    if (pointer !== undefined) {
      event.preventDefault();
    }
  };

  button.addEventListener("pointerdown", down);
  button.addEventListener("contextmenu", onContextMenu);
  return () => {
    clearTimeout(timer);
    button.removeEventListener("pointerdown", down);
    button.removeEventListener("contextmenu", onContextMenu);
    view.removeEventListener("pointerup", end);
    view.removeEventListener("pointercancel", end);
    view.removeEventListener("blur", end);
  };
}

/** A keyboard or screen reader press on a step button, which carries no pointer. */
export function clickNumberInputButton(api: PrimitiveNumberInputApi, event: Event, direction: 1 | -1): void {
  const press = event as MouseEvent;
  const button = event.currentTarget as Element | null;
  if (press.detail !== 0 || button?.hasAttribute?.("disabled") === true) {
    return;
  }
  api.stepBy(direction, sizeOf(press), direction > 0 ? "increment-press" : "decrement-press", event);
  api.commit(event);
}

/** Binds a scrub area inside the number input. */
export function bindNumberInputScrubArea(area: HTMLElement, api: PrimitiveNumberInputApi): () => void {
  const down = (event: PointerEvent): void => startNumberInputScrub(api, event, area);
  area.addEventListener("pointerdown", down);
  return () => area.removeEventListener("pointerdown", down);
}

const DRAG_DISTANCE = 3;

const wrap = (position: number, size: number): number => (size > 0 ? ((position % size) + size) % size : position);

/**
 * Starts a scrub from a press on `area`: each `data-pixels-per-step` pixels
 * (2 by default) along `data-orientation` step the value, right and up
 * increasing, with Shift for the large step and Alt for the small one.
 * Distance adds up across moves, so a slow drag steps as far as a fast one.
 * Once the press becomes a drag the pointer is locked where the browser
 * allows it, so the drag never runs out of screen. A press that doesn't move
 * focuses the field with its text selected.
 */
export function startNumberInputScrub(api: PrimitiveNumberInputApi, event: PointerEvent, area: HTMLElement): void {
  if (event.button !== 0 || event.isPrimary === false || !(api.canStep(1) || api.canStep(-1))) {
    return;
  }
  // No focus moves and no text is selected while dragging.
  event.preventDefault();
  const doc = area.ownerDocument;
  const view = doc.defaultView ?? window;
  const vertical = area.getAttribute("data-orientation") === "vertical";
  const given = Number(area.getAttribute("data-pixels-per-step"));
  const size = Number.isFinite(given) && given > 0 ? given : 2;
  const origin = { x: event.clientX, y: event.clientY };
  const last = { ...origin };
  const cursor = { ...origin };
  let distance = 0;
  let dragged = false;

  const lockedHere = (): boolean => doc.pointerLockElement === area;
  const blockSelection = (select: Event): void => select.preventDefault();

  const move = (next: PointerEvent): void => {
    if (next.pointerId !== event.pointerId) {
      return;
    }
    const locked = lockedHere();
    const dx = locked ? next.movementX : next.clientX - last.x;
    const dy = locked ? next.movementY : next.clientY - last.y;
    last.x = next.clientX;
    last.y = next.clientY;
    if (!dragged && (locked || Math.hypot(next.clientX - origin.x, next.clientY - origin.y) >= DRAG_DISTANCE)) {
      dragged = true;
      try {
        const request = area.requestPointerLock?.() as Promise<void> | undefined;
        void request?.catch?.(() => {});
      } catch {
        // A browser that refuses the lock still scrubs by distance.
      }
    }
    if (locked) {
      // The real cursor is hidden and still, so the drawn one wraps at the edges.
      cursor.x = wrap(cursor.x + dx, view.innerWidth);
      cursor.y = wrap(cursor.y + dy, view.innerHeight);
      api.scrubCursor({ ...cursor });
    }
    distance += vertical ? -dy : dx;
    const steps = Math.trunc(distance / size);
    if (steps !== 0) {
      distance -= steps * size;
      api.stepBy(steps, sizeOf(next), "scrub", next);
    }
  };

  const end = (last: PointerEvent): void => {
    if (last.pointerId !== event.pointerId) {
      return;
    }
    doc.removeEventListener("pointermove", move);
    doc.removeEventListener("pointerup", end);
    doc.removeEventListener("pointercancel", end);
    doc.removeEventListener("selectstart", blockSelection);
    if (lockedHere()) {
      doc.exitPointerLock?.();
    }
    api.scrubEnd(last);
    if (!dragged && last.type === "pointerup") {
      focusNumberInput(api, true);
      return;
    }
    if (dragged) {
      // The click that ends a drag, like one inside a link, does nothing.
      const swallow = (click: Event): void => {
        click.preventDefault();
        click.stopPropagation();
      };
      view.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => view.removeEventListener("click", swallow, { capture: true }), 0);
    }
  };

  api.scrubStart();
  doc.addEventListener("selectstart", blockSelection);
  doc.addEventListener("pointermove", move);
  doc.addEventListener("pointerup", end);
  doc.addEventListener("pointercancel", end);
}
