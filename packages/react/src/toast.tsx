/**
 * @stable
 */
import { createContext, createElement, Fragment, useContext, useId } from "react";
import type { ComponentPropsWithoutRef, CSSProperties, MouseEvent as ReactMouseEvent, ReactNode, Ref } from "react";
import * as ToastParts from "./toast-parts";
import {
  createToastQueue,
  toastPrimitive,
  toastRegionPrimitive,
  toastStatusGlyph,
} from "@bevelo/core/primitives/toast";
import type {
  PrimitiveToastApi,
  PrimitiveToastItem,
  PrimitiveToastOptions,
  QueuedToast,
  QueuedToastOptions,
  QueuedToastType,
  ToastButtonState,
  ToastMessage,
  ToastPosition,
  ToastQueue,
  ToastRegionApi,
  ToastRegionItem,
  ToastSchedule,
} from "@bevelo/core/primitives/toast";
import { definedProps } from "./compound-helpers";
import { descriptionNode } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import type { Overlays } from "./overlays";

// Two paths share the `Toast` name.
//
// - Inside a `ToastRegion`, `Toast` and its parts render one toast of a
//   toaster's queue on `toastRegionPrimitive`: the region owns the queue's
//   timers, announcements, focus, stacking and swipes, and each part reads its
//   toast from context.
// - Outside one, `<Toast messages={...} />` is the whole host-owned message
//   list on `toastPrimitive`, with its own chrome.

/** One toast as a region's render function sees it: its data and its place in the stack. */
export type ToasterItemState = QueuedToast<ReactNode> & {
  readonly index: number;
  readonly leaving: boolean;
  readonly expanded: boolean;
};

type RegionHandle = HeadlessHandle<Record<string, unknown>, unknown, ToastRegionApi>;

interface ToastScope {
  readonly region: RegionHandle;
  readonly toast: QueuedToast<ReactNode>;
}

const ToastScopeContext = /* @__PURE__ */ createContext<ToastScope | null>(null);

/** The region's part state, as a render function sees it. */
export interface ToastRegionState {
  readonly items: readonly PrimitiveToastItem[];
  readonly expanded: boolean;
  readonly label: string;
  readonly position: ToastPosition;
  readonly state: string;
}

type ToastBaseProps = {
  /** The toast's content, when `Toast` renders one toast inside `ToastRegion`. */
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
  /** The region's or the toast's element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`dismiss`, `settle`, the pointer/focus verbs) while mounted. */
  controller?: Controller<PrimitiveToastApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** One toast inside a region: no `messages`, and its render sees that toast's state. */
export type ToastItemProps = ToastBaseProps & {
  readonly messages?: undefined;
  /** Replace the toast element. It receives the toast's props and state. */
  readonly render?: RenderProp<PartElementProps<ToastPartState>, ToastPartState> | undefined;
};

/** The whole message list: `messages` are present, and render sees the region's state. */
export type ToastListProps = ToastBaseProps & {
  /** The host's messages, in render order. */
  readonly messages: readonly ToastMessage[];
  /** Replace the region element. It receives the region's props and state. */
  readonly render?: RenderProp<PartElementProps<ToastRegionState>, ToastRegionState> | undefined;
};

/**
 * One toast inside a region and the whole message list do not share a state
 * shape, so `messages` is the discriminant: its presence selects the region
 * channel, its absence selects the toast channel.
 */
export type ToastProps = ToastItemProps | ToastListProps;

/** A toast's state inside a region, as a render function sees it. */
export type ToastPartState = Record<string, unknown> & {
  /** What it's about. */
  readonly type: QueuedToastType;
  /** Its place in the stack, 0 for the newest. */
  readonly index: number;
  /** Whether it's the newest, on top of a collapsed stack. */
  readonly front: boolean;
  /** Whether the stack is expanded. */
  readonly expanded: boolean;
  /** Whether it's animating out. */
  readonly leaving: boolean;
};

/** One empty list, so a missing prop does not look like a change per render. */
const NO_MESSAGES: readonly ToastMessage[] = [];

/**
 * One toast inside a `ToastRegion`: swipe it toward the region's side, or
 * press Escape on it, to dismiss it. Outside a region, the whole message list.
 */
export function Toast(props: ToastProps): ReactNode {
  const scope = useContext(ToastScopeContext);
  if (props.messages !== undefined) {
    return createElement(MessagesToast, props);
  }
  if (scope !== null) {
    return createElement(RegionToast, { ...props, scope });
  }
  // No messages and no region: the empty region's chrome. There is no toast
  // item to hand a toast-state render channel to.
  return createElement(MessagesToast, { ...props, messages: NO_MESSAGES, render: undefined });
}

Toast.displayName = "Toast";

function RegionToast({
  scope,
  messages: _messages,
  label: _label,
  dismissLabel: _dismissLabel,
  position: _position,
  onDismiss: _onDismiss,
  onAction: _onAction,
  schedule: _schedule,
  now: _now,
  controller: _controller,
  render,
  ...element
}: ToastItemProps & { readonly scope: ToastScope }): ReactNode {
  return usePart<ToastPartState>(scope.region, "toast", element, render, { scope: scope.toast.id });
}

function MessagesToast(props: ToastListProps): ReactNode {
  const {
    messages,
    children: _children,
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

  const handle = usePrimitive(toastPrimitive, definedProps({
    messages: messages ?? NO_MESSAGES,
    label,
    dismissLabel,
    position,
    onDismiss,
    onAction,
    schedule,
    now,
  }));

  const api = handle.api;
  useControllerAttach(controller, api);
  const state = handle.state as unknown as ToastRegionState;
  const items = state.items ?? [];

  return usePart<ToastRegionState>(
    handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: items.map((item, index) => (
        <ToastItem
          key={item.id}
          handle={handle}
          item={item}
          index={index}
        />
      )),
    },
    render,
    { portal: true },
  );
}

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
  /** The toaster's id, the key the overlay host renders its region under. */
  readonly id?: string | undefined;
  /** How many toasts it keeps; the oldest closes first. Defaults to no limit. */
  readonly max?: number | undefined;
  /** How long toasts show, in ms, unless a toast says otherwise. Defaults to 5000. */
  readonly duration?: number | undefined;
  /** The registry whose `OverlayHost` renders this toaster's region. */
  readonly overlays?: Overlays | undefined;
}

