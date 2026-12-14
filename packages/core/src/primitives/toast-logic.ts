// Toasts: a host-owned list of transient messages, announced by their own live
// region and removed on a timer the host supplies.
//
// Three decisions shape the rest:
//
// 1. The accessibility announcement is the message's live-region role, never
//    platform's `announce`. Using both would speak every toast twice: the
//    role=status/alert node is itself a polite/assertive live region, and
//    platform's separate region writes the same text a task later. Errors use
//    role=alert (assertive), everything else role=status (polite).
// 2. Dismissal is local knowledge, then reported, and its removal is deferred.
//    The host owns the `messages` list, so the component cannot delete from it;
//    it records the id in a dismissed set and calls onDismiss(id) so the host can
//    remove it from its own list. The toast leaves the list at once, but stays in
//    the document as an `[data-ending-style]` node while its exit animation runs
//    (a snapshot of the message, so the host's removal cannot pull the node out
//    from under the animation), and the view drops it when the animation settles.
//    When the id disappears from props the record is pruned, so a re-used id
//    renders again.
// 3. Time is an input. Each message's `duration` is read as data and the timer
//    is handed to the injected `schedule` prop; the component never touches a
//    clock, and a test can fire the timer without waiting. The default schedule
//    is the smallest setTimeout wrapper, and every handle is cancelled when the
//    instance is disposed or the message leaves.
//
// The close button's accessible name is a prop (`dismissLabel`) rather than a
// fixed English word, so a host can translate it like the rest of its copy.
//
// The region is portalled so an ancestor's `overflow: hidden` or stacking
// context cannot clip it.
//
// Internal module: not a public subpath.

import { notifyListeners } from "@bevelo/runtime/store";

/** How a message is announced and styled. */
export type ToastStatus = "info" | "success" | "error" | "warning";

/** Where the region sits. A document-level position, so it lives on the region. */
export type ToastPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

/** One message the host asks the region to show. */
export interface ToastMessage {
  /** Stable identity; dismissals are reported by id. */
  readonly id: string;
  /** The message's main line. */
  readonly title: string;
  /** Supporting line, announced as part of the same live region. */
  readonly description?: string;
  /** Defaults to "info". */
  readonly status?: ToastStatus;
  /** Auto-dismiss after this many ms. Absent or non-positive means "stay" —
      which is also how a notification (someone else's message, handled by a
      person) differs from a toast (feedback on the reader's own action). */
  readonly duration?: number;
  /** An action the message offers, like Undo. Rendered as a button; the press
      is reported through onAction with the message id. */
  readonly action?: { readonly label: string };
  /** Determinate progress, 0 to 1, drawn as a thin bar for work still running.
      Out-of-range values are clamped, not rejected. */
  readonly progress?: number;
}

/** What an injected scheduler returns; either shape can be cancelled. */
export type ToastScheduleHandle = { cancel?(): void } | (() => void) | undefined;

/** The injected scheduler: run the callback after the delay, returning
 * something that cancels it. */
export type ToastSchedule = (run: () => void, delayMs: number) => ToastScheduleHandle;

/** The imperative surface, for a host that dismisses from outside the list. */
export interface ToastApi {
  /** Removes a message and reports it, exactly like its close button. */
  dismiss(id: string): void;
}

/** A toaster message's status; `loading` shows as `info` and stays until it settles. */
export type ToasterStatus = ToastStatus | "loading";

/** What a toaster call takes. */
export interface ToastInput {
  readonly id?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status?: ToasterStatus | undefined;
  /** Another spelling of `status`; `status` wins when both are set. */
  readonly type?: ToasterStatus | undefined;
  /** Auto-dismiss after this many ms; absent or non-positive stays. */
  readonly duration?: number | undefined;
  /** Anything the host's own rendering of the message reads. */
  readonly data?: unknown;
  readonly action?: { readonly label: string; readonly onAction?: () => unknown } | undefined;
  readonly cancel?: { readonly label: string; readonly onCancel?: () => unknown } | undefined;
  /** Reported once when the message leaves, with why. */
  readonly onDismiss?: ((details: { readonly reason: string }) => void) | undefined;
}

/** One message as a toaster holds it: what a host's own rendering reads. */
export interface ToasterItem {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status?: ToasterStatus | undefined;
  readonly data?: unknown;
  readonly action?: { readonly label: string; readonly onAction?: () => unknown } | undefined;
  readonly cancel?: { readonly label: string; readonly onCancel?: () => unknown } | undefined;
  /** Position in the list, oldest first. */
  readonly index: number;
}

/** Options for `createToaster`. */
export interface ToasterOptions {
  /** The store's id. Defaults to "toaster". */
  readonly id?: string | undefined;
  /** How many messages are kept at once; the oldest leaves first. Defaults to 5. */
  readonly max?: number | undefined;
  /** The duration a message without its own gets. */
  readonly duration?: number | undefined;
}

type ToasterShorthand = (input: string | ToastInput, options?: Omit<ToastInput, "title" | "status">) => string;

