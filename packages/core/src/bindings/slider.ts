// The DOM half of the slider: measure the track, read the writing direction,
// turn pointer and key input into calls on the primitive's api, and perform
// what those calls answer with: focus a thumb's input, and send the form the
// `input` and `change` events a native range would. Every adapter binds the
// parts it renders with these functions, so none of them repeats this.
//
// @stable

import type {
  PrimitiveSliderApi,
  PrimitiveSliderOptions,
  PrimitiveSliderState,
} from "../primitives/slider";
import { fractionAlong, sliderRange, valueAt } from "../primitives/slider-logic";
import { formOf } from "./form-carrier";

// A pointer focuses the thumb's input with no focus ring, as on a native range.
const POINTER_FOCUS = { preventScroll: true, focusVisible: false } as FocusOptions;

function isRtl(element: Element): boolean {
  try {
    return element.matches(":dir(rtl)");
  } catch {
    return element.closest("[dir]")?.getAttribute("dir") === "rtl";
  }
}

function rootOf(element: Element): Element | null {
  return element.closest('[data-slot="slider"]');
}

function thumbInputOf(element: Element, index: number): HTMLInputElement | null {
  return (rootOf(element) ?? element).querySelector<HTMLInputElement>(
    `input[data-slot="slider-thumb-input"][data-index="${String(index)}"]`,
  );
}

/** Sends a native range's form event from the slider: its hidden input, else its root. */
function notifyForm(element: Element, type: "input" | "change"): void {
  const root = rootOf(element);
  const target = root?.querySelector('input[data-slot="slider-input"]') ?? root ?? element;
  target.dispatchEvent(new Event(type, { bubbles: true }));
}

interface RootContext {
  readonly api: PrimitiveSliderApi;
  readonly options: () => PrimitiveSliderOptions;
}

/** Binds the root: the page's language for formatting, and a form reset. */
export function bindSliderRoot(element: HTMLElement, ctx: RootContext): () => void {
  const lang = element.closest("[lang]")?.getAttribute("lang");
  const nav = element.ownerDocument.defaultView?.navigator;
  ctx.api.setPageLocale(lang !== undefined && lang !== null && lang !== "" ? lang : (nav?.language ?? null));

  // The reset event fires before the form resets its controls.
  const form = formOf(element, ctx.options().form);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onReset = (event: Event): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!event.defaultPrevented) {
        ctx.api.reset();
      }
    }, 0);
  };
  form?.addEventListener("reset", onReset);
  return () => {
    clearTimeout(timer);
    form?.removeEventListener("reset", onReset);
  };
}

/** Binds the control, where presses land: a press on the track moves the
 * nearest thumb there, a press on a thumb grabs it, and the drag follows the
 * pointer anywhere on the page until it lifts. */