/** What a toaster call takes: every field is optional. `type` and `status` are the same. */
export type ToastInput = QueuedToastOptions<ReactNode>;

/** A queue of toasts, from `createToaster()`. Call it to show one; it returns the toast's id. */
export type Toaster = ToastQueue<ReactNode> & { readonly id: string };

/** Creates a queue of toasts for `<ToastRegion toaster={...} />`, or for the overlay host with `overlays`. */
export function createToaster(options: ToasterOptions = {}): Toaster {
  const id = options.id ?? `toaster-${Math.random().toString(36).slice(2, 8)}`;
  const queue = createToastQueue<ReactNode>({
    ...(options.duration === undefined ? {} : { duration: options.duration }),
    ...(options.max === undefined ? {} : { max: options.max }),
  });
  Object.defineProperty(queue, "id", { value: id, enumerable: true });
  const toaster = queue as Toaster;
  if (options.overlays) {
    options.overlays.add("toaster", { toaster }, id);
  }
  return toaster;
}

/** The shared toaster: call `toast(...)` to show a message in the default region. */
export const toast = createToaster({ id: "toast" });

export interface ToastRegionProps
  extends Omit<ComponentPropsWithoutRef<"section">, "children" | "className" | "style"> {
  /** The toaster whose toasts it shows. */
  readonly toaster: Toaster;
  /** The edge it sits on. Swiping toward it dismisses a toast. Defaults to `"bottom"`. */
  readonly side?: "top" | "bottom" | "left" | "right" | ToastPosition | undefined;
  /** Where along that edge; `start` and `end` follow the writing direction. Defaults to `"end"`. */
  readonly align?: "start" | "center" | "end" | undefined;
  /** A corner, as `side` and `align` in one. */
  readonly position?: ToastPosition | undefined;
  /** How many toasts show at once; the rest wait, with their timers stopped. Defaults to 3. */
  readonly maxVisible?: number | undefined;
  /** Whether the stack is always expanded, rather than while the pointer or focus is in it. */
  readonly expanded?: boolean | undefined;
  /** The key that moves focus into the region and back, like `"F6"` or `"alt+t"`. `null` turns it off. */
  readonly shortcut?: string | null | undefined;
  /** The region's accessible name. Defaults to "Notifications". */
  readonly label?: string | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly ref?: Ref<HTMLElement> | undefined;
  /** Renders each toast, usually with `Toast` and its parts. Without it, each toast renders its title, description, action and cancel button. */
  readonly children?: ((toast: ToasterItemState, item: ToastRegionItem<ReactNode>) => ReactNode) | undefined;
}

