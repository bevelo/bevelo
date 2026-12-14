// Notification batching singleton for coalescing subscriber callbacks.

const noopWrap = (fn: () => void) => fn();
const DEFAULT_SCHEDULE = (cb: () => void) => {
  setTimeout(cb, 0);
};

export class NotifyManager {
  #queue: (() => void)[] = [];
  #depth = 0;
  #notifyFn: (fn: () => void) => void = noopWrap;
  #batchNotifyFn: (fn: () => void) => void = noopWrap;
  #scheduleFn: (cb: () => void) => void = DEFAULT_SCHEDULE;

  setNotifyFunction(fn: (callback: () => void) => void) {
    this.#notifyFn = fn;
  }

  setNotifyWrapper(fn: (callback: () => void) => void) {
    this.#notifyFn = fn;
  }

  setBatchNotifyFunction(fn: (callback: () => void) => void) {
    this.#batchNotifyFn = fn;
  }

  setScheduler(fn: (callback: () => void) => void) {
    this.#scheduleFn = fn;
  }

  reset() {
    this.#notifyFn = noopWrap;
    this.#batchNotifyFn = noopWrap;
    this.#scheduleFn = DEFAULT_SCHEDULE;
  }

  wrapNotify(callback: () => void) {
    this.#notifyFn(callback);
  }

  batch<T>(callback: () => T): T {
    let result!: T;
    this.#batchNotifyFn(() => {
      this.#depth += 1;
      try {
        result = callback();
      } finally {
        this.#depth -= 1;
        if (this.#depth === 0 && this.#queue.length > 0) {
          const original = this.#queue;
          this.#queue = [];
          this.#scheduleFn(() => {
            this.#batchNotifyFn(() => {
              for (const fn of original) this.#notifyFn(fn);
            });
          });
        }
      }
    });
    return result;
  }

  batchCalls<TArgs extends readonly unknown[]>(callback: (...args: TArgs) => void) {
    return (...args: TArgs) => {
      this.schedule(() => callback(...args));
    };
  }

  schedule(callback: () => void) {
    if (this.#depth > 0) this.#queue.push(callback);
    else this.#scheduleFn(() => this.#notifyFn(callback));
  }
}

export const notifyManager = /* @__PURE__ */ new NotifyManager();
