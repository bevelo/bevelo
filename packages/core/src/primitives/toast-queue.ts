// A queue of toasts and the function that adds to it. Framework-free: a region
// shows it. The queue holds data and decides nothing about time or focus; the
// region runs timers only for the toasts it shows, so a toast never expires
// unseen.
//
// Internal module: re-exported from `primitives/toast`.

import { notifyListeners } from "@bevelo/runtime/store";

/** What a toast is about. `"error"` is announced assertively, and `"loading"` stays until updated. */
export type QueuedToastType = "default" | "success" | "error" | "info" | "warning" | "loading";

/** Why a toast closed. */
export type ToastDismissReason =
  | "timeout"
  | "close-press"
  | "swipe"
  | "escape-key"
  | "action"
  | "imperative";

/** What `onDismiss` receives. `cancel()` keeps the toast, like a swipe that snaps back. */
export interface ToastDismissDetails {
  readonly reason: ToastDismissReason;
  readonly event: Event | undefined;
  readonly canceled: boolean;
  cancel(): void;
}

/** A button in the toast that does something, like Undo. */
export interface QueuedToastAction<Content = string> {
  readonly label: Content;
  /** Runs when it's pressed. A returned Promise marks it pending and holds the toast open until it settles. */
  readonly onAction?: ((event?: Event) => unknown) | undefined;
  /** Makes the action a link. */
  readonly href?: string | undefined;
  /** Whether pressing it dismisses the toast. Defaults to true. */
  readonly dismiss?: boolean | undefined;
}

/** A button that dismisses the toast, like Cancel. */
export interface QueuedToastCancel<Content = string> {
  readonly label: Content;
  /** Runs when it's pressed, before the toast closes. */
  readonly onCancel?: ((event?: Event) => unknown) | undefined;
}

/** Everything a toast can say and do. */
export interface QueuedToastOptions<Content = string> {
  /** A toast with this id that's still showing is updated instead of added again. */
  readonly id?: string | undefined;
  readonly title?: Content | undefined;
  readonly description?: Content | undefined;
  /** What it's about. Defaults to `"default"`. */
  readonly type?: QueuedToastType | undefined;
  /** Another name for `type`. */
  readonly status?: QueuedToastType | undefined;
  /** How long it shows, in ms, while nothing pauses it. `Infinity` keeps it until dismissed. */
  readonly duration?: number | undefined;
  /** How screen readers announce it. Defaults to assertive for errors, polite otherwise. */
  readonly priority?: "polite" | "assertive" | undefined;
  readonly action?: QueuedToastAction<Content> | undefined;
  readonly cancel?: QueuedToastCancel<Content> | undefined;
  /** Whether swiping, Escape and close buttons dismiss it. Timers and `dismiss()` still do. Defaults to true. */
  readonly dismissible?: boolean | undefined;
  /** Anything else, for the host's own rendering. */
  readonly data?: unknown;
  /** Runs when it closes, with why. `details.cancel()` keeps it. */
  readonly onDismiss?: ((details: ToastDismissDetails) => void) | undefined;
}

/** A toast in the queue, as a region renders it. */
export interface QueuedToast<Content = string>
  extends Omit<QueuedToastOptions<Content>, "id" | "type" | "status" | "duration" | "priority"> {
  readonly id: string;
  readonly type: QueuedToastType;
  /** The same as `type`. */
  readonly status: QueuedToastType;
  readonly duration: number;
  readonly priority: "polite" | "assertive";
  /** Increases with every update, so a region announces it again and restarts its timer. */
  readonly version: number;
  /** When it was added, relative to the others. Newer toasts have a higher order. */
  readonly order: number;
}

type ToastQueueShorthand<Content> = (
  message: Content | QueuedToastOptions<Content>,
  options?: QueuedToastOptions<Content>,
) => string;

