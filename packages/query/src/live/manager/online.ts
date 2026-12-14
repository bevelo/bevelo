// Network-connectivity singleton with subscriber lifecycle management.
import { listen } from "@bevelo/runtime/events";
import { createSignalSub } from "./sub";

type OnlineSetup = (setOnline: (online: boolean) => void) => (() => void) | undefined;

const hasNav = () => typeof navigator !== "undefined" && typeof navigator.onLine === "boolean";

const defaultOnlineSetup: OnlineSetup = (onOnline) => {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return undefined;
  const offUp = listen(window, "online", () => onOnline(true), false);
  const offDown = listen(window, "offline", () => onOnline(false), false);
  return () => {
    offUp();
    offDown();
  };
};

export class OnlineManager {
  #online = true;
  readonly #subscription = createSignalSub<boolean>(defaultOnlineSetup, (online) => this.setOnline(online));

  isOnline() {
    return hasNav() && !this.#subscription.hasActive() ? navigator.onLine : this.#online;
  }

  setOnline(online: boolean) {
    if (this.#online !== online) {
      this.#online = online;
      this.#subscription.emit(online);
    }
  }

  setEventListener(setup: OnlineSetup) {
    this.#subscription.setEventListener(setup);
  }

  subscribe(listener: (online: boolean) => void) {
    return this.#subscription.subscribe(listener, () => {
      if (hasNav()) this.#online = navigator.onLine;
    });
  }
}

export const onlineManager = /* @__PURE__ */ new OnlineManager();
