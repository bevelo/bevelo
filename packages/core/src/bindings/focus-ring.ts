// DOM binding for the focus-ring policy. The foundation decides whether the
// current modality and target should show a ring; this binding owns focusin,
// focusout, modality subscription and the single data attribute. The attribute
// is written only while focus is present, so stale rings cannot survive a blur.
//
// @experimental — the shape may change in any minor release.

import { showsFocusRing, trackInputModality } from "../foundation/focus/focus-visible";
import type { FocusRingPolicy, InputModalityTracker } from "../foundation/focus/focus-visible";

/** Options for {@link bindFocusRing}. */
export interface FocusRingBindingOptions {
  /** Modality source. Defaults to one trusted-input tracker on the root. */
  readonly modality?: InputModalityTracker;
  /** Per-target policy override. Defaults to auto. */
  readonly policyFor?: (element: HTMLElement) => FocusRingPolicy | undefined;
  /** Per-target text-entry override. Defaults to input, textarea or contenteditable. */
  readonly textEntry?: (element: HTMLElement) => boolean;
}

/** Focus-ring binding. */
export interface FocusRingBinding {
  /** Element currently carrying the ring attribute, if any. */
  current(): HTMLElement | undefined;
  dispose(): void;
}

function defaultTextEntry(element: HTMLElement): boolean {
  // Tag names rather than constructors: focus can cross iframe realms, where
  // instanceof answers false for a real input.
  return element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.isContentEditable === true;
}

/** Binds focus-ring state below a Document or element root. */
export function bindFocusRing(
  root: Document | HTMLElement,
  options: FocusRingBindingOptions = {},
): FocusRingBinding {
  const modality = options.modality ?? trackInputModality(root instanceof Document ? root : root.ownerDocument);
  let focused: HTMLElement | undefined;
  let ringed: HTMLElement | undefined;

  const targetOf = (target: EventTarget | null): HTMLElement | undefined => {
    if (!(target instanceof HTMLElement)) return undefined;
    return root instanceof Document || root.contains(target) ? target : undefined;
  };
  const clear = () => {
    ringed?.removeAttribute("data-focus-ring");
    ringed = undefined;
  };
  const evaluate = () => {
    clear();
    if (focused === undefined) return;
    const policy = options.policyFor?.(focused);
    const show = showsFocusRing(modality.current, {
      textEntry: (options.textEntry ?? defaultTextEntry)(focused),
      ...(policy === undefined ? {} : { policy }),
    });
    if (show) {
      focused.setAttribute("data-focus-ring", "");
      ringed = focused;
    }
  };
  const onFocusIn = (event: Event) => {
    focused = targetOf(event.target);
    evaluate();
  };
  const onFocusOut = () => {
    focused = undefined;
    clear();
  };
  const releaseModality = modality.subscribe(evaluate);
  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("focusout", onFocusOut);
  return {
    current: () => ringed,
    dispose() {
      releaseModality();
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
      clear();
      if (options.modality === undefined) modality.dispose();
    },
  };
}