function placement(
  position: ToastPosition | undefined,
  side: ToastRegionProps["side"],
  align: ToastRegionProps["align"],
): { side?: "top" | "bottom"; align?: "start" | "center" | "end" } {
  const corner = position ?? (side !== undefined && side.includes("-") ? (side as ToastPosition) : undefined);
  if (corner !== undefined) {
    const [edge, along] = corner.split("-") as ["top" | "bottom", "left" | "center" | "right"];
    return { side: edge, align: along === "left" ? "start" : along === "right" ? "end" : "center" };
  }
  if (side === "left" || side === "right") {
    return { side: "bottom", align: side === "left" ? "start" : "end" };
  }
  return {
    ...(side === undefined ? {} : { side: side as "top" | "bottom" }),
    ...(align === undefined ? {} : { align }),
  };
}

/** Shows a toaster's toasts: place it once, or let `<OverlayHost />` render it. */
export function ToastRegion({
  toaster,
  side,
  align,
  position,
  maxVisible,
  expanded,
  shortcut,
  label,
  children,
  "aria-label": ariaLabel,
  ...element
}: ToastRegionProps): ReactNode {
  const resolvedLabel = ariaLabel ?? label;
  const region = usePrimitive(toastRegionPrimitive, {
    toaster: toaster as ToastQueue<unknown>,
    ...placement(position, side, align),
    ...(maxVisible === undefined ? {} : { maxVisible }),
    ...(expanded === undefined ? {} : { expanded }),
    ...(shortcut === undefined ? {} : { shortcut }),
    ...(resolvedLabel === undefined ? {} : { label: resolvedLabel }),
  }) as unknown as RegionHandle;
  const state = region.state as { readonly items?: readonly ToastRegionItem<ReactNode>[]; readonly expanded?: boolean };
  const items = state.items ?? [];
  const list = usePart(region, "list", {
    children: items.map((item) => {
      const toast = item.toast;
      const data: ToasterItemState = { ...toast, index: item.index, leaving: item.leaving, expanded: state.expanded === true };
      return (
        <ToastScopeContext.Provider key={toast.id} value={{ region, toast }}>
          {children ? children(data, item) : <DataToast toast={toast} />}
        </ToastScopeContext.Provider>
      );
    }),
  });
  return usePart(region, "root", { ...element, children: list });
}

// A toast rendered from its data, with the parts.
function DataToast({ toast }: { readonly toast: QueuedToast<ReactNode> }): ReactNode {
  return (
    <Toast>
      <div>
        {toast.title != null && <ToastTitle />}
        {toast.description != null && <ToastDescription />}
      </div>
      {toast.action && <ToastAction />}
      {toast.cancel && <ToastClose action={toast.cancel.onCancel}>{toast.cancel.label}</ToastClose>}
    </Toast>
  );
}

function TextPart({
  slot,
  scope,
  ...rest
}: ComponentPropsWithoutRef<"div"> & { readonly slot: "title" | "description"; readonly scope: ToastScope }): ReactNode {
  return usePart(scope.region, slot, rest, undefined, { scope: scope.toast.id });
}

/** The toast's title: its `title` when it has no children, and nothing when it has neither. */
export function ToastTitle({ children, ...rest }: ComponentPropsWithoutRef<"div">): ReactNode {
  const scope = useContext(ToastScopeContext);
  if (scope !== null) {
    const content = children ?? scope.toast.title;
    return content == null ? null : createElement(TextPart, { ...rest, slot: "title", scope, children: content });
  }
  return ToastParts.ToastTitlePart({ children, ...rest });
}

/** The toast's description: its `description` when it has no children, and nothing when it has neither. */
export function ToastDescription({ children, ...rest }: ComponentPropsWithoutRef<"div">): ReactNode {
  const scope = useContext(ToastScopeContext);
  if (scope !== null) {
    const content = children ?? scope.toast.description;
    return content == null ? null : createElement(TextPart, { ...rest, slot: "description", scope, children: content });
  }
  return ToastParts.ToastDescriptionPart({ children, ...rest });
}

