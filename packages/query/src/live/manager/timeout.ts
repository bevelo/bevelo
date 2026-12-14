// Injectable timer-provider singleton used by the system clock driver.

export interface TimeoutProvider {
  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  clearTimeout(id: ReturnType<typeof setTimeout> | undefined): void;
  setInterval(callback: () => void, delay: number): ReturnType<typeof setInterval>;
  clearInterval(id: ReturnType<typeof setInterval> | undefined): void;
}

export class TimeoutManager {
  #provider: TimeoutProvider | undefined;

  setTimeoutProvider(provider: TimeoutProvider) {
    this.#provider = provider;
  }

  setTimeout(callback: () => void, delay: number) {
    return this.#provider ? this.#provider.setTimeout(callback, delay) : setTimeout(callback, delay);
  }

  clearTimeout(id: ReturnType<typeof setTimeout> | undefined) {
    if (this.#provider) this.#provider.clearTimeout(id);
    else clearTimeout(id);
  }

  setInterval(callback: () => void, delay: number) {
    return this.#provider ? this.#provider.setInterval(callback, delay) : setInterval(callback, delay);
  }

  clearInterval(id: ReturnType<typeof setInterval> | undefined) {
    if (this.#provider) this.#provider.clearInterval(id);
    else clearInterval(id);
  }
}

export const timeoutManager = /* @__PURE__ */ new TimeoutManager();
