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

  // A real mouse gesture is both a pointer sequence and a compatibility mouse
  // sequence. The mouse listeners are not a second input path then: while a
  // pointer gesture is active they are ignored, so one physical drag is one
  // primitive drag. They exist for input channels that emit mouse events only
  // (CDP's Input.dispatchMouseEvent is one) and for browsers without PointerEvent.
  let pointerActive = false;
  let mouseActive = false;
  const pointerdownTracked = (event: MouseEvent): void => {
    pointerActive = true;
    pointerdown(event);
  };
  const pointerupTracked = (event: MouseEvent): void => {
    if (pointerActive) {
      pointerup(event);
    }
    pointerActive = false;
  };
  const pointercancelTracked = (): void => {
    pointerActive = false;
    mouseActive = false;
  };
  const mousedown = (event: MouseEvent): void => {
    if (pointerActive) return;
    mouseActive = true;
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
  };

  element.addEventListener("keydown", keydown);
  element.addEventListener("pointerdown", pointerdownTracked);
  element.addEventListener("pointermove", pointermove);
  element.addEventListener("pointerup", pointerupTracked);
  element.addEventListener("pointercancel", pointercancelTracked);
  element.addEventListener("mousedown", mousedown);
  element.addEventListener("mousemove", mousemove);
  element.addEventListener("mouseup", mouseup);

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    element.removeEventListener("keydown", keydown);
    element.removeEventListener("pointerdown", pointerdownTracked);
    element.removeEventListener("pointermove", pointermove);
    element.removeEventListener("pointerup", pointerupTracked);
    element.removeEventListener("pointercancel", pointercancelTracked);
    element.removeEventListener("mousedown", mousedown);
    element.removeEventListener("mousemove", mousemove);
    element.removeEventListener("mouseup", mouseup);
  };
}
