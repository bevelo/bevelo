/**
 * @stable
 */
import { createElement, Fragment, type CSSProperties, type ReactNode, type Ref } from "react";
import { collapsiblePrimitive } from "@ui-kit/core";
import type { Child } from "@ui-kit/core";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, RenderProp } from "./primitive";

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
  onOpenChange?: (open: boolean) => void;
  className?: string;
  style?: CSSProperties;
  /** Replace the root element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<CollapsiblePartState>, CollapsiblePartState>;
  /** The root element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

/** Whether this value is the description channel rather than React content. */
function isDescriptionList(value: unknown): value is readonly Child[] {
  return (
    Array.isArray(value) &&
    value.every(
      (child) =>
        child === null ||
        child === undefined ||
        child === false ||
        typeof child === "string" ||
        typeof child === "number" ||
        (typeof child === "object" && "tag" in (child as Record<string, unknown>)),
    )
  );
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
    className,
    style,
    render,
    ref,
    children,
    ...element
  } = props;

  const handle = usePrimitive(collapsiblePrimitive, {
    // Only the values the host actually supplied: an absent controlled prop must
    // not override the primitive's own default with undefined.
    ...(open === undefined ? {} : { open }),
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
    disabled,
    variant,
    label,
    ...(id === undefined ? {} : { id }),
    ...(onOpenChange === undefined ? {} : { onOpenChange }),
  });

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
    content === undefined ? {} : { children: content },
  );
  const root = usePart<CollapsiblePartState>(
    handle as unknown as Handle,
    "root",
    {
      ...element,
      className,
      style,
      ref,
      children: createElement(Fragment, null, trigger, panel),
    },
    render,
  );
  return root;
}

export { CollapsibleRoot, CollapsibleSurface, CollapsibleTrigger, CollapsiblePanel } from "./collapsible-parts";
export type { CollapsibleRootProps } from "./collapsible-parts";