type ButtonChildren = ReactNode | ((state: ToastButtonState) => ReactNode);

type ToastButtonProps = Omit<ComponentPropsWithoutRef<"button">, "type" | "children"> & {
  readonly children?: ButtonChildren;
};

function RegionButton({
  slot,
  scope,
  handler,
  dismiss,
  href,
  children,
  onClick,
  ...rest
}: ToastButtonProps & {
  readonly slot: "action" | "close";
  readonly scope: ToastScope;
  readonly handler: ((event?: Event) => unknown) | undefined;
  readonly dismiss: boolean;
  readonly href?: string | undefined;
}): ReactNode {
  const key = `${scope.toast.id}\u001f${useId()}`;
  const button = scope.region.part(slot, { scope: key });
  const buttonState = (button?.state ?? { pending: false }) as unknown as ToastButtonState;
  const content = typeof children === "function" ? children(buttonState) : children;
  const props: Record<string, unknown> = {
    ...(href ? { href } : { type: "button" }),
    ...rest,
    children: content,
    onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      if (event.defaultPrevented) return;
      scope.region.api.press(
        key,
        scope.toast.id,
        handler,
        dismiss,
        slot === "action" ? "action" : "close-press",
        event.nativeEvent,
      );
    },
  };
  return usePart(scope.region, slot, props, undefined, { scope: key, ...(href ? { tag: "a" } : {}) });
}

/** Closes the toast. With an `action`, runs it first; a returned Promise keeps the toast open until it settles. */
export function ToastClose({
  action,
  onClick,
  children,
  ...rest
}: ToastButtonProps & { readonly action?: ((event?: Event) => unknown) | undefined }): ReactNode {
  const scope = useContext(ToastScopeContext);
  if (scope !== null) {
    return createElement(RegionButton, {
      ...rest,
      slot: "close",
      scope,
      handler: action,
      dismiss: true,
      ...(onClick === undefined ? {} : { onClick }),
      children: children ?? "×",
    });
  }
  return ToastParts.ToastClosePart({ onClick, children, ...rest });
}

/**
 * The toast's action, like Undo: its `action` label when it has no children,
 * as a link when the action has an `href`. A Promise from its handler keeps
 * the toast open and the button pending.
 */
export function ToastAction({
  action,
  onAction,
  dismiss,
  onClick,
  children,
  ...rest
}: ToastButtonProps & {
  readonly action?: ((event?: Event) => unknown) | undefined;
  /** Runs when it's pressed, instead of the toast's own `action.onAction`. */
  readonly onAction?: ((event?: Event) => unknown) | undefined;
  /** Whether pressing it dismisses the toast. Defaults to the toast's `action.dismiss`, else true. */
  readonly dismiss?: boolean | undefined;
}): ReactNode {
  const scope = useContext(ToastScopeContext);
  if (scope !== null) {
    const own = scope.toast.action;
    const handler = onAction ?? action ?? own?.onAction;
    if (own === undefined && handler === undefined) return null;
    return createElement(RegionButton, {
      ...rest,
      slot: "action",
      scope,
      handler,
      dismiss: dismiss ?? own?.dismiss ?? true,
      href: own?.href,
      ...(onClick === undefined ? {} : { onClick }),
      children: children ?? own?.label,
    });
  }
  return ToastParts.ToastActionPart({ onClick, children, ...rest });
}

/** The toast's progress bar: paused while its timer is paused or the toast is closing. */
export function ToastProgress({
  render,
  ...rest
}: ComponentPropsWithoutRef<"span"> & {
  readonly render?:
    | RenderProp<
        PartElementProps<{ readonly paused: boolean }>,
        { readonly paused: boolean }
      >
    | undefined;
}): ReactNode {
  const scope = useContext(ToastScopeContext);
  if (scope !== null) {
    return usePart(
      scope.region,
      "progress",
      rest,
      render,
      { scope: scope.toast.id },
    );
  }
  return ToastParts.ToastProgressPart({ ...rest });
}

/** A controller for a `Toast`: its api, once the region is mounted. */
export function createToastController(): Controller<PrimitiveToastApi> {
  return createController<PrimitiveToastApi>();
}

export type { QueuedToastType as ToastType };

// The compatibility names for this entry.
export * from "./compat/toast";
