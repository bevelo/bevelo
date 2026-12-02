/**
 * @stable
 */
import { createContext, createElement, Fragment, useContext, useState, useSyncExternalStore } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from "react";
import * as ToastParts from "./toast-parts";
import { toastPrimitive, toastStatusGlyph } from "@bevelo/core/primitives/toast";
import type {
  PrimitiveToastApi,
  PrimitiveToastItem,
  PrimitiveToastOptions,
  ToastMessage,
  ToastPosition,
  ToastSchedule,
} from "@bevelo/core/primitives/toast";
import { descriptionNode } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { renderElement } from "./primitive";
import type { PartElementProps, RenderProp } from "./primitive";
import type { Overlays } from "./overlays";

// Toasts on the headless path.
//
// `toastPrimitive` owns the message list's consequences — the dismissed record,
// the exit snapshot, the timers and their pause/resume, and every part's
// attributes and listeners. This file owns the elements: the region is portalled
// into the layer root, each message set is rendered from the primitive's state,
// and the entry/exit watchers (`beginEnter`/`whenSettled`) run on the elements
// they were written for.
//
// The two things a DOM-free kernel cannot do are both here:
//
// - `api.reconcile()` starts whatever timers the message list is owed. The
//   view-based component ran it from an effect that watched `messages`; a layout
//   effect after every commit is the same moment, and reconcile is idempotent.
// - The exit is settled by the DOM, not by the primitive: `whenSettled` reports
//   when the closing node finished animating, and `api.settle(id)` drops the
//   snapshot then. The same call is what prunes the entry record.
//
// The message's own chrome is the reference's: a title row with the status glyph
// and the words, an optional description, an optional footer (action plus its
// remaining-time ring, and/or a determinate progress bar) and a close button.
// Every one of those is a part of the primitive, so the exported composition
// surface and the whole component render the same attributes and listeners.

export interface ToasterItemState {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status?: "info" | "success" | "warning" | "error" | "loading" | undefined;
  readonly type?: "info" | "success" | "warning" | "error" | "loading" | undefined;
  readonly data?: unknown;
  readonly action?:
    | { readonly label: string; readonly onAction?: () => unknown }
    | undefined;
  readonly cancel?:
    | { readonly label: string; readonly onCancel?: () => unknown }
    | undefined;
  readonly leaving: boolean;
  readonly index: number;
  readonly expanded: boolean;
}

interface ToastItemScope {
  readonly item: ToasterItemState;
  readonly toaster?: Toaster | undefined;
}

const ToastItemScopeContext = createContext<ToastItemScope | null>(null);

/** The region's part state, as a render function sees it. */
interface ToastRegionState {
  readonly items: readonly PrimitiveToastItem[];
  readonly expanded: boolean;
  readonly label: string;
  readonly position: ToastPosition;
  readonly state: string;
  readonly leaving?: boolean | undefined;
  readonly index?: number | undefined;
}

