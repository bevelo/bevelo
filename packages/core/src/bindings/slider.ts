// The DOM half of the slider: measure the root, normalize pointer facts, and
// perform the primitive's focus and pointer-capture effects. Core's primitive
// never sees the element, its rectangle or its pointer capture; every adapter
// binds the rendered root with this one function.
//
// @experimental — the shape may change in any minor release.

import type {
  PrimitiveSliderApi,
  PrimitiveSliderPointerEffects,
  PrimitiveSliderPointerInput,
} from "../primitives/slider";

function rtlOf(element: HTMLElement): boolean {
  try {
    return element.matches(":dir(rtl)");
  } catch {
    return false;
  }
}

function pointerInput(event: MouseEvent, element: HTMLElement): PrimitiveSliderPointerInput {
  const box = element.getBoundingClientRect();
  return {
    clientX: event.clientX,
    clientY: event.clientY,
    // Mouse-only input (including CDP's mouse channel and a browser without
    // PointerEvent) still needs a stable id for the primitive's effect answer.
    pointerId: "pointerId" in event && typeof event.pointerId === "number" ? event.pointerId : 1,
    rect: {
      left: box.left,
      top: box.top,
      width: box.width,
      height: box.height,
    },
    rtl: rtlOf(element),
  };
}

function applyPointerEffects(
  event: MouseEvent,
  element: HTMLElement,
  effects: PrimitiveSliderPointerEffects,
  pointerId: number,
): void {
  if (effects.preventDefault) {
    event.preventDefault();
  }
  if (effects.focus) {
    element.focus();
  }
  try {
    if (effects.capturePointer) {
      element.setPointerCapture?.(pointerId);
    }
    if (effects.releasePointer) {
      element.releasePointerCapture?.(pointerId);
    }
  } catch {
    // A pointer that was never captured has nothing to give or release.
  }
}

/** Binds a rendered slider root to its primitive's api. Returns the cleanup. */
export function bindSlider(element: HTMLElement, api: PrimitiveSliderApi): () => void {
  const win = element.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);

  const keydown = (event: KeyboardEvent): void => {
    if (api.keyDown({ key: event.key, rtl: rtlOf(element) })) {
      event.preventDefault();
    }
  };
  const pointerdown = (event: MouseEvent): void => {
    const input = pointerInput(event, element);
    applyPointerEffects(event, element, api.pointerDown(input), input.pointerId);
  };
  const pointermove = (event: MouseEvent): void => {
    api.pointerMove(pointerInput(event, element));
  };
  const pointerup = (event: MouseEvent): void => {
    const input = pointerInput(event, element);
    applyPointerEffects(event, element, api.pointerUp(input), input.pointerId);
  };

  let pointerActive = false;
  let mouseActive = false;

  const detachDragListeners = (): void => {
    if (win) {
      win.removeEventListener("pointermove", pointermoveTracked);
      win.removeEventListener("pointerup", pointerupTracked);
      win.removeEventListener("pointercancel", pointercancelTracked);
      win.removeEventListener("mousemove", mousemove);
      win.removeEventListener("mouseup", mouseup);
    } else {
      element.removeEventListener("pointermove", pointermoveTracked);
      element.removeEventListener("pointerup", pointerupTracked);
      element.removeEventListener("pointercancel", pointercancelTracked);
      element.removeEventListener("mousemove", mousemove);
      element.removeEventListener("mouseup", mouseup);
    }
  };

  const attachDragListeners = (): void => {
    const target: Pick<Window, "addEventListener"> = win ?? element;
    target.addEventListener("pointermove", pointermoveTracked);
    target.addEventListener("pointerup", pointerupTracked);
    target.addEventListener("pointercancel", pointercancelTracked);
    target.addEventListener("mousemove", mousemove);
    target.addEventListener("mouseup", mouseup);
  };

  const pointerdownTracked = (event: MouseEvent): void => {
    if (event.button !== 0) return;
    pointerActive = true;
    attachDragListeners();
    pointerdown(event);
  };
  const pointermoveTracked = (event: MouseEvent): void => {
    if (!pointerActive) return;
    pointermove(event);
  };
  const pointerupTracked = (event: MouseEvent): void => {
    if (pointerActive) {
      pointerup(event);
    }
    pointerActive = false;
    detachDragListeners();
  };
  const pointercancelTracked = (): void => {
    pointerActive = false;
    mouseActive = false;
    detachDragListeners();
    api.endDrag();
  };
  const mousedown = (event: MouseEvent): void => {
    if (pointerActive || event.button !== 0) return;
    mouseActive = true;
    attachDragListeners();
    pointerdown(event);
  };
  const mousemove = (event: MouseEvent): void => {
    if (pointerActive || !mouseActive) return;
    pointermove(event);
  };
  const mouseup = (event: MouseEvent): void => {
    if (pointerActive) return;
    if (mouseActive) {
      pointerup(event);
    }
    mouseActive = false;
    detachDragListeners();
  };

  element.addEventListener("keydown", keydown);
  element.addEventListener("pointerdown", pointerdownTracked);
  element.addEventListener("mousedown", mousedown);

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    pointerActive = false;
    mouseActive = false;
    detachDragListeners();
    element.removeEventListener("keydown", keydown);
    element.removeEventListener("pointerdown", pointerdownTracked);
    element.removeEventListener("mousedown", mousedown);
  };
}
