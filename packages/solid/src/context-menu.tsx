// The Solid adapter for the context-menu primitive.
//
// The point is data (`x`, `y`); the gestures that produce one belong to menu's
// context trigger. This adapter composes two primitives — `contextMenuPrimitive`
// owns the point and the zero-sized anchor, `menuPrimitive` owns the panel — and
// `api.attach()` is the seam: `openAt(x, y)` moves the anchor and opens the panel
// in one call.
//
// The panel's anchor reads the context instance's revision, so a point that
// moves while the panel is open re-runs the menu's position effect; Solid does
// not re-render the parent for a child instance's state change, so the read has
// to be explicit.
//
// @stable — follows semver.

import { createEffect, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { PopupPlacement, Schedule } from "@bevelo/core";
import { contextMenuPrimitive } from "@bevelo/core/primitives/context-menu";
import type {
  PrimitiveContextMenuApi,
  PrimitiveContextMenuOptions,
} from "@bevelo/core/primitives/context-menu";
import type { PrimitiveMenuItem, PrimitiveMenuOpenReason } from "@bevelo/core/primitives/menu";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { Menu } from "./menu";
import type { MenuHandle } from "./menu";

/** Host props with a lazy `children` getter, so reading attributes never builds them. */
function lazyHost(
  attrs: Record<string, unknown>,
  children: () => unknown,
): Record<string, unknown> {
  const host: Record<string, unknown> = { ...attrs };
  Object.defineProperty(host, "children", {
    enumerable: true,
    configurable: true,
    get: children,
  });
  return host;
}

/** Creates a value once, however many times the getter is read. */
function once<Value>(create: () => Value): () => Value {
  let cached: { value: Value } | undefined;
  return () => (cached ??= { value: create() }).value;
}

/** The root part's state, as a render function sees it. */
export interface ContextMenuPartState {
  readonly x: number;
  readonly y: number;
  readonly open: boolean;
  readonly state: "open" | "closed";
}

export interface ContextMenuHandle {
  readonly api: PrimitiveContextMenuApi;
  readonly element: HTMLElement | null;
}

export type ContextMenuProps = {
  x?: number | undefined;
  y?: number | undefined;
  items?: readonly PrimitiveMenuItem[] | undefined;
  label?: string | undefined;
  placement?: PopupPlacement | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  onSelect?: ((id: string) => void) | undefined;
  closeOnSelect?: boolean | undefined;
  hoverDelay?: number | undefined;
  schedule?: Schedule | undefined;
  /** Receives `openAt()`, `close()`, `point()` and the rest of the api while mounted. */
  controller?: Controller<PrimitiveContextMenuApi> | undefined;
  class?: string | undefined;
  className?: string | undefined;
  style?: JSX.CSSProperties | string | undefined;
  ref?: unknown;
  children?: JSX.Element | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ContextHandleInternals = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "x",
  "y",
  "items",
  "label",
  "placement",
  "open",
  "defaultOpen",
  "onOpenChange",
  "onSelect",
  "closeOnSelect",
  "hoverDelay",
  "schedule",
  "controller",
  "class",
  "className",
  "style",
  "ref",
  "children",
] as const;

export function ContextMenu(props: ContextMenuProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const options = (): Partial<PrimitiveContextMenuOptions> => {
    const out: Record<string, unknown> = {};
    if (local.x !== undefined) out["x"] = local.x;
    if (local.y !== undefined) out["y"] = local.y;
    if (local.items !== undefined) out["items"] = local.items;
    if (local.label !== undefined) out["label"] = local.label;
    if (local.placement !== undefined) out["placement"] = local.placement;
    if (local.open !== undefined) out["open"] = local.open;
    if (local.defaultOpen !== undefined) out["defaultOpen"] = local.defaultOpen;
    if (local.closeOnSelect !== undefined) out["closeOnSelect"] = local.closeOnSelect;
    if (local.hoverDelay !== undefined) out["hoverDelay"] = local.hoverDelay;
    if (local.schedule !== undefined) out["schedule"] = local.schedule;
    return out as Partial<PrimitiveContextMenuOptions>;
  };

  const handle = usePrimitive(contextMenuPrimitive, options);
  const api = handle.api;
  useControllerAttach(local.controller, api);

  let rootElement: HTMLElement | null = null;
  let anchorElement: HTMLElement | null = null;
  let menuHandle: MenuHandle | null = null;

  createEffect(() => {
    return api.attach({
      open: (reason?: PrimitiveMenuOpenReason) => {
        menuHandle?.api.open(reason);
      },
      close: () => {
        menuHandle?.api.close();
      },
      isOpen: () => menuHandle?.api.isOpen() ?? false,
    });
  });

  // The host's point props are the source of truth when they change, but a point
  // `openAt` moved must survive a re-render that re-sends the same props.
  createEffect(() => {
    if (local.x !== undefined || local.y !== undefined) {
      api.setPoint(local.x ?? 0, local.y ?? 0);
    }
  });

  const openChange = (next: boolean, _reason?: PrimitiveMenuOpenReason): void => {
    api.setOpen(next);
    local.onOpenChange?.(next);
  };

  // The anchor reads the context revision, so a point change re-runs the menu's
  // position effect even though Solid does not re-render this component for a
  // child instance's notify.
  const anchor = (): Element | undefined => {
    handle.revision();
    return anchorElement ?? undefined;
  };

  createEffect(() => {
    const host = local.ref;
    if (host === undefined || host === null) {
      return;
    }
    const value: ContextMenuHandle = { api, element: rootElement };
    if (typeof host === "function") {
      (host as (handle: ContextMenuHandle) => void)(value);
      return;
    }
    (host as { current: ContextMenuHandle | null }).current = value;
  });

  // Created once: a JSX expression inside a children getter is re-read on every
  // reactive flush, and each read would create a second Menu instance.
  let composed: JSX.Element | undefined;
  const children = (): JSX.Element =>
    (composed ??= [
      usePart(handle as unknown as ContextHandleInternals, "anchor", {
        ref: (node: HTMLElement | null) => {
          anchorElement = node;
        },
      }),
      usePart(handle as unknown as ContextHandleInternals, "host"),
      <Menu
        ref={(next: MenuHandle | null) => {
          menuHandle = next;
        }}
        anchor={anchor}
        items={local.items}
        label={local.label}
        placement={local.placement}
        open={local.open}
        defaultOpen={local.defaultOpen}
        onSelect={local.onSelect}
        closeOnSelect={local.closeOnSelect}
        hoverDelay={local.hoverDelay}
        schedule={local.schedule}
        onOpenChange={openChange}
      />,
    ] as unknown as JSX.Element);

  return usePart(
    handle as unknown as ContextHandleInternals,
    "root",
    () =>
      lazyHost(
        {
          ...element,
          class: local.class,
          className: local.className,
          style: local.style,
          ref: (node: HTMLElement | null) => {
            rootElement = node;
          },
        },
        once(children),
      ),
  );
}

export { ContextMenuRootPart, ContextMenuAnchorPart } from "./context-menu-parts";

/** A controller for a `ContextMenu`: its api (`openAt`, `point`, ...), once it is mounted. */
export function createContextMenuController(): Controller<PrimitiveContextMenuApi> {
  return createController<PrimitiveContextMenuApi>();
}
