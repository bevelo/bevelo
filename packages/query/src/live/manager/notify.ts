// Notification batching singleton for coalescing subscriber callbacks.

export class NotifyManager {
  #queue: (() => void)[] = [];
  #depth = 0;
  #notifyFn: (fn: () => void) => void = (fn) => fn();
  #batchNotifyFn: (fn: () => void) => void = (fn) => fn();
  #scheduleFn: (cb: () => void) => void = (cb) => {
    setTimeout(cb, 0);
  };

  setNotifyFunction(fn: (callback: () => void) => void): void {
    this.#notifyFn = fn;
  }

  setBatchNotifyFunction(fn: (callback: () => void) => void): void {
    this.#batchNotifyFn = fn;
  }

  setScheduler(fn: (callback: () => void) => void): void {
    this.#scheduleFn = fn;
  }

  batch<T>(callback: () => T): T {
    let result!: T;
    this.#batchNotifyFn(() => {
      this.#depth += 1;
      try {
        result = callback();
      } finally {
        this.#depth -= 1;
        if (this.#depth === 0) this.#flush();
      }
    });
    return result;
  }

  batchCalls<TArgs extends readonly unknown[]>(callback: (...args: TArgs) => void): (...args: TArgs) => void {
    return (...args: TArgs) => {
      this.schedule(() => callback(...args));
    };
  }

  schedule(callback: () => void): void {
    if (this.#depth > 0) {
      this.#queue.push(callback);
      return;
    }
    this.#scheduleFn(() => this.#notifyFn(callback));
  }

  #flush(): void {
    const original = this.#queue;
    if (original.length === 0) return;
    this.#queue = [];
    this.#scheduleFn(() => {
      this.#batchNotifyFn(() => {
        for (const fn of original) this.#notifyFn(fn);
      });
    });
  }
}

export const notifyManager = new NotifyManager();
