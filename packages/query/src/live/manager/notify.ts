// Notification batching singleton for coalescing subscriber callbacks.

const DEFAULT_NOTIFY = (fn: () => void): void => fn();
const DEFAULT_BATCH_NOTIFY = (fn: () => void): void => fn();
const DEFAULT_SCHEDULE = (cb: () => void): void => {
  setTimeout(cb, 0);
};

export class NotifyManager {
  #queue: (() => void)[] = [];
  #depth = 0;
  #notifyFn: (fn: () => void) => void = DEFAULT_NOTIFY;
  #batchNotifyFn: (fn: () => void) => void = DEFAULT_BATCH_NOTIFY;
  #scheduleFn: (cb: () => void) => void = DEFAULT_SCHEDULE;
  #customSchedule = false;

  setNotifyFunction(fn: (callback: () => void) => void): void {
    this.#notifyFn = fn;
  }

  setBatchNotifyFunction(fn: (callback: () => void) => void): void {
    this.#batchNotifyFn = fn;
  }

  setScheduler(fn: (callback: () => void) => void): void {
    this.#scheduleFn = fn;
    this.#customSchedule = true;
  }

  reset(): void {
    this.#notifyFn = DEFAULT_NOTIFY;
    this.#batchNotifyFn = DEFAULT_BATCH_NOTIFY;
    this.#scheduleFn = DEFAULT_SCHEDULE;
    this.#customSchedule = false;
  }

  wrapNotify(callback: () => void): void {
    this.#notifyFn(callback);
  }

  wrapBatch(callback: () => void): void {
    this.#batchNotifyFn(callback);
  }

  hasCustomScheduler(): boolean {
    return this.#customSchedule;
  }

  scheduleWithCustom(callback: () => void): void {
    this.#scheduleFn(callback);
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