/** A queue of toasts. Call it to show one; it returns the toast's id. */
export interface ToastQueue<Content = string> {
  (message: Content | QueuedToastOptions<Content>, options?: QueuedToastOptions<Content>): string;
  success: ToastQueueShorthand<Content>;
  error: ToastQueueShorthand<Content>;
  info: ToastQueueShorthand<Content>;
  warning: ToastQueueShorthand<Content>;
  /** A toast that stays until it's updated or dismissed. */
  loading: ToastQueueShorthand<Content>;
  /** A loading toast that becomes a success or an error when the task settles. A toast dismissed while loading stays closed. */
  promise<Value>(
    task: Promise<Value> | (() => Promise<Value>),
    messages: {
      readonly loading: Content | QueuedToastOptions<Content>;
      readonly success?: Content | QueuedToastOptions<Content> | ((value: Value) => Content | QueuedToastOptions<Content>);
      readonly error?: Content | QueuedToastOptions<Content> | ((error: unknown) => Content | QueuedToastOptions<Content>);
    },
    options?: QueuedToastOptions<Content>,
  ): Promise<Value>;
  /** Changes a toast that's still showing and restarts its timer. False when it already closed. */
  update(id: string, options: Content | QueuedToastOptions<Content>): boolean;
  /** Closes one toast, or every toast without an id. */
  dismiss(id?: string): void;
  /** Closes every toast. */
  clear(): void;
  /** The toasts, newest first. The same array until something changes. */
  toasts(): readonly QueuedToast<Content>[];
  /** Calls `listener` whenever a toast is added, updated or closed. */
  subscribe(listener: () => void): () => void;
}

/** Options for `createToastQueue`. */
export interface ToastQueueOptions {
  /** How long toasts show, in ms, unless a toast says otherwise. Defaults to 5000. */
  readonly duration?: number | undefined;
  /** How many toasts the queue keeps; the oldest closes first. Defaults to no limit. */
  readonly max?: number | undefined;
}

const closers = /* @__PURE__ */ new WeakMap<object, (id: string, reason: ToastDismissReason, event?: Event) => boolean>();

/** Closes a toast for a reason, unless its `onDismiss` cancels. Returns whether it closed. */
export function closeQueuedToast(
  queue: object,
  id: string,
  reason: ToastDismissReason,
  event?: Event,
): boolean {
  return closers.get(queue)?.(id, reason, event) ?? false;
}

let orders = 0;

// A plain object of options, rather than content like a string or an element.
// Framework elements are plain objects too, so they're told apart by their markers.
function isOptions(value: unknown): value is QueuedToastOptions<unknown> {
  if (value === null || typeof value !== "object") {
    return false;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) {
    return false;
  }
  return !("$$typeof" in value) && !("__v_isVNode" in value);
}

