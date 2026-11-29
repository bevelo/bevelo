// The Solid adapter for the tooltip primitive.
//
// The primitive owns the state, the two delays, the hover gate and every
// attribute; Solid owns the element. This is the same split React's
// ../react/src/tooltip.tsx documents in full, with Solid's idioms:
//
// - The component body runs once, so every reader is an accessor and the
//   DOM half is one `createEffect`. It reads `handle.revision()` first, which
//   subscribes it to the primitive, and `panel()`, which subscribes it to the
//   element; a change to either re-runs the effect.
// - The options are a function, so the adapter's update effect tracks exactly
//   the props the wrapper reads. An option that was never passed is not sent, so
//   the primitive's defaults survive.
// - `children` are Solid nodes: JSX is portalled nowhere (Solid renders it in
//   place), and a `Child[]` description list is rendered with
//   ./headless-props' `descriptionNodes`.
//
// ## Where the bubble lives
//
// Unlike React's wrapper, this one does not portal the bubble into core's layer
// root. That is not an oversight: the view-based Solid adapter moved every
// component's element into the container Solid owned (`onMount(() =>
// host.replaceChildren(instance.element))`), so a Solid tooltip has always
// rendered where the host wrote it — and packages/solid/test/examples.test.tsx
// asserts exactly that ("a mounted port always has at least one element below
// its root"). Portalling would be a behaviour change for Solid hosts, so the
// element stays in place and keeps the fixed positioning the view-based
// component gave it. A Solid host that needs the layer root can pass the
// element's own container and style it; the plan's kernel portal flag (W2-20)
// is where this becomes a primitive-level decision.
//
// @stable — follows semver.

import { createMemo } from "solid-js";
import type { JSX } from "solid-js";
import { tooltipPrimitive } from "@ui-kit/core";
import { hoverCapability } from "@ui-kit/dom";
import type {
  Child,
  LayerPhase,
  Placement,
  PrimitiveTooltipApi,
  Schedule,
} from "@ui-kit/core";
import { usePart, usePrimitive } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

/**
 * The root part's state, as a render function sees it. Not exported: the
 * subpath's public surface is `Tooltip` and `TooltipProps`, as it was before the
 * migration.
 */
interface TooltipPartState {
  readonly open: boolean;
  readonly phase: LayerPhase;
  readonly state: "open" | "closed";
}

/** What the `ref` receives: the primitive's api plus the panel element. */
interface TooltipHandle {
  readonly api: PrimitiveTooltipApi;
  readonly element: HTMLElement;
}

export interface TooltipProps {
  /** The text the tooltip shows and announces. */
  label?: string;
  /** The rich form of `label`: descriptions, or Solid nodes. */
  children?: JSX.Element | readonly Child[];
  /** The host's value. A present value makes the tooltip controlled. */
  open?: boolean;
  /** What is shown when the host does not control it. */
  defaultOpen?: boolean;
  /** How long show() waits before opening, in milliseconds. */
  delayDuration?: number;
  /** How long hide() waits before closing, in milliseconds. */
  closeDelay?: number;
  /** The anchor element; read again on every reposition. */
  anchor?: () => Element | undefined;
  /** Preferred side; flips when there is no room. */
  placement?: Placement;
  /** The bubble's id, for aria-describedby. Generated when empty. */
  id?: string;
  /** Reported whenever the open value changes. */
  onOpenChange?: (open: boolean) => void;
  /** The clock the delays run on. Defaults to setTimeout. */
  schedule?: Schedule;
  /** Solid's class spelling. */
  class?: string;
  /** The React spelling, accepted for hosts porting a wrapper. */
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Solid's ref channel: the api plus the element, once it exists. */
  ref?: (handle: TooltipHandle | null) => void;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
}

/** The names the wrapper owns: everything else is an element prop. */
const OWNED = ["label", "open", "defaultOpen", "delayDuration", "closeDelay", "anchor", "placement", "id", "onOpenChange", "schedule", "ref"] as const;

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

/** Where the bubble sits before the engine writes a transform. */
const BASE_STYLE = { position: "fixed", left: "0", top: "0" } as const;

export function Tooltip(props: TooltipProps): JSX.Element {
  const handle = usePrimitive(
    tooltipPrimitive,
    () => ({
      label: props.label ?? "",
      ...(props.open === undefined ? {} : { open: props.open }),
      ...(props.defaultOpen === undefined ? {} : { defaultOpen: props.defaultOpen }),
      ...(props.delayDuration === undefined ? {} : { delayDuration: props.delayDuration }),
      ...(props.closeDelay === undefined ? {} : { closeDelay: props.closeDelay }),
      ...(props.id === undefined ? {} : { id: props.id }),
      ...(props.onOpenChange === undefined ? {} : { onOpenChange: props.onOpenChange }),
      ...(props.schedule === undefined ? {} : { schedule: props.schedule }),
      ...(props.anchor === undefined ? {} : { anchor: props.anchor }),
      placement: props.placement ?? "top",
      canHover: hoverCapability,
    }),
  );

  const api = handle.api;
  // One read of the host's children, memoised: reading `props.children` creates
  // the host's child components, so the shape check and the slot must share one
  // value rather than each read it.
  const children = createMemo(() => props.children);

  // The description channel renders after the content slot; the label is its
  // fallback, exactly as the view-based component's view composed the bubble.
  const description = (): readonly Child[] | undefined => descriptionChannel(children());
  const body = (): JSX.Element => {
    const list = description();
    if (list !== undefined && list.length > 0) {
      return descriptionNodes(list);
    }
    return (props.label ?? "") === "" ? null : (props.label as string);
  };

  const slot = usePart(handle, "content", () => ({
    children: description() === undefined ? (children() as JSX.Element) : undefined,
  }));

  return usePart<TooltipPartState>(handle, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, OWNED),
    style: typeof props.style === "string" ? props.style : { ...BASE_STYLE, ...(props.style ?? {}) },
    ...(props.ref === undefined
      ? {}
      : {
          ref: (node: HTMLElement | null) => {
            props.ref?.(node === null ? null : { api, element: node });
          },
        }),
    children: (
      <>
        {slot}
        {body()}
      </>
    ),
  }));
}
