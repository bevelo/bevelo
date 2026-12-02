/**
 * @stable
 */
import {
  Children,
  createContext,
  createElement,
  Fragment,
  isValidElement,
  useContext,
  useMemo,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { collapsiblePrimitive, isDescriptionList } from "@bevelo/core";
import type { Child } from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";
import * as CollapsibleParts from "./collapsible-parts";

export interface CollapsibleApi {
  open(): void;
  close(): void;
  toggle(): void;
  setOpen(open: boolean): void;
}

// The headless path for the collapsible: the primitive owns the open model (the
// controlled value and the uncontrolled copy, the disabled guard, the one report
// per gesture and the `-trigger`/`-panel` id pair); React owns the three
// elements.
//
// What this wrapper keeps: the host's channels (`className`, `style`, `data-*`,
// `aria-*`, `ref` onto the root), the render escape hatch, and the description
// channel for the panel content. `children` stays what it always was on this
// component — a `Child[]` of strings and descriptions — and React nodes are
// accepted too, which the view-based adapter could not do on a container
// wrapper.
//
// The panel is unmounted while closed, so a closed disclosure has no hidden
// content in the DOM; the primitive's `panel` part simply does not exist and the
// trigger drops `aria-controls` with it.

/** The part state a render function sees. */
interface CollapsiblePartState {
  readonly open: boolean;
  readonly state: "open" | "closed";
  readonly disabled: boolean;
}

type Handle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

export type CollapsibleProps = {
  /** The host's value. A present value makes the disclosure controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  disabled?: boolean;
  variant?: "default" | "card" | "ghost";
  /** The trigger's text. */
  label?: string;
  /** The panel's content: description children, or React nodes. */
  children?: ReactNode | readonly Child[];
  /** Id prefix for the trigger and panel ids. */
  id?: string;
  /** Reports the next value; the host owns what follows. */
  onOpenChange?: (open: boolean, details: { readonly reason: string }) => void;
  /** Called once open/close transition completes. */
  onOpenChangeComplete?: (open: boolean) => void;
  className?: string;
  style?: CSSProperties;
  /** Replace the root element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<CollapsiblePartState>, CollapsiblePartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  controller?: Controller<CollapsibleApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const CollapsibleCompoundContext = createContext<Handle | null>(null);

function hasCollapsibleParts(node: ReactNode): boolean {
  let found = false;
  Children.forEach(node, (child) => {
    if (found || !isValidElement(child)) return;
    if (child.type === CollapsibleTrigger || child.type === CollapsiblePanel) {
      found = true;
      return;
    }
    const nested = (child.props as { readonly children?: ReactNode } | null)?.children;
    if (nested !== undefined && hasCollapsibleParts(nested)) found = true;
  });
  return found;
}

export function Collapsible(props: CollapsibleProps): ReactNode {
  const {
    open,
    defaultOpen,
    disabled = false,
    variant = "default",
    label = "",
    id,
    onOpenChange,
    onOpenChangeComplete: _onOpenChangeComplete,
    controller,
    className,
    style,
    render,
    ref,
    children,
    ...element
  } = props;

  const forwardedOnOpenChange = onOpenChange
    ? (next: boolean) => {
        if (onOpenChange.length > 1) onOpenChange(next, { reason: "press" });
        else (onOpenChange as (open: boolean) => void)(next);
      }
    : undefined;

  const handle = usePrimitive(collapsiblePrimitive, {
    // Only the values the host actually supplied: an absent controlled prop must
    // not override the primitive's own default with undefined.
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    disabled,
    variant,
    label,
    ...(id === undefined ? {} : { id }),
    ...(forwardedOnOpenChange === undefined ? {} : { onOpenChange: forwardedOnOpenChange }),
  });

  const rawApi = handle.api as unknown as { isOpen(): boolean; setOpen(next: boolean): void };
  const controllerApi = useMemo<CollapsibleApi>(
    () => ({
      open: () => rawApi.setOpen(true),
      close: () => rawApi.setOpen(false),
      toggle: () => rawApi.setOpen(!rawApi.isOpen()),
      setOpen: (next: boolean) => rawApi.setOpen(next),
    }),
    [rawApi],
  );
  useControllerAttach(controller, controllerApi);

  const isCompound = !isDescriptionList(children) && hasCollapsibleParts(children as ReactNode);

  const content = isDescriptionList(children)
    ? descriptionNodes(children)
    : (children as ReactNode);

  // Every part is read unconditionally: the hooks inside usePart cannot be
  // called conditionally, and a closed disclosure's panel simply renders null.
  const trigger = usePart<CollapsiblePartState>(
    handle as unknown as Handle,
    "trigger",
    { children: label },
  );
  const panel = usePart<Record<string, unknown>>(
    handle as unknown as Handle,
    "panel",
    isCompound || content === undefined ? {} : { children: content },
  );
  const root = usePart<CollapsiblePartState>(
    handle as unknown as Handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: isCompound ? content : createElement(Fragment, null, trigger, panel),
    },
    render,
  );
  if (isCompound) {
    return createElement(CollapsibleCompoundContext.Provider, { value: handle as unknown as Handle }, root);
  }
  return root;
}

export function createCollapsibleController(): Controller<CollapsibleApi> {
  return createController<CollapsibleApi>();
}

export function CollapsibleTrigger({
  index: _index,
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "children"> & {
  readonly index?: number | undefined;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
  readonly render?: RenderProp<PartElementProps<CollapsiblePartState>, CollapsiblePartState> | undefined;
  readonly children?: ReactNode | ((state: CollapsiblePartState) => ReactNode) | undefined;
}): ReactNode {
  const handle = useContext(CollapsibleCompoundContext);
  if (handle === null) {
    const fallbackChildren =
      typeof children === "function"
        ? children({ open: false, state: "closed", disabled: false })
        : children;
    return CollapsibleParts.CollapsibleTrigger({ render, children: fallbackChildren, ...rest } as never);
  }
  const s = handle.state as { readonly open?: boolean; readonly disabled?: boolean };
  const partState: CollapsiblePartState = {
    open: Boolean(s.open),
    state: s.open ? "open" : "closed",
    disabled: Boolean(s.disabled),
  };
  const resolvedChildren = typeof children === "function" ? children(partState) : children;
  return usePart(
    handle as never,
    "trigger",
    resolvedChildren === undefined ? rest : { ...rest, children: resolvedChildren },
    render as never,
  );
}

export function CollapsiblePanel({
  index: _index,
  keepMounted: _keepMounted,
  hiddenUntilFound: _hiddenUntilFound,
  render,
  children,
  ...rest
}: Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  readonly index?: number | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly hiddenUntilFound?: boolean | undefined;
  readonly ref?: Ref<HTMLDivElement> | undefined;
  readonly render?: RenderProp<PartElementProps<CollapsiblePartState>, CollapsiblePartState> | undefined;
  readonly children?: ReactNode | ((state: CollapsiblePartState) => ReactNode) | undefined;
}): ReactNode {
  const handle = useContext(CollapsibleCompoundContext);
  if (handle === null) {
    const fallbackChildren =
      typeof children === "function"
        ? children({ open: false, state: "closed", disabled: false })
        : children;
    return CollapsibleParts.CollapsiblePanel({ render, children: fallbackChildren, ...rest } as never);
  }
  const s = handle.state as { readonly open?: boolean; readonly disabled?: boolean };
  const partState: CollapsiblePartState = {
    open: Boolean(s.open),
    state: s.open ? "open" : "closed",
    disabled: Boolean(s.disabled),
  };
  const resolvedChildren = typeof children === "function" ? children(partState) : children;
  return usePart(
    handle as never,
    "panel",
    resolvedChildren === undefined ? rest : { ...rest, children: resolvedChildren },
    render as never,
  );
}

export { CollapsibleRoot, CollapsibleSurface } from "./collapsible-parts";
export type { CollapsibleRootProps } from "./collapsible-parts";
