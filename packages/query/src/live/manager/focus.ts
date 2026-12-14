// Page-visibility (window focus) singleton with subscriber lifecycle management.
import { listen } from "@bevelo/runtime/events";
import { createSignalSub } from "./sub";

type FocusSetup = (setFocused: (focused?: boolean) => void) => (() => void) | undefined;

const defaultFocusSetup: FocusSetup = (onFocus) => {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
  return listen(window, "visibilitychange", () => onFocus(), false);
};

export class FocusManager {
  #focused: boolean | undefined;
  readonly #subscription = createSignalSub<boolean, boolean | undefined>(defaultFocusSetup, (focused) => {
    if (typeof focused === "boolean") this.setFocused(focused);
    else this.onFocus();
  });

  isFocused() {
    return typeof this.#focused === "boolean"
      ? this.#focused
      : typeof document === "undefined" || document.visibilityState !== "hidden";
  }

  setFocused(focused?: boolean) {
    if (this.#focused !== focused) {
      this.#focused = focused;
      this.onFocus();
    }
  }

  onFocus() {
    this.#subscription.emit(this.isFocused());
  }

  setEventListener(setup: FocusSetup) {
    this.#subscription.setEventListener(setup);
  }

  subscribe(listener: (focused: boolean) => void) {
    return this.#subscription.subscribe(listener);
  }
}

export const focusManager = /* @__PURE__ */ new FocusManager();
