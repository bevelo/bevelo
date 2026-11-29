// The Solid adapter for the data-driven popover.
//
// `popoverPrimitive` owns the open value, the disabled veto and the panel's
// attributes; Solid owns the element. The split, the portal and the fixed
// positioning are the same ones ./hover-card documents — the kernel is DOM-free
// (plan W1-11), so the position binding, the presence observer, the dismissals
// and, unlike the hover card, the modal focus trap, the inert page, the scroll
// lock and the focus hand-back all live here.
//
// The contract the generated wrapper's component had, kept exactly:
//
// - A closed panel stays in the layer root as an empty, `hidden` element rather
//   than being removed. Everything observable (role, label, aria-modal,
//   placement, dismissal, focus) exists only while open.
// - An outside press on the anchor is not a dismissal: the press is the host's
//   trigger doing its job, and closing here would make it toggle the panel back
//   open in the same gesture.
// - A disabled veto closes an open panel and refuses open()/toggle(), while
//   close() always works.
// - `children` are the panel's content: descriptions (`Child[]`) render directly
//   inside it while it shows, and Solid nodes render into its content slot —
//   which exists in both states, so the host's nodes are not re-created by an
//   open/close round trip.
//
// Solid's server render has no portal (server.js:822-824), so the panel has no
// server markup: like every portalled part in this adapter, it is client-only.
//
// @stable — follows semver.

import { createMemo } from "solid-js";
import type { JSX } from "solid-js";
import type { Child, LayerPhase, Placement } from "@ui-kit/core";
import { popoverPrimitive } from "@ui-kit/core/primitives/popover";
import type { PrimitivePopoverApi } from "@ui-kit/core/primitives/popover";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender, PartOptions } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

/** The panel's part state, as a render function sees it. */
interface PopoverPartState {
  readonly open: boolean;
  readonly disabled: boolean;
  readonly modal: boolean;
  readonly phase: LayerPhase;
  readonly showing: boolean;
  readonly state: "open" | "closed";
}

/** What the `ref` receives: the primitive's api plus the panel element. */
export interface PopoverHandle {
  readonly api: PrimitivePopoverApi;
  readonly element: HTMLElement;
}

export interface PopoverProps {
  /** The host's value. A present value makes the panel controlled. */
  open?: boolean;
  /** What is open when the host does not control it. */
  defaultOpen?: boolean;
  /** Refuses every open the component itself can perform. */
  disabled?: boolean;
  /** Whether the page behind is inert and focus is trapped while open. */
  modal?: boolean;
  /** Preferred side; flips when there is no room. */
  placement?: Placement;
  /** Gap between the anchor and the panel, in pixels. */
  offset?: number;
  /** Accessible name for the panel. */
  label?: string;
  /** The anchor element; read again on every reposition. */
  anchor?: () => Element | undefined;
  /** The panel content: descriptions, or Solid nodes for the content slot. */
  children?: JSX.Element | readonly Child[];
  /** Reported whenever the open value changes. */
  onOpenChange?: (open: boolean) => void;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the panel's element. It receives the part's props and state. */
  render?: HeadlessPartRender<PopoverPartState>;
  /** Solid's ref channel: the api plus the element, once it exists. */
  ref?: (handle: PopoverHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = [
  "open",
  "defaultOpen",
  "disabled",
  "modal",
  "placement",
  "offset",
  "label",
  "anchor",
  "onOpenChange",
  "ref",
] as const;

/** Whether this value is the description channel rather than Solid nodes. */
function isDescriptionShaped(value: unknown): boolean {
  if (value === null || value === undefined || typeof value === "boolean") {
    return true;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    return true;
  }
  if (Array.isArray(value)) {
    return value.every(isDescriptionShaped);
  }
  return typeof value === "object" && "tag" in (value as Record<string, unknown>);
}

/** The description channel as a list, when the children are one. */
function descriptionChannel(children: unknown): readonly Child[] | undefined {
  if (children === undefined || children === null || children === false) {
    return undefined;
  }
  if (!isDescriptionShaped(children)) {
    return undefined;
  }
  return Array.isArray(children) ? (children as readonly Child[]) : [children as Child];
}

/** Where the panel sits before the engine writes a transform. */
const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

export function Popover(props: PopoverProps): JSX.Element {
  const handle = usePrimitive(
    popoverPrimitive,
    () => ({
      ...(props.open === undefined ? {} : { open: props.open }),
      ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
      disabled: props.disabled === true,
      modal: props.modal === true,
      placement: props.placement ?? "bottom",
      offset: props.offset ?? 8,
      label: props.label ?? "",
      ...(props.anchor === undefined ? {} : { anchor: props.anchor }),
      ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
    }),
  );

  const api = handle.api;
  // One read of the host's children, memoised: reading `props.children` creates
  // the host's child components, so the shape check and the panel must share
  // one value rather than each read it.
  const children = createMemo(() => props.children);
  const description = createMemo(() => descriptionChannel(children()));
  const solidContent = createMemo(() =>
    description() === undefined ? (children() as JSX.Element) : null,
  );
  const descriptionView = createMemo(() => {
    const list = description();
    return list === undefined ? null : descriptionNodes(list);
  });
  const contentSlot = createMemo(() => (
    <div data-slot="content">{solidContent()}</div>
  ));
  const panelSlot = createMemo(() => <div data-slot="panel-content" />);

  const partOptions: PartOptions = { portal: true };
  const childrenView = createMemo(() => [
    contentSlot(),
    // The description channel renders after the slot, and only while the panel
    // is showing: unlike the host's nodes they are not content with state to
    // keep, and a closed panel exposes nothing.
    (handle.state() as unknown as PopoverPartState).showing && description() !== undefined
      ? descriptionView()
      : null,
    panelSlot(),
  ]);

  return usePart<PopoverPartState>(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, OWNED),
      style:
        typeof props.style === "string"
          ? props.style
          : { ...BASE_STYLE, ...(props.style ?? {}) },
      ...(props.ref === undefined
        ? {}
        : {
            ref: (node: HTMLElement | null) => {
              props.ref?.(node === null ? null : { api, element: node });
            },
          }),
      children: childrenView(),
    }),
    props.render,
    partOptions,
  );
}

