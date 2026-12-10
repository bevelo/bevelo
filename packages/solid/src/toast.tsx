// The Solid adapter for toasts.
//
// `toastPrimitive` owns the message list's consequences — the dismissed record,
// the exit snapshot, the timers and their pause/resume, and every part's
// attributes and listeners. Solid owns the elements: the region is portalled
// into the layer root, each message set is rendered from the primitive's state,
// and the entry/exit watchers (`beginEnter`/`whenSettled`) run on the elements
// they were written for.
//
// The two things a DOM-free kernel cannot do are both here:
//
// - `api.reconcile()` starts whatever timers the message list is owed. The
//   effect reads `handle.revision()` first, so it re-runs when the primitive
//   notifies (a message list change is a change), and reconcile is idempotent.
// - The exit is settled by the DOM: `whenSettled` reports when the closing node
//   finished animating, and `api.settle(id)` drops the snapshot then. The same
//   call is what prunes the entry record.
//
// Messages are keyed by id, not by position: `<For>` over the id strings keeps a
// message's node while its state moves from open to closing, which is what the
// exit animation attaches to. Each item finds its own item in the primitive's
// state, so the part address follows a reorder.
//
// @stable — follows semver.

import { For, Show, createContext, createSignal, onCleanup, splitProps, untrack, useContext } from "solid-js";
import type { JSX } from "solid-js";
import { toastPrimitive, toastStatusGlyph } from "@bevelo/core/primitives/toast";
import type {
  PrimitiveToastApi,
  PrimitiveToastItem,
  PrimitiveToastOptions,
  ToastMessage,
  ToastPosition,
  ToastSchedule,
} from "@bevelo/core/primitives/toast";
import { createToaster } from "@bevelo/core/primitives/toast";
import type { Toaster, ToasterItem } from "@bevelo/core/primitives/toast";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender, PartOptions } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

/** The region's part state, as a render function sees it. */
interface ToastRegionState {
  readonly items: readonly PrimitiveToastItem[];
  readonly expanded: boolean;
  readonly label: string;
  readonly position: ToastPosition;
  readonly state: string;
}

/** What the `ref` receives: the primitive's api plus the region element. */
// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_MESSAGES: readonly never[] = [];

export interface ToastHandle {
  readonly api: PrimitiveToastApi;
  readonly element: HTMLElement | null;
}

export interface ToastProps {
  /** The host's messages, in render order. */
  messages?: readonly ToastMessage[];
  /** Accessible name of the region. */
  label?: string;
  /** Accessible name of every close button, one name for the whole region. */
  dismissLabel?: string;
  /** Where the region is anchored; a styling and stacking decision. */
  position?: ToastPosition;
  /** Reports a removal; the host owns the list that follows. */
  onDismiss?: (id: string) => void;
  /** Reports an action-button press; the host decides what it does. */
  onAction?: (id: string) => void;
  /** Timer injection; defaults to a setTimeout wrapper. */
  schedule?: ToastSchedule;
  /** The clock remaining-time math reads. Defaults to Date.now. */
  now?: () => number;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the region's element. It receives the part's props and state. */
  render?: HeadlessPartRender<ToastRegionState>;
  /** Receives the region's api (`dismiss`, `settle`, the pause verbs) while mounted. */
  controller?: Controller<PrimitiveToastApi>;
  /** Solid's ref channel: the api plus the region element, once it exists. */
  ref?: (handle: ToastHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "messages",
  "label",
  "dismissLabel",
  "position",
  "onDismiss",
  "onAction",
  "schedule",
  "now",
  "controller",
  "ref",
] as const;

export function Toast(props: ToastProps): JSX.Element {
  const handle = usePrimitive(
    toastPrimitive,
    () => ({
      messages: props.messages ?? EMPTY_MESSAGES,
      label: props.label ?? "Notifications",
      dismissLabel: props.dismissLabel ?? "Dismiss",
      position: props.position ?? "bottom-right",
      ...(props.onDismiss === undefined ? {} : { onDismiss: props.onDismiss }),
      ...(props.onAction === undefined ? {} : { onAction: props.onAction }),
      ...(props.schedule === undefined ? {} : { schedule: props.schedule }),
      ...(props.now === undefined ? {} : { now: props.now }),
    }),
  );

  const api = handle.api;
  useControllerAttach(props.controller, api);
  const state = (): ToastRegionState => handle.state() as unknown as ToastRegionState;
  const items = (): readonly PrimitiveToastItem[] => state().items ?? [];
  const ids = (): string[] => items().map((item) => item.id);

  return usePart<ToastRegionState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      style: props.style,
      ref: (node: HTMLElement | null) => {
        props.ref?.(node === null ? null : { api, element: node });
      },
      children: (
        <For each={ids()}>
          {(id) => <ToastItem handle={handle} id={id} />}
        </For>
      ),
    }),
    props.render,
    { portal: true },
  );
}

