// A sidebar on Solid's headless path.
//
// The primitive owns the open state, the landmark's attributes and the
// hidden/inert rule; Solid owns every element: the `<aside>` surface, the `<nav>`
// inside it, the content slot and — for the description channel a data-driven
// host produces — the extra nodes after it.
//
// The toggle stays the host's: `onOpenChange` reports every request, and the
// instance API (`open()`, `close()`, `toggle()`, `isOpen()`) is reachable through
// the component's `handle` prop on a composition part.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import type { JSX } from "solid-js";
import type { Child } from "@ui-kit/core";
import { sidebarPrimitive } from "@ui-kit/core/primitives/sidebar";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

const SIDEBAR_OWNED = [
  "open",
  "defaultOpen",
  "onOpenChange",
  "label",
  "side",
  "collapsible",
] as const;

/** The props `Sidebar` takes. */
export interface SidebarProps {
  /** The host's value. A present value makes the shell controlled. */
  open?: boolean;
  /** The uncontrolled starting state. Open by default. */
  defaultOpen?: boolean;
  /** Reports a committed open/close; the host owns what follows while controlled. */
  onOpenChange?: (open: boolean) => void;
  /** The nav landmark's name. Empty leaves the landmark unnamed. */
  label?: string;
  side?: "left" | "right";
  /** What collapsing means: gone off canvas, or narrowed to icons. */
  collapsible?: "offcanvas" | "icon";
  /** The navigation: Solid nodes, or the description list a data host produces. */
  children?: JSX.Element | readonly Child[];
  class?: string;
  className?: string;
  style?: string | JSX.CSSProperties;
  /** Replace the root's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** Whether this value is the description list the component used to take. */
function isDescriptionList(value: unknown): value is readonly Child[] {
  return (
    Array.isArray(value) &&
    value.every(
      (child) =>
        typeof child === "string" ||
        typeof child === "number" ||
        (child !== null &&
          typeof child === "object" &&
          "tag" in (child as Record<string, unknown>)),
    )
  );
}

/** A collapsible navigation shell. */
export function Sidebar(props: SidebarProps): JSX.Element {
  const handle = usePrimitive(sidebarPrimitive, () => ({
    defaultOpen: props.defaultOpen ?? true,
    label: props.label ?? "Navigation",
    side: props.side ?? "left",
    collapsible: props.collapsible ?? "offcanvas",
    ...(props.open === undefined ? {} : { open: props.open }),
    ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
  }));

  // The description channel renders after the content slot, which is what the
  // view-based component did: the slot is the portal target for Solid nodes,
  // and a description list was rendered beside it.
  const descriptions = (): readonly Child[] | undefined =>
    isDescriptionList(props.children) ? props.children : undefined;
  const hostChildren = (): JSX.Element =>
    descriptions() === undefined ? (props.children as JSX.Element) : undefined;
  const slot = (): JSX.Element => <div data-slot="content">{hostChildren()}</div>;
  const nav = usePart(handle, "nav", () => ({
    get children() {
      const extra = descriptions();
      return extra === undefined ? slot() : [slot(), descriptionNodes(extra)];
    },
  }));

  return usePart(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, SIDEBAR_OWNED),
      children: nav,
    }),
    props.render,
  );
}

export { SidebarRoot, SidebarSurface, SidebarNav } from "./sidebar-parts";
