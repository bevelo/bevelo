// An imperative toast store with no framework in it. A host creates one,
// passes it to `<Toast toaster={...} />`, and pushes, updates and dismisses
// messages from anywhere; the region subscribes and renders the list.
//
// @stable — follows semver.

import type { ToastMessage } from "@bevelo/core";

type ToastInputStatus = "info" | "success" | "warning" | "error" | "loading";

/** Options for `createToaster`. */
export interface ToasterOptions {
  /** The store's id; generated when left out. */
  readonly id?: string | undefined;
  /** The most messages kept at once; the oldest leave first. Defaults to 5. */
  readonly max?: number | undefined;
  /** Auto-dismiss delay in ms for a message that sets none. */
  readonly duration?: number | undefined;
}

/** One message as a host pushes it. */
export interface ToastInput {
  readonly id?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status?: ToastInputStatus | undefined;
  /** Another spelling of `status`; `status` wins when both are set. */
  readonly type?: ToastInputStatus | undefined;
  readonly duration?: number | undefined;
  readonly dismissible?: boolean | undefined;
  readonly priority?: "polite" | "assertive" | undefined;
  readonly data?: unknown;
  readonly action?:
    | {
        readonly label: string;
        readonly href?: string | undefined;
        readonly onAction?: () => unknown;
      }
    | undefined;
  readonly cancel?: { readonly label: string; readonly onCancel?: () => unknown } | undefined;
  readonly onDismiss?: ((details: { readonly reason: string }) => void) | undefined;
}

type ShortcutOptions = Omit<ToastInput, "title" | "status">;

/** The store `createToaster` returns. Calling it pushes a message and returns its id. */
export interface Toaster {
  (input: string | ToastInput, options?: Omit<ToastInput, "title">): string;
  readonly id: string;
  subscribe(listener: () => void): () => void;
  messages(): readonly ToastMessage[];
  toast(input: ToastInput): string;
  success(input: string | ToastInput, options?: ShortcutOptions): string;
  info(input: string | ToastInput, options?: ShortcutOptions): string;
  warning(input: string | ToastInput, options?: ShortcutOptions): string;
  error(input: string | ToastInput, options?: ShortcutOptions): string;
  loading(input: string | ToastInput, options?: ShortcutOptions): string;
  /** Shows the loading message, then swaps it for the success or error message. */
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
  /** Removes one message, or every message when `id` is left out. */
  dismiss(id?: string, reason?: string): void;
  /** Runs the message's `action.onAction`. */
  action(id: string): void;
  clear(): void;
}

interface Entry {
  readonly input: ToastInput & { readonly id: string };
  readonly message: ToastMessage;
}

function normalize(
  input: string | ToastInput,
  options?: Omit<ToastInput, "title">,
  status?: ToastInputStatus,
): ToastInput {
  const base: ToastInput = typeof input === "string" ? { title: input, ...options } : { ...input, ...options };
  return status === undefined ? base : { ...base, status };
}

/** Creates an imperative toast store for `<Toast toaster={...} />`. */
export function createToaster(options: ToasterOptions = {}): Toaster {
  const id = options.id ?? `toaster-${Math.random().toString(36).slice(2, 8)}`;
  const max = options.max ?? 5;
  let seq = 0;
  let entries: Entry[] = [];
  let list: readonly ToastMessage[] = [];
  const listeners = new Set<() => void>();

  const commit = (next: Entry[]): void => {
    entries = next;
    list = next.map((entry) => entry.message);
    for (const listener of [...listeners]) listener();
  };

  const push = (input: ToastInput): string => {
    const tid = input.id ?? `toast-${++seq}`;
    const status = input.status ?? input.type;
    const duration = input.duration ?? options.duration;
    const message: ToastMessage = {
      id: tid,
      title: input.title,
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(status === undefined ? {} : { status: status === "loading" ? "info" : status }),
      ...(duration === undefined ? {} : { duration }),
      ...(input.action === undefined ? {} : { action: { label: input.action.label } }),
    };
    commit([...entries.filter((entry) => entry.input.id !== tid), { input: { ...input, id: tid }, message }].slice(-max));
    return tid;
  };

  const update = (tid: string, patch: Partial<ToastInput>): boolean => {
    const previous = entries.find((entry) => entry.input.id === tid)?.input;
    if (previous === undefined) return false;
    push({
      ...previous,
      ...patch,
      id: tid,
      title: patch.title ?? previous.title,
      status: patch.status ?? patch.type ?? previous.status ?? previous.type,
    });
    return true;
  };

  const dismiss = (tid?: string, reason = "dismiss"): void => {
    const leaving = tid === undefined ? entries : entries.filter((entry) => entry.input.id === tid);
    if (leaving.length === 0) return;
    commit(tid === undefined ? [] : entries.filter((entry) => entry.input.id !== tid));
    for (const entry of leaving) entry.input.onDismiss?.({ reason });
  };

  const call = ((input: string | ToastInput, opts?: Omit<ToastInput, "title">) =>
    push(normalize(input, opts))) as Toaster;
  Object.defineProperty(call, "id", { value: id, enumerable: true });
  return Object.assign(call, {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    messages: () => list,
    toast: push,
    success: (input: string | ToastInput, opts?: ShortcutOptions) => push(normalize(input, opts, "success")),
    info: (input: string | ToastInput, opts?: ShortcutOptions) => push(normalize(input, opts, "info")),
    warning: (input: string | ToastInput, opts?: ShortcutOptions) => push(normalize(input, opts, "warning")),
    error: (input: string | ToastInput, opts?: ShortcutOptions) => push(normalize(input, opts, "error")),
    loading: (input: string | ToastInput, opts?: ShortcutOptions) => push(normalize(input, opts, "loading")),
    promise<T>(
      task: Promise<T> | (() => Promise<T>),
      messages: Parameters<Toaster["promise"]>[1],
    ): Promise<T> {
      const tid = call.loading(messages.loading);
      const settle = (resolved: string | ToastInput, status: ToastInputStatus): void => {
        update(tid, { ...(typeof resolved === "string" ? { title: resolved } : resolved), status });
      };
      return (typeof task === "function" ? task() : task).then(
        (value) => {
          settle(typeof messages.success === "function" ? messages.success(value) : messages.success, "success");
          return value;
        },
        (error: unknown) => {
          settle(typeof messages.error === "function" ? messages.error(error) : messages.error, "error");
          throw error;
        },
      );
    },
    update,
    dismiss,
    action(tid: string) {
      void entries.find((entry) => entry.input.id === tid)?.input.action?.onAction?.();
    },
    clear: () => dismiss(),
  });
}
