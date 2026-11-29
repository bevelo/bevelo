// A sidebar: a collapsible navigation shell.
//
// The primitive owns the open state, the landmark's attributes and the
// hidden/inert rule; this wrapper places the elements: the `<aside>` surface, the
// `<nav>` inside it, the content slot the host's nodes go into, and — for the
// description channel a data-driven host produces — the extra nodes after it.
//
// The toggle stays the host's, exactly as the view-based component documented:
// `onOpenChange` reports every request, and `ref` is the `<aside>` element. A host
// that needs to drive the shell from outside (the control that toggles it lives in
// a header the shell does not render) passes a controller from
// `createSidebarController()` and calls `open()`, `close()`, `toggle()` or
// `isOpen()` on it.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { Child } from "@ui-kit/core";
import { sidebarPrimitive } from "@ui-kit/core/primitives/sidebar";
import type { PrimitiveSidebarApi } from "@ui-kit/core/primitives/sidebar";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { hostChannelProps } from "./host-channels";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/** The props `Sidebar` takes. */
export type SidebarProps = {
  /** The host's value. A present value makes the shell controlled. */
  open?: boolean | undefined;
  /** The uncontrolled starting state. Open by default. */
  defaultOpen?: boolean | undefined;
  /** Reports a committed open/close; the host owns what follows while controlled. */
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** The nav landmark's name. Empty leaves the landmark unnamed. */
  label?: string | undefined;
  side?: "left" | "right" | undefined;
  /** What collapsing means: gone off canvas, or narrowed to icons. */
  collapsible?: "offcanvas" | "icon" | undefined;
  /** The navigation: React nodes, or the description list a data host produces. */
  children?: ReactNode | readonly Child[] | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`open`, `close`, `toggle`, `isOpen`) while mounted. */
  controller?: Controller<PrimitiveSidebarApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

/** Whether `children` is the description channel rather than React nodes. */
function isDescriptionList(value: unknown): value is readonly Child[] {
  return Array.isArray(value) && value.every(isDescriptionChild);
}

function isDescriptionChild(value: unknown): boolean {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    value === null ||
    value === undefined ||
    value === false
  ) {
    return true;
  }
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

/**
 * A collapsible navigation shell.
 *
 * A collapsed offcanvas shell hides and inerts the nav (a nav moved off screen
 * would still be in the tab order); collapsed-to-icons keeps its links on screen
 * and lets the stylesheet hide their labels.
 */
export function Sidebar(props: SidebarProps): ReactNode {
  const record = props as unknown as Record<string, unknown>;
  const handle = usePrimitive(sidebarPrimitive, {
    defaultOpen: props.defaultOpen ?? true,
    label: props.label ?? "Navigation",
    side: props.side ?? "left",
    collapsible: props.collapsible ?? "offcanvas",
    ...(props.open === undefined ? {} : { open: props.open }),
    ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
  });
  const api = handle.api;
  useControllerAttach(props.controller, api);
  const capture = props.ref;

  // The description channel renders after the content slot, which is what the
  // view-based component did: the slot is the portal target for React nodes, and
  // a description list was rendered beside it.
  const descriptions = isDescriptionList(props.children) ? props.children : undefined;
  const hostContent = descriptions === undefined
    ? (props.children as ReactNode | undefined)
    : undefined;
  const slot = createElement(
    "div",
    { key: "slot", "data-slot": "content" },
    hostContent,
  );
  const nav = usePart(handle as never, "nav", {
    children: createElement(
      Fragment,
      null,
      slot,
      descriptions === undefined ? null : descriptionNodes(descriptions),
    ),
  });
  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(record),
      ref: capture,
      children: nav,
    },
    props.render as never,
  );
}

export { SidebarRoot, SidebarSurface, SidebarNav } from "./sidebar-parts";
export type { SidebarRootProps } from "./sidebar-parts";

/** A controller for a `Sidebar`: its api, once the shell is mounted. */
export function createSidebarController(): Controller<PrimitiveSidebarApi> {
  return createController<PrimitiveSidebarApi>();
}