Toast.displayName = "Toast";

/** One message set: the repeated unit of the region. */
function ToastItem(props: {
  readonly handle: HeadlessHandle<PrimitiveToastOptions, unknown, unknown>;
  readonly id: string;
}): JSX.Element {
  const item = (): PrimitiveToastItem | undefined =>
    (props.handle.state() as unknown as ToastRegionState).items.find(
      (entry) => entry.id === props.id,
    );
  const index = (): number => {
    const at = (props.handle.state() as unknown as ToastRegionState).items.findIndex(
      (entry) => entry.id === props.id,
    );
    return at < 0 ? 0 : at;
  };
  // A getter, so the address follows the message when a dismissal shifts it.
  const address: PartOptions = {
    get index() {
      return index();
    },
  };

  const status = (): PrimitiveToastItem["status"] => item()?.status ?? "info";
  const icon = usePart(
    props.handle,
    "icon",
    () => ({ children: descriptionNodes([toastStatusGlyph(status())]) }),
    undefined,
    address,
  );
  const title = usePart(
    props.handle,
    "title",
    () => ({ children: [icon, item()?.message.title] }),
    undefined,
    address,
  );
  const description = usePart(
    props.handle,
    "description",
    () => ({ children: item()?.message.description }),
    undefined,
    address,
  );
  const ringFill = usePart(
    props.handle,
    "timer-ring-fill",
    () => ({
      cx: "8",
      cy: "8",
      r: "7",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      pathLength: "100",
    }),
    undefined,
    address,
  );
  const ring = usePart(
    props.handle,
    "timer-ring",
    () => ({
      children: (
        <svg viewBox="0 0 16 16" width="16" height="16" {...{ focusable: "false" }}>
          <circle
            cx="8"
            cy="8"
            r="7"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            opacity="0.25"
          />
          {ringFill}
        </svg>
      ),
    }),
    undefined,
    address,
  );
  const action = usePart(
    props.handle,
    "action",
    () => ({ children: item()?.message.action?.label }),
    undefined,
    address,
  );
  const actions = usePart(
    props.handle,
    "actions",
    () => ({ children: [ring, action] }),
    undefined,
    address,
  );
  const progressFill = usePart(props.handle, "progress-fill", () => ({}), undefined, address);
  const progress = usePart(
    props.handle,
    "progress",
    () => ({ children: progressFill }),
    undefined,
    address,
  );
  const footer = usePart(
    props.handle,
    "footer",
    () => ({ children: [actions, progress] }),
    undefined,
    address,
  );
  const close = usePart(
    props.handle,
    "close",
    () => ({ children: "×" }),
    undefined,
    address,
  );

  return usePart(
    props.handle,
    "toast",
    () => ({
      children: [title, description, footer, close],
    }),
    undefined,
    address,
  );
}

/** A controller for a `Toast`: its api, once the region is mounted. */
export function createToastController(): Controller<PrimitiveToastApi> {
  return createController<PrimitiveToastApi>();
}

export { createToaster };
export type { Toaster, ToasterItem };

interface ToastItemScope {
  readonly item: () => ToasterItem;
  readonly toaster: Toaster;
}

const ToastItemContext = createContext<ToastItemScope>();

export interface ToastRegionProps extends Omit<ToastProps, "messages"> {
  /** The store the region renders. */
  toaster: Toaster;
  /** With `align`, an alternative to `position`. */
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  /** How many of the newest messages a function-rendered region shows. */
  maxVisible?: number;
  /** Renders each message itself; `ToastTitle`, `ToastAction` and the other parts read the message they sit in. */
  children?: (item: ToasterItem) => JSX.Element;
}

function regionPosition(props: ToastRegionProps): ToastPosition {
  if (props.position !== undefined) return props.position;
  const { side, align } = props;
  if (side === "top" || side === "bottom") {
    return `${side}-${align === "start" ? "left" : align === "end" ? "right" : "center"}`;
  }
  if (side === "left" || side === "right") return `bottom-${side}`;
  return "bottom-right";
}

/**
 * Renders a toaster. Without children it is a `Toast` fed by the toaster; with
 * a children function, that function renders each message inside the region
 * and the `Toast*` parts read the message.
 */
