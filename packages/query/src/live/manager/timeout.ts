// Injectable timer-provider singleton used by the system clock driver.

export interface TimeoutProvider {
  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  clearTimeout(id: ReturnType<typeof setTimeout> | undefined): void;
  setInterval(callback: () => void, delay: number): ReturnType<typeof setInterval>;
  clearInterval(id: ReturnType<typeof setInterval> | undefined): void;
}

const defaultTimeoutProvider: TimeoutProvider = {
  setTimeout: (cb, delay) => globalThis.setTimeout(cb, delay),
  clearTimeout: (id) => {
    if (id !== undefined) globalThis.clearTimeout(id);
  },
  setInterval: (cb, delay) => globalThis.setInterval(cb, delay),
  clearInterval: (id) => {
    if (id !== undefined) globalThis.clearInterval(id);
  },
};

export class TimeoutManager {
  #provider: TimeoutProvider = defaultTimeoutProvider;

  setTimeoutProvider(provider: TimeoutProvider): void {
    this.#provider = provider;
  }

  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout> {
    return this.#provider.setTimeout(callback, delay);
  }

  clearTimeout(id: ReturnType<typeof setTimeout> | undefined): void {
    this.#provider.clearTimeout(id);
  }

  setInterval(callback: () => void, delay: number): ReturnType<typeof setInterval> {
    return this.#provider.setInterval(callback, delay);
  }

  clearInterval(id: ReturnType<typeof setInterval> | undefined): void {
    this.#provider.clearInterval(id);
  }
}

export const timeoutManager = new TimeoutManager();
