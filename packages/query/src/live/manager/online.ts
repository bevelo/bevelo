// Network-connectivity singleton with subscriber lifecycle management.

type OnlineSetup = (setOnline: (online: boolean) => void) => (() => void) | undefined;

const defaultOnlineSetup: OnlineSetup = (onOnline) => {
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    const up = (): void => onOnline(true);
    const down = (): void => onOnline(false);
    window.addEventListener("online", up, false);
    window.addEventListener("offline", down, false);
    return () => {
      window.removeEventListener("online", up, false);
      window.removeEventListener("offline", down, false);
    };
  }
  return undefined;
};

export class OnlineManager {
  #online = true;
  #cleanup: (() => void) | undefined;
  #setup: OnlineSetup = defaultOnlineSetup;
  readonly #listeners = new Set<(online: boolean) => void>();
  readonly #sync = (online: boolean): void => this.setOnline(online);

  isOnline(): boolean {
    if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" && !this.#cleanup && this.#listeners.size === 0) {
      return navigator.onLine;
    }
    return this.#online;
  }

  setOnline(online: boolean): void {
    if (this.#online !== online) {
      this.#online = online;
      for (const listener of Array.from(this.#listeners)) {
        if (this.#listeners.has(listener)) listener(online);
      }
    }
  }

  setEventListener(setup: OnlineSetup): void {
    this.#setup = setup;
    this.#cleanup?.();
    this.#cleanup = setup(this.#sync);
  }

  subscribe(listener: (online: boolean) => void): () => void {
    const wasEmpty = this.#listeners.size === 0;
    this.#listeners.add(listener);
    if (wasEmpty && !this.#cleanup) {
      this.#online =
        typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" ? navigator.onLine : this.#online;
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

export const onlineManager = new OnlineManager();