/** An imperative message store: call it to show a message, render it with a toast region. */
export interface Toaster {
  (input: string | ToastInput, options?: Omit<ToastInput, "title">): string;
  readonly id: string;
  subscribe(listener: () => void): () => void;
  /** The messages in render order, as the toast primitive takes them. */
  messages(): readonly ToastMessage[];
  /** The same messages with the data and callbacks a host's rendering reads. */
  items(): readonly ToasterItem[];
  toast(input: ToastInput): string;
  success: ToasterShorthand;
  info: ToasterShorthand;
  warning: ToasterShorthand;
  error: ToasterShorthand;
  loading: ToasterShorthand;
  /** A loading message that becomes success or error when the task settles. */
  promise<T>(
    task: Promise<T> | (() => Promise<T>),
    messages: {
      readonly loading: string | ToastInput;
      readonly success: string | ToastInput | ((value: T) => string | ToastInput);
      readonly error: string | ToastInput | ((error: unknown) => string | ToastInput);
    },
  ): Promise<T>;
  /** Patches a live message; false when no message has that id. */
  update(id: string, input: Partial<ToastInput>): boolean;
  /** Removes one message, or every message without an id. */
  dismiss(id?: string, reason?: string): void;
  /** Runs a message's action callback. */
  action(id: string): void;
  /** Removes every message. */
  clear(): void;
}

function toastInputOf(
  input: string | ToastInput,
  options?: Partial<ToastInput>,
  status?: ToasterStatus,
): ToastInput {
  const base: ToastInput = typeof input === "string" ? { ...options, title: input } : { ...input, ...options };
  return status === undefined ? base : { ...base, status };
}

type ToasterEntry = ToastInput & { readonly id: string };

/** Creates a message store a toast region renders. */
export function createToaster(options: ToasterOptions = {}): Toaster {
  const max = options.max ?? 5;
  let seq = 0;
  let inputs: readonly ToasterEntry[] = [];
  let messages: readonly ToastMessage[] = [];
  let items: readonly ToasterItem[] = [];
  const listeners = new Set<() => void>();

  const commit = (next: readonly ToasterEntry[]): void => {
    inputs = next.slice(-max);
    messages = inputs.map((input) => {
      const status = input.status ?? input.type;
      const duration = status === "loading" ? undefined : (input.duration ?? options.duration);
      return {
        id: input.id,
        title: input.title,
        ...(input.description === undefined ? {} : { description: input.description }),
        ...(status === undefined ? {} : { status: status === "loading" ? "info" : status }),
        ...(duration === undefined ? {} : { duration }),
        ...(input.action === undefined ? {} : { action: { label: input.action.label } }),
      };
    });
    items = inputs.map((input, index) => ({
      id: input.id,
      title: input.title,
      description: input.description,
      status: input.status ?? input.type,
      data: input.data,
      action: input.action,
      cancel: input.cancel,
      index,
    }));
    notifyListeners(listeners);
  };

  const push = (input: ToastInput): string => {
    const id = input.id ?? `toast-${++seq}`;
    commit([...inputs.filter((entry) => entry.id !== id), { ...input, id }]);
    return id;
  };

  // An update moves the message to the newest place, the way a fresh call does.
  const update: Toaster["update"] = (id, patch) => {
    const previous = inputs.find((entry) => entry.id === id);
    if (previous === undefined) return false;
    const status = patch.status ?? patch.type ?? previous.status ?? previous.type;
    commit([...inputs.filter((entry) => entry.id !== id), { ...previous, ...patch, status, id }]);
    return true;
  };

  const dismiss: Toaster["dismiss"] = (id, reason = "dismiss") => {
    const leaving = id === undefined ? inputs : inputs.filter((entry) => entry.id === id);
    if (leaving.length === 0) return;
    commit(id === undefined ? [] : inputs.filter((entry) => entry.id !== id));
    for (const entry of leaving) entry.onDismiss?.({ reason });
  };

  const shorthand =
    (status: ToasterStatus): ToasterShorthand =>
    (input, extra) =>
      push(toastInputOf(input, extra, status));
  const toaster = ((input: string | ToastInput, extra?: Omit<ToastInput, "title">) =>
    push(toastInputOf(input, extra))) as Toaster;
  Object.defineProperty(toaster, "id", { value: options.id ?? "toaster", enumerable: true });
  const promise: Toaster["promise"] = (task, outcome) => {
    const id = toaster.loading(outcome.loading);
    const settle = (next: string | ToastInput, status: ToasterStatus): void => {
      update(id, { ...(typeof next === "string" ? { title: next } : next), status, type: status });
    };
    return (typeof task === "function" ? task() : task).then(
      (value) => {
        settle(typeof outcome.success === "function" ? outcome.success(value) : outcome.success, "success");
        return value;
      },
      (error: unknown) => {
        settle(typeof outcome.error === "function" ? outcome.error(error) : outcome.error, "error");
        throw error;
      },
    );
  };
  return Object.assign(toaster, {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    messages: () => messages,
    items: () => items,
    toast: push,
    success: shorthand("success"),
    info: shorthand("info"),
    warning: shorthand("warning"),
    error: shorthand("error"),
    loading: shorthand("loading"),
    promise,
    update,
    dismiss,
    action(id: string) {
      void inputs.find((entry) => entry.id === id)?.action?.onAction?.();
    },
    clear: () => dismiss(),
  });
}