/** Creates a queue of toasts a toast region shows. */
export function createToastQueue<Content = string>(options: ToastQueueOptions = {}): ToastQueue<Content> {
  const defaultDuration = options.duration ?? 5000;
  const max = options.max ?? Infinity;
  let ids = 0;
  let toasts: readonly QueuedToast<Content>[] = [];
  const listeners = new Set<() => void>();
  const notify = (): void => {
    notifyListeners(listeners);
  };

  const resolve = (
    input: Content | QueuedToastOptions<Content>,
    extra?: QueuedToastOptions<Content>,
  ): QueuedToastOptions<Content> => {
    const base = isOptions(input) ? (input as QueuedToastOptions<Content>) : { title: input as Content };
    return { ...base, ...extra };
  };

  // Fills in what a toast leaves out, from its type.
  const complete = (next: QueuedToastOptions<Content>, previous?: QueuedToast<Content>): QueuedToast<Content> => {
    const type = next.type ?? next.status ?? previous?.type ?? "default";
    // A loading toast that becomes a result starts a fresh duration of its own.
    const typeChanged = previous !== undefined && type !== previous.type;
    const { status: _status, ...rest } = next;
    return {
      ...previous,
      ...rest,
      id: next.id ?? previous?.id ?? `toast-${++ids}`,
      type,
      status: type,
      duration:
        next.duration ??
        (typeChanged ? undefined : previous?.duration) ??
        (type === "loading" ? Infinity : defaultDuration),
      priority:
        next.priority ??
        (typeChanged ? undefined : previous?.priority) ??
        (type === "error" ? "assertive" : "polite"),
      version: (previous?.version ?? 0) + 1,
      order: previous?.order ?? ++orders,
    };
  };

  const close = (id: string, reason: ToastDismissReason, event?: Event): boolean => {
    const toast = toasts.find((item) => item.id === id);
    if (toast === undefined) {
      return false;
    }
    let canceled = false;
    const details: ToastDismissDetails = {
      reason,
      event,
      get canceled() {
        return canceled;
      },
      cancel() {
        canceled = true;
      },
    };
    toast.onDismiss?.(details);
    if (canceled) {
      return false;
    }
    toasts = toasts.filter((item) => item !== toast);
    notify();
    return true;
  };

  const update = (id: string, input: Content | QueuedToastOptions<Content>): boolean => {
    const index = toasts.findIndex((toast) => toast.id === id);
    if (index === -1) {
      return false;
    }
    const next = [...toasts];
    next[index] = complete({ ...resolve(input), id }, toasts[index]);
    toasts = next;
    notify();
    return true;
  };

  const add = (input: QueuedToastOptions<Content>): string => {
    const existing = input.id === undefined ? undefined : toasts.find((toast) => toast.id === input.id);
    if (existing !== undefined) {
      update(existing.id, input);
      return existing.id;
    }
    const toast = complete(input);
    toasts = [toast, ...toasts];
    const overflow = toasts.slice(max);
    notify();
    for (const old of overflow) {
      close(old.id, "imperative");
    }
    return toast.id;
  };

  const typed =
    (type: QueuedToastType): ToastQueueShorthand<Content> =>
    (message, extra) =>
      add({ ...resolve(message, extra), type });

  const queue = ((message: Content | QueuedToastOptions<Content>, extra?: QueuedToastOptions<Content>) =>
    add(resolve(message, extra))) as ToastQueue<Content>;

  const promise = <Value,>(
    task: Promise<Value> | (() => Promise<Value>),
    messages: {
      readonly loading: Content | QueuedToastOptions<Content>;
      readonly success?: Content | QueuedToastOptions<Content> | ((value: Value) => Content | QueuedToastOptions<Content>);
      readonly error?: Content | QueuedToastOptions<Content> | ((error: unknown) => Content | QueuedToastOptions<Content>);
    },
    extra?: QueuedToastOptions<Content>,
  ): Promise<Value> => {
    const id = add({ ...resolve(messages.loading, extra), type: "loading" });
    const settle = <T,>(
      type: QueuedToastType,
      message: Content | QueuedToastOptions<Content> | ((value: T) => Content | QueuedToastOptions<Content>) | undefined,
      value: T,
    ): void => {
      if (message === undefined) {
        close(id, "imperative");
        return;
      }
      const result = typeof message === "function" ? (message as (value: T) => Content | QueuedToastOptions<Content>)(value) : message;
      update(id, { ...resolve(result), type });
    };
    let running: Promise<Value>;
    try {
      running = typeof task === "function" ? task() : task;
    } catch (error) {
      running = Promise.reject(error);
    }
    return running.then(
      (value) => {
        settle("success", messages.success, value);
        return value;
      },
      (error: unknown) => {
        settle("error", messages.error, error);
        throw error;
      },
    );
  };

  const dismiss = (id?: string): void => {
    for (const toast of id === undefined ? toasts : toasts.filter((item) => item.id === id)) {
      close(toast.id, "imperative");
    }
  };

  Object.assign(queue, {
    success: typed("success"),
    error: typed("error"),
    info: typed("info"),
    warning: typed("warning"),
    loading: typed("loading"),
    promise,
    update,
    dismiss,
    clear: () => dismiss(),
    toasts: () => toasts,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  });
  closers.set(queue, close);
  return queue;
}