export function bindSliderControl(
  element: HTMLElement,
  ctx: {
    readonly api: PrimitiveSliderApi;
    readonly get: () => PrimitiveSliderState;
    readonly options: () => PrimitiveSliderOptions;
  },
): () => void {
  const { api, get, options } = ctx;
  const win = element.ownerDocument.defaultView;
  let pointer: number | null = null;
  let measure: ((x: number, y: number) => number) | null = null;

  const focusThumb = (index: number): void => {
    thumbInputOf(element, index)?.focus(POINTER_FOCUS);
  };

  const onMove = (event: PointerEvent): void => {
    if (measure === null || (pointer !== null && event.pointerId !== pointer)) {
      return;
    }
    const result = api.move(measure(event.clientX, event.clientY), event);
    if (result.focus !== null) {
      focusThumb(result.focus);
    }
    if (result.changed) {
      notifyForm(element, "input");
    }
  };

  const stop = (): void => {
    pointer = null;
    measure = null;
    win?.removeEventListener("pointermove", onMove);
    win?.removeEventListener("pointerup", onUp);
    win?.removeEventListener("pointercancel", onCancel);
  };

  const onUp = (event: PointerEvent): void => {
    if (pointer !== null && event.pointerId !== pointer) {
      return;
    }
    stop();
    if (api.end(event)) {
      notifyForm(element, "change");
    }
  };

  const onCancel = (event: PointerEvent): void => {
    if (pointer !== null && event.pointerId !== pointer) {
      return;
    }
    stop();
    if (api.end(event)) {
      notifyForm(element, "change");
    }
  };

  const onDown = (event: PointerEvent): void => {
    if (event.button !== 0 || measure !== null || api.locked()) {
      return;
    }
    const track = element.querySelector<HTMLElement>('[data-slot="slider-track"]') ?? element;
    const rect = track.getBoundingClientRect();
    const rtl = isRtl(element);
    const vertical = get().orientation === "vertical";
    const range = sliderRange(options());
    measure = (x, y) => valueAt(fractionAlong({ x, y }, rect, { rtl, vertical }), range);
    const pressed = (event.target as Element | null)?.closest?.<HTMLElement>('[data-slot="slider-thumb"]');
    const thumb = pressed !== null && pressed !== undefined && element.contains(pressed)
      ? Number(pressed.getAttribute("data-index") ?? 0)
      : null;
    // No text selection, and no native focus landing somewhere else.
    event.preventDefault();
    pointer = typeof event.pointerId === "number" ? event.pointerId : null;
    const result = api.begin({ value: measure(event.clientX, event.clientY), thumb, event });
    focusThumb(result.focus);
    if (result.changed) {
      notifyForm(element, "input");
    }
    win?.addEventListener("pointermove", onMove);
    win?.addEventListener("pointerup", onUp);
    win?.addEventListener("pointercancel", onCancel);
  };

  element.addEventListener("pointerdown", onDown);
  return () => {
    element.removeEventListener("pointerdown", onDown);
    if (measure !== null) {
      stop();
      api.end();
    }
  };
}

interface ThumbInputContext {
  readonly api: PrimitiveSliderApi;
  readonly address: () => { readonly index?: number };
  readonly subscribe: (listener: () => void) => () => void;
}

/** Keeps a thumb's native input showing the slider's value. Bounds are
 * written before the value, so the browser never clamps it to stale ones. */
export function bindSliderThumbInput(input: HTMLInputElement, ctx: ThumbInputContext): () => void {
  const write = (): void => {
    const index = ctx.address().index ?? 0;
    const { lower, upper } = ctx.api.limits(index);
    const value = String(ctx.api.thumbValue(index));
    if (input.min !== String(lower)) {
      input.min = String(lower);
    }
    if (input.max !== String(upper)) {
      input.max = String(upper);
    }
    if (input.value !== value) {
      input.value = value;
    }
  };
  write();
  return ctx.subscribe(write);
}

/** The listeners on a thumb's native input: keys step it and commit when they
 * come up, and a screen reader's adjustment sets and commits it at once. */
export function sliderThumbInputListeners(
  api: PrimitiveSliderApi,
  index: number,
): Record<string, (event: Event) => void> {
  return {
    keydown: (event) => {
      const key = event as KeyboardEvent;
      const input = key.currentTarget instanceof Element ? key.currentTarget : (key.target as Element);
      const result = api.keyDown(index, { key: key.key, shiftKey: key.shiftKey, rtl: isRtl(input), event });
      if (result.handled) {
        event.preventDefault();
      }
      if (result.changed) {
        notifyForm(input, "input");
      }
    },
    keyup: (event) => {
      if (api.commitKeys(event)) {
        notifyForm(event.target as Element, "change");
      }
    },
    focusout: (event) => {
      if (api.commitKeys()) {
        notifyForm(event.target as Element, "change");
      }
    },
    input: (event) => {
      const input = event.target as HTMLInputElement;
      // The input's own `input` and `change` events reach the form already.
      api.adjust(index, input.valueAsNumber, event);
      // Canceled or controlled, the input shows the value the slider has.
      const value = String(api.thumbValue(index));
      if (input.value !== value) {
        input.value = value;
      }
    },
  };
}
