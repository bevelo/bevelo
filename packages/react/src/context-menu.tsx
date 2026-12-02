// A context menu: the menu, opened at a point the host names.
//
// The point is data (`x`, `y`): the gestures that produce one belong to menu's
// context trigger, and this component serves the cases no DOM area owns — a
// canvas, a row handler, a keyboard command, a shell's native menu callback.
//
// The adapter composes two primitives: `contextMenuPrimitive` owns the point and
// the zero-sized anchor the panel positions against, `menuPrimitive` owns the
// panel. `api.attach()` is the seam between them — `openAt(x, y)` moves the
// anchor and opens the panel in one call, which is what the view-based component
// did by mounting a menu instance into its host element.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment, useCallback, useRef, useState } from "react";
import type { CSSProperties, ReactElement, ReactNode, Ref } from "react";
import type { ChangeDetails, Placement, Schedule } from "@bevelo/core";
import {
  contextMenuPrimitive,
} from "@bevelo/core/primitives/context-menu";
import type {
  PrimitiveContextMenuApi,
  PrimitiveContextMenuOptions,
} from "@bevelo/core/primitives/context-menu";
import type { PrimitiveMenuItem } from "@bevelo/core/primitives/menu";
import type { PartElementProps, RenderProp } from "./primitive";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { Menu, createMenuController } from "./menu";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { useIsomorphicLayoutEffect } from "./primitive";

/** The root part's state, as a render function sees it. */
export interface ContextMenuPartState {
  readonly x: number;
  readonly y: number;
  readonly open: boolean;
  readonly state: "open" | "closed";
}

export type ContextMenuProps = {
  /** Where the panel opens, in viewport pixels. */
  x?: number | undefined;
  y?: number | undefined;
  items?: readonly PrimitiveMenuItem[] | undefined;
  /** The panel's accessible name. */
  label?: string | undefined;
  placement?: Placement | undefined;
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  onSelect?: ((id: string) => void) | undefined;
  closeOnSelect?: boolean | undefined;
  hoverDelay?: number | undefined;
  schedule?: Schedule | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<
    PartElementProps<ContextMenuPartState>,
    ContextMenuPartState
  > | undefined;
  /** Receives the root element. */
  ref?: Ref<HTMLElement> | undefined;
  /** Receives `openAt()`, `point()` and the rest of the context menu's api while mounted. */
  controller?: Controller<PrimitiveContextMenuApi> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ContextHandleInternals = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

function contextOptions(props: ContextMenuProps): Partial<PrimitiveContextMenuOptions> {
  const options: Record<string, unknown> = {};
  if (props.x !== undefined) options["x"] = props.x;
  if (props.y !== undefined) options["y"] = props.y;
  if (props.items !== undefined) options["items"] = props.items;
  if (props.label !== undefined) options["label"] = props.label;
  if (props.placement !== undefined) options["placement"] = props.placement;
  if (props.open !== undefined) options["open"] = props.open;
  if (props.defaultOpen !== undefined) options["defaultOpen"] = props.defaultOpen;
  if (props.closeOnSelect !== undefined) options["closeOnSelect"] = props.closeOnSelect;
  if (props.hoverDelay !== undefined) options["hoverDelay"] = props.hoverDelay;
  if (props.schedule !== undefined) options["schedule"] = props.schedule;
  return options as Partial<PrimitiveContextMenuOptions>;
}

export function ContextMenu(props: ContextMenuProps): ReactElement {
  const {
    x: _x,
    y: _y,
    items,
    label,
    placement,
    open,
    defaultOpen,
    onOpenChange,
    onSelect,
    closeOnSelect,
    hoverDelay,
    schedule,
    className,
    style,
    render,
    ref: hostRef,
    controller,
    ...element
  } = props;

  const contextHandle = usePrimitive(contextMenuPrimitive, contextOptions(props));
  const api = contextHandle.api;
  useControllerAttach(controller, api);

  // The panel this area opens. Held by the component, so the primitive can open,
  // close and ask it without the host ever seeing it.
  const [menu] = useState(createMenuController);
  const anchorElement = useRef<HTMLElement | null>(null);
  const anchorRef = useCallback((node: HTMLElement | null) => {
    anchorElement.current = node;
  }, []);

  // The host's point props are the source of truth when they change, but a point
  // `openAt` moved must survive a re-render that re-sends the same props, so the
  // kernel is moved here rather than folded from options on every update.
  useIsomorphicLayoutEffect(() => {
    if (props.x !== undefined || props.y !== undefined) {
      api.setPoint(props.x ?? 0, props.y ?? 0);
    }
  }, [api, props.x, props.y]);

  // The panel the primitive drives, reached through the menu's controller. The
  // menu attaches its api in its own layout effect, which runs before this one.
  useIsomorphicLayoutEffect(() => {
    return api.attach({
      open: (reason) => {
        menu.open(reason);
      },
      close: () => {
        menu.close();
      },
      isOpen: () => menu.isOpen(),
    });
  }, [api, menu]);

  const openChange = useCallback(
    (next: boolean, details: ChangeDetails<string>) => {
      api.setOpen(next);
      onOpenChange?.(next, details);
    },
    [api, onOpenChange],
  );

  const anchorPart = usePart(contextHandle, "anchor", { ref: anchorRef });
  const hostPart = usePart(contextHandle, "host");
  const panel = createElement(Menu, {
    controller: menu,
    anchor: () => anchorElement.current ?? undefined,
    items,
    label,
    placement,
    open,
    defaultOpen,
    onSelect,
    closeOnSelect,
    hoverDelay,
    schedule,
    onOpenChange: openChange,
  });

  return usePart(
    contextHandle as unknown as ContextHandleInternals,
    "root",
    {
      ...element,
      className,
      style,
      ref: hostRef,
      children: createElement(Fragment, null, anchorPart as ReactNode, hostPart as ReactNode, panel as ReactNode),
    },
    render as never,
  ) as ReactElement;
}

ContextMenu.displayName = "context-menu";

/** A controller for a `ContextMenu`: its api (`openAt`, `point`, ...), once it is mounted. */
export function createContextMenuController(): Controller<PrimitiveContextMenuApi> {
  return createController<PrimitiveContextMenuApi>();
}

export { ContextMenuRoot, ContextMenuAnchor } from "./context-menu-parts";
export type { ContextMenuRootProps } from "./context-menu-parts";