export function ToastRegion(props: ToastRegionProps): JSX.Element {
  const [own, rest] = splitProps(props, ["toaster", "side", "align", "maxVisible", "children"]);
  const [messages, setMessages] = createSignal(own.toaster.messages());
  const [items, setItems] = createSignal(own.toaster.items());
  onCleanup(
    own.toaster.subscribe(() => {
      setMessages(own.toaster.messages());
      setItems(own.toaster.items());
    }),
  );
  const visible = (): readonly ToasterItem[] =>
    own.maxVisible !== undefined && own.maxVisible > 0 ? items().slice(-own.maxVisible) : items();
  const render = own.children;
  if (render === undefined) {
    return (
      <Toast
        {...rest}
        position={regionPosition(props)}
        messages={messages()}
        onDismiss={(id) => {
          own.toaster.dismiss(id, "close-press");
          rest.onDismiss?.(id);
        }}
        onAction={(id) => {
          own.toaster.action(id);
          rest.onAction?.(id);
        }}
      />
    );
  }
  return (
    <Show when={visible().length > 0}>
      <div
        role="region"
        aria-label={rest.label ?? "Notifications"}
        data-slot="toast-region"
        data-part="root"
        data-position={regionPosition(props)}
        class={rest.class ?? rest.className}
      >
        <For each={visible().map((item) => item.id)}>
          {(id) => {
            const item = (): ToasterItem =>
              items().find((entry) => entry.id === id) ?? ({ id, title: "", index: 0 } as ToasterItem);
            // Read through, so the host's markup follows an update without re-rendering it.
            const live = new Proxy({} as ToasterItem, { get: (_target, key) => item()[key as keyof ToasterItem] });
            return (
              <ToastItemContext.Provider value={{ item, toaster: own.toaster }}>
                {untrack(() => render(live))}
              </ToastItemContext.Provider>
            );
          }}
        </For>
      </div>
    </Show>
  );
}

type DivProps = JSX.HTMLAttributes<HTMLDivElement>;
type ButtonProps = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "type" | "onClick" | "children"> & {
  onClick?: (event: MouseEvent) => void;
};

/** The message's title, inside a `ToastRegion` children function. */
export function ToastTitle(props: DivProps): JSX.Element {
  const scope = useContext(ToastItemContext);
  const [own, rest] = splitProps(props, ["children"]);
  return (
    <div data-part="title" {...rest}>
      {own.children ?? scope?.item().title}
    </div>
  );
}

/** The message's description, inside a `ToastRegion` children function; nothing when it has none. */
export function ToastDescription(props: JSX.HTMLAttributes<HTMLParagraphElement>): JSX.Element {
  const scope = useContext(ToastItemContext);
  const [own, rest] = splitProps(props, ["children"]);
  const text = (): JSX.Element => own.children ?? scope?.item().description;
  return (
    <Show when={text() !== undefined && text() !== null}>
      <p data-part="description" {...rest}>
        {text()}
      </p>
    </Show>
  );
}

/** Dismisses the message it sits in, with reason `close-press`. */
export function ToastClose(props: ButtonProps & { children?: JSX.Element }): JSX.Element {
  const scope = useContext(ToastItemContext);
  const [own, rest] = splitProps(props, ["children", "onClick"]);
  return (
    <button
      type="button"
      data-part="close"
      {...rest}
      onClick={(event) => {
        own.onClick?.(event);
        const current = scope?.item();
        if (scope !== undefined && current !== undefined) scope.toaster.dismiss(current.id, "close-press");
      }}
    >
      {own.children ?? "×"}
    </button>
  );
}

/**
 * Runs the message's action (or `action`), then dismisses the message. A
 * returned promise holds `data-pending` until it settles; a throw keeps the
 * message and sets `data-error`. Children may be a function of `{ pending, error }`.
 */
export function ToastAction(
  props: ButtonProps & {
    action?: () => unknown;
    children?: JSX.Element | ((state: { readonly pending: boolean; readonly error: unknown }) => JSX.Element);
  },
): JSX.Element {
  const scope = useContext(ToastItemContext);
  const [own, rest] = splitProps(props, ["children", "onClick", "action"]);
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<unknown>(null);
  const label = (): JSX.Element => {
    const children = own.children;
    if (typeof children === "function" && children.length === 1) {
      return (children as (state: { pending: boolean; error: unknown }) => JSX.Element)({
        pending: pending(),
        error: error(),
      });
    }
    return (children as JSX.Element | undefined) ?? scope?.item().action?.label;
  };
  return (
    <Show when={scope === undefined || label() !== undefined}>
      <button
        type="button"
        data-part="action"
        data-pending={pending() ? "" : undefined}
        data-error={error() === null ? undefined : ""}
        {...rest}
        onClick={async (event) => {
          own.onClick?.(event);
          const run = own.action ?? scope?.item().action?.onAction;
          if (run === undefined) return;
          setError(null);
          try {
            const result = run();
            if (result instanceof Promise) {
              setPending(true);
              await result;
              setPending(false);
            }
            const current = scope?.item();
            if (scope !== undefined && current !== undefined) scope.toaster.dismiss(current.id, "action");
          } catch (caught) {
            setPending(false);
            setError(() => caught);
          }
        }}
      >
        {label()}
      </button>
    </Show>
  );
}