export type ToastProps = {
  /** The host's messages, in render order. */
  messages?: readonly ToastMessage[] | undefined;
  /** Compound item children when `Toast` is rendered per item inside `ToastRegion`. */
  children?: ReactNode;
  /** Accessible name of the region. */
  label?: string | undefined;
  /** Accessible name of every close button, one name for the whole region. */
  dismissLabel?: string | undefined;
  /** Where the region is anchored; a styling and stacking decision. */
  position?: ToastPosition | undefined;
  /** Reports a removal; the host owns the list that follows. */
  onDismiss?: ((id: string) => void) | undefined;
  /** Reports an action-button press; the host decides what it does. */
  onAction?: ((id: string) => void) | undefined;
  /** Timer injection; defaults to a setTimeout wrapper. */
  schedule?: ToastSchedule | undefined;
  /** The clock remaining-time math reads. Defaults to Date.now. */
  now?: (() => number) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  /** Replace the region or toast element. It receives the part's props and state. */
  render?:
    | RenderProp<
        PartElementProps<ToastRegionState & ToasterItemState>,
        ToastRegionState & ToasterItemState
      >
    | undefined;
  /** The region's element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`dismiss`, `settle`, the pointer/focus verbs) while mounted. */
  controller?: Controller<PrimitiveToastApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One empty list, so a missing prop does not look like a change per render. */
const NO_MESSAGES: readonly ToastMessage[] = [];

export function Toast(props: ToastProps): ReactNode {
  const itemScope = useContext(ToastItemScopeContext);
  const {
    messages,
    children,
    label = "Notifications",
    dismissLabel = "Dismiss",
    position = "bottom-right",
    onDismiss,
    onAction,
    schedule,
    now,
    className,
    style,
    render,
    ref,
    controller,
    ...element
  } = props;

  if (itemScope !== null) {
    const item = itemScope.item;
    const itemProps: Record<string, unknown> = {
      ...element,
      className,
      style,
      ref,
      role: "status",
      "data-part": "toast",
      "data-slot": "toast",
      ...(item.status ? { "data-status": item.status, "data-type": item.status } : {}),
      "data-expanded": item.expanded ? "" : undefined,
      children,
    };
    const state = {
      items: [],
      label,
      position,
      state: "open",
      ...item,
    } as ToastRegionState & ToasterItemState;
    return renderElement("div", itemProps, render as never, state);
  }

  const handle = usePrimitive(toastPrimitive, {
    messages: messages ?? NO_MESSAGES,
    label,
    dismissLabel,
    position,
    ...(onDismiss === undefined ? {} : { onDismiss }),
    ...(onAction === undefined ? {} : { onAction }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(now === undefined ? {} : { now }),
  });

  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as ToastRegionState;
  const items = state.items ?? [];

  return usePart<ToastRegionState>(
    handle as never,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: items.map((item, index) => (
        <ToastItem
          key={item.id}
          handle={handle as never}
          item={item}
          index={index}
        />
      )),
    },
    render as never,
    { portal: true },
  );
}

Toast.displayName = "Toast";

/** One message set: the repeated unit of the region. */
function ToastItem(props: {
  readonly handle: HeadlessHandle<PrimitiveToastOptions, unknown, unknown>;
  readonly item: PrimitiveToastItem;
  readonly index: number;
}): ReactNode {
  const { item, index } = props;
  const handle = props.handle;

  const address = { index };
  const icon = usePart(
    handle,
    "icon",
    { children: descriptionNode(toastStatusGlyph(item.status)) },
    undefined,
    address,
  );
  const title = usePart(
    handle,
    "title",
    { children: createElement(Fragment, null, icon, item.message.title) },
    undefined,
    address,
  );
  const description = usePart(
    handle,
    "description",
    { children: item.message.description },
    undefined,
    address,
  );
  // The fill circle is a part of its own (its `data-part` and animation style
  // come from the primitive), so it is rendered with its static geometry and
  // the primitive's props merged over it.
  const ringFill = usePart(
    handle,
    "timer-ring-fill",
    {
      cx: "8",
      cy: "8",
      r: "7",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      pathLength: "100",
    },
    undefined,
    address,
  );
  const ring = usePart(
    handle,
    "timer-ring",
    {
      children: (
        <svg viewBox="0 0 16 16" width="16" height="16" focusable="false">
          <circle
            cx="8"
            cy="8"
            r="7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            opacity="0.25"
          />
          {ringFill}
        </svg>
      ),
    },
    undefined,
    address,
  );
  const action = usePart(
    handle,
    "action",
    { children: item.message.action?.label },
    undefined,
    address,
  );
  const actions = usePart(
    handle,
    "actions",
    { children: createElement(Fragment, null, ring, action) },
    undefined,
    address,
  );
  const progressFill = usePart(handle, "progress-fill", {}, undefined, address);
  const progress = usePart(
    handle,
    "progress",
    { children: progressFill },
    undefined,
    address,
  );
  const footer = usePart(
    handle,
    "footer",
    { children: createElement(Fragment, null, actions, progress) },
    undefined,
    address,
  );
  const close = usePart(handle, "close", { children: "×" }, undefined, address);

  return usePart(
    handle,
    "toast",
    {
      children: createElement(Fragment, null, title, description, footer, close),
    },
    undefined,
    address,
  );
}

export interface ToasterOptions {
  readonly id?: string | undefined;
  readonly max?: number | undefined;
  readonly duration?: number | undefined;
  readonly overlays?: Overlays | undefined;
}

export interface ToastInput {
  readonly id?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status?: "info" | "success" | "warning" | "error" | "loading" | undefined;
  readonly type?: "info" | "success" | "warning" | "error" | "loading" | undefined;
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
  readonly cancel?:
    | { readonly label: string; readonly onCancel?: () => unknown }
    | undefined;
  readonly onDismiss?: ((details: { readonly reason: string }) => void) | undefined;
}

export interface Toaster {
  (input: string | ToastInput, options?: Omit<ToastInput, "title">): string;
  readonly id: string;
  subscribe(listener: () => void): () => void;
  messages(): readonly ToastMessage[];
  /** @internal */
  _items?: () => readonly ToasterItemState[];
  toast(input: ToastInput): string;
  success(input: string | ToastInput, options?: Omit<ToastInput, "title" | "status">): string;
  info(input: string | ToastInput, options?: Omit<ToastInput, "title" | "status">): string;
  warning(input: string | ToastInput, options?: Omit<ToastInput, "title" | "status">): string;
  error(input: string | ToastInput, options?: Omit<ToastInput, "title" | "status">): string;
  loading(input: string | ToastInput, options?: Omit<ToastInput, "title" | "status">): string;
  promise<T>(
    task: Promise<T> | (() => Promise<T>),
    messages: {
      readonly loading: string | ToastInput;
      readonly success: string | ToastInput | ((value: T) => string | ToastInput);
      readonly error: string | ToastInput | ((error: unknown) => string | ToastInput);
    },
  ): Promise<T>;
  update(
    id: string,
    input: Partial<ToastInput> & { readonly type?: ToastInput["status"] },
  ): boolean;
  dismiss(id?: string, reason?: string): void;
  action(id: string): void;
  clear(): void;
}

const EMPTY_TOASTS: readonly ToastMessage[] = [];
const EMPTY_ITEM_STATES: readonly ToasterItemState[] = [];

function normalizeToastInput(
  input: string | ToastInput,
  options?: Omit<ToastInput, "title">,
  forcedStatus?: ToastInput["status"],
): ToastInput {
  const base: ToastInput =
    typeof input === "string"
      ? { title: input, ...options }
      : { ...input, ...options };
  return forcedStatus !== undefined ? { ...base, status: forcedStatus } : base;
}

/** Creates an imperative toaster store consumable by `<ToastRegion toaster={...} />`. */
export function createToaster(options: ToasterOptions = {}): Toaster {
  const id = options.id ?? `toaster-${Math.random().toString(36).slice(2, 8)}`;
  const max = options.max ?? 5;
  const defaultDuration = options.duration;
  let seq = 0;
  let list: ToastMessage[] = [];
  let richList: ToasterItemState[] = [];
  const actions = new Map<string, () => unknown>();
  const dismissHandlers = new Map<string, (details: { readonly reason: string }) => void>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  const push = (input: ToastInput): string => {
    const tid = input.id ?? `toast-${++seq}`;
    const resolvedStatus = input.status ?? input.type;
    const duration = input.duration ?? defaultDuration;
    if (input.action?.onAction) actions.set(tid, input.action.onAction);
    if (input.onDismiss) dismissHandlers.set(tid, input.onDismiss);
    const coreIntent =
      resolvedStatus === "loading" ? "info" : resolvedStatus;
    const msg: ToastMessage = {
      id: tid,
      title: input.title,
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(coreIntent !== undefined ? { intent: coreIntent } : {}),
      ...(duration !== undefined ? { duration } : {}),
      ...(input.action !== undefined ? { action: { label: input.action.label } } : {}),
    } as ToastMessage;
    const rich: ToasterItemState = {
      id: tid,
      title: input.title,
      description: input.description,
      status: resolvedStatus,
      type: resolvedStatus,
      data: input.data,
      action: input.action,
      cancel: input.cancel,
      leaving: false,
      index: 0,
      expanded: false,
    };
    list = [...list.filter((m) => m.id !== tid), msg].slice(-max);
    richList = [...richList.filter((m) => m.id !== tid), rich]
      .slice(-max)
      .map((entry, idx) => ({ ...entry, index: idx }));
    notify();
    return tid;
  };

  const update = (
    tid: string,
    patch: Partial<ToastInput> & { readonly type?: ToastInput["status"] },
  ): boolean => {
    const existingIdx = richList.findIndex((m) => m.id === tid);
    if (existingIdx === -1) return false;
    const prev = richList[existingIdx]!;
    const resolvedStatus = patch.status ?? patch.type ?? prev.status;
    const merged: ToastInput = {
      id: tid,
      title: patch.title ?? prev.title,
      description: patch.description ?? prev.description,
      status: resolvedStatus,
      duration: patch.duration ?? defaultDuration,
      data: patch.data ?? prev.data,
      action: patch.action ?? prev.action,
      cancel: patch.cancel ?? prev.cancel,
    };
    push(merged);
    return true;
  };

  const dismiss = (tid?: string, reason = "dismiss"): void => {
    if (tid === undefined) {
      for (const item of richList) {
        dismissHandlers.get(item.id)?.({ reason });
      }
      actions.clear();
      dismissHandlers.clear();
      list = [];
      richList = [];
      notify();
      return;
    }
    const prevLen = list.length;
    list = list.filter((m) => m.id !== tid);
    richList = richList
      .filter((m) => m.id !== tid)
      .map((entry, idx) => ({ ...entry, index: idx }));
    actions.delete(tid);
    const onDismiss = dismissHandlers.get(tid);
    dismissHandlers.delete(tid);
    if (list.length !== prevLen) {
      onDismiss?.({ reason });
      notify();
    }
  };

  const call = ((input: string | ToastInput, opts?: Omit<ToastInput, "title">) =>
    push(normalizeToastInput(input, opts))) as Toaster;

  Object.defineProperty(call, "id", { value: id, enumerable: true });
  call.subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  call.messages = () => list;
  call._items = () => richList;
  call.toast = push;
  call.success = (input, opts) => push(normalizeToastInput(input, opts, "success"));
  call.info = (input, opts) => push(normalizeToastInput(input, opts, "info"));
  call.warning = (input, opts) => push(normalizeToastInput(input, opts, "warning"));
  call.error = (input, opts) => push(normalizeToastInput(input, opts, "error"));
  call.loading = (input, opts) => push(normalizeToastInput(input, opts, "loading"));
  call.promise = (task, msgs) => {
    const tid = call.loading(msgs.loading);
    const p = typeof task === "function" ? task() : task;
    return p.then(
      (value) => {
        const resolved = typeof msgs.success === "function" ? msgs.success(value) : msgs.success;
        const patch = typeof resolved === "string" ? { title: resolved } : resolved;
        update(tid, { ...patch, status: "success" });
        return value;
      },
      (err) => {
        const resolved = typeof msgs.error === "function" ? msgs.error(err) : msgs.error;
        const patch = typeof resolved === "string" ? { title: resolved } : resolved;
        update(tid, { ...patch, status: "error" });
        throw err;
      },
    );
  };
  call.update = update;
  call.dismiss = dismiss;
  call.action = (tid) => {
    actions.get(tid)?.();
  };
  call.clear = () => dismiss();

  if (options.overlays) {
    options.overlays.add("toaster", { toaster: call }, id);
  }

  return call;
}

export interface ToastRegionProps extends Omit<ToastProps, "messages" | "children"> {
  readonly toaster: Toaster;
  readonly side?: ToastPosition | "top" | "bottom" | "left" | "right" | undefined;
  readonly align?: "start" | "center" | "end" | undefined;
  readonly maxVisible?: number | undefined;
  readonly expanded?: boolean | undefined;
  readonly shortcut?: string | undefined;
  readonly children?: ReactNode | ((item: ToasterItemState) => ReactNode);
}

function resolveRegionPosition(
  position: ToastPosition | undefined,
  side: ToastRegionProps["side"],
  align: ToastRegionProps["align"],
): ToastPosition | undefined {
  if (position !== undefined) return position;
  if (side === undefined) return undefined;
  if (side === "top" || side === "bottom") {
    const h = align === "start" ? "left" : align === "end" ? "right" : "center";
    return `${side}-${h}` as ToastPosition;
  }
  if (side === "left" || side === "right") {
    return `bottom-${side}` as ToastPosition;
  }
  return side;
}

export function ToastRegion({
  toaster,
  side,
  align,
  position,
  maxVisible,
  expanded = false,
  shortcut: _shortcut,
  children,
  label = "Notifications",
  className,
  style,
  ...rest
}: ToastRegionProps): ReactNode {
  const messages = useSyncExternalStore(
    toaster.subscribe,
    toaster.messages,
    () => EMPTY_TOASTS,
  );
  const richItems = useSyncExternalStore(
    toaster.subscribe,
    () => toaster._items?.() ?? EMPTY_ITEM_STATES,
    () => EMPTY_ITEM_STATES,
  );
  const resolvedPosition = resolveRegionPosition(position, side, align);

  if (typeof children === "function") {
    const visible =
      maxVisible !== undefined && maxVisible > 0 ? richItems.slice(-maxVisible) : richItems;
    if (visible.length === 0) return null;
    return createElement(
      "div",
      {
        role: "region",
        "aria-label": label,
        "data-slot": "toast-region",
        "data-part": "root",
        "data-position": resolvedPosition ?? "bottom-right",
        "data-expanded": expanded ? "" : undefined,
        className,
        style,
        ...rest,
      },
      visible.map((item, idx) => {
        const itemState: ToasterItemState = { ...item, index: idx, expanded };
        return createElement(
          ToastItemScopeContext.Provider,
          { key: item.id, value: { item: itemState, toaster } },
          children(itemState),
        );
      }),
    );
  }

  return createElement(Toast, {
    ...rest,
    label,
    className,
    style,
    position: resolvedPosition,
    messages,
    onDismiss: (id) => {
      toaster.dismiss(id);
      rest.onDismiss?.(id);
    },
    onAction: (id) => {
      toaster.action(id);
      rest.onAction?.(id);
    },
  });
}

export function ToastTitle({ children, ...rest }: ComponentPropsWithoutRef<"div">): ReactNode {
  const scope = useContext(ToastItemScopeContext);
  if (scope !== null) {
    return createElement("div", { "data-part": "title", ...rest }, children ?? scope.item.title);
  }
  return ToastParts.ToastTitle({ children, ...rest } as never);
}
export function ToastDescription({ children, ...rest }: ComponentPropsWithoutRef<"div">): ReactNode {
  const scope = useContext(ToastItemScopeContext);
  if (scope !== null) {
    const text = children ?? scope.item.description;
    if (text === undefined || text === null) return null;
    return createElement("p", { "data-part": "description", ...rest }, text);
  }
  return ToastParts.ToastDescription({ children, ...rest } as never);
}
export function ToastClose({
  action,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly action?: (() => unknown) | undefined;
}): ReactNode {
  const scope = useContext(ToastItemScopeContext);
  if (scope !== null) {
    return createElement(
      "button",
      {
        type: "button",
        "data-part": "close",
        ...rest,
        onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
          action?.();
          scope.toaster?.dismiss(scope.item.id, "close-press");
          onClick?.(e);
        },
      },
      children ?? "\u00d7",
    );
  }
  return ToastParts.ToastClose({ onClick, children, ...rest } as never);
}
export function ToastAction({
  action,
  onClick,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type" | "children"> & {
  readonly action?: (() => unknown) | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly pending: boolean; readonly error: unknown }) => ReactNode);
}): ReactNode {
  const scope = useContext(ToastItemScopeContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fn = action ?? scope?.item.action?.onAction;
  const label =
    typeof children === "function"
      ? children({ pending, error })
      : (children ?? scope?.item.action?.label);
  if (scope !== null && label === undefined) return null;
  return createElement(
    "button",
    {
      type: "button",
      "data-part": "action",
      "data-pending": pending ? "" : undefined,
      "data-error": error ? "" : undefined,
      ...rest,
      onClick: async (e: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(e);
        if (!fn) return;
        setError(null);
        try {
          const res = fn();
          if (res && typeof (res as Promise<unknown>).then === "function") {
            setPending(true);
            await res;
            setPending(false);
          }
          if (scope !== null) scope.toaster?.dismiss(scope.item.id, "action");
        } catch (err) {
          setPending(false);
          setError(err);
        }
      },
    },
    label,
  );
}

export { ToastRoot } from "./toast-parts";
export type { ToastRootProps } from "./toast-parts";

/** A controller for a `Toast`: its api, once the region is mounted. */
export function createToastController(): Controller<PrimitiveToastApi> {
  return createController<PrimitiveToastApi>();
}
