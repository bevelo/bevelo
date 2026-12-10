// Page-visibility (window focus) singleton with subscriber lifecycle management.

type FocusSetup = (setFocused: (focused?: boolean) => void) => (() => void) | undefined;

const defaultFocusSetup: FocusSetup = (onFocus) => {
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    const listener = (): void => onFocus();
    window.addEventListener("visibilitychange", listener, false);
    return () => window.removeEventListener("visibilitychange", listener, false);
  }
  return undefined;
};

export class FocusManager {
  #focused: boolean | undefined;
  #cleanup: (() => void) | undefined;
  #setup: FocusSetup = defaultFocusSetup;
  readonly #listeners = new Set<(focused: boolean) => void>();
  readonly #sync = (focused?: boolean): void => {
    if (typeof focused === "boolean") this.setFocused(focused);
    else this.onFocus();
  };

  isFocused(): boolean {
    if (typeof this.#focused === "boolean") return this.#focused;
    return typeof document === "undefined" || document.visibilityState !== "hidden";
  }

  setFocused(focused?: boolean): void {
    if (this.#focused !== focused) {
      this.#focused = focused;
      this.onFocus();
    }
  }

  onFocus(): void {
    const current = this.isFocused();
    for (const listener of Array.from(this.#listeners)) {
      if (this.#listeners.has(listener)) listener(current);
    }
  }

  setEventListener(setup: FocusSetup): void {
    this.#setup = setup;
    this.#cleanup?.();
    this.#cleanup = setup(this.#sync);
  }

  subscribe(listener: (focused: boolean) => void): () => void {
    const wasEmpty = this.#listeners.size === 0;
    this.#listeners.add(listener);
    if (wasEmpty && !this.#cleanup) {
      this.#cleanup = this.#setup(this.#sync);
    }
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) {
        this.#cleanup?.();
        this.#cleanup = undefined;
      }
    };
  }
}

export const focusManager = new FocusManager();
