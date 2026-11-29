/**
 * @stable
 */
import { Children, createElement } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { resizablePrimitive } from "@ui-kit/core/primitives/resizable";
import { resizableGroupExtent, resizablePrepareDrag, resizableReleaseDrag } from "@ui-kit/dom";
import type { PrimitiveResizableOptions } from "@ui-kit/core/primitives/resizable";
import type { Child, Description, PrimitiveOptions, ResizablePanel } from "@ui-kit/core";
import { descriptionNode } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/**
 * The resizable wrapper is headless: the primitive owns the percentage list,
 * the pair limits, the separator ARIA range and the pointer/keyboard gestures;
 * this file only places the panels and separators the host described.
 *
 * Props this wrapper gained when it moved to the primitive: `ref` (the group
 * element), `className`/`style`/`id` and `data-*`/`aria-*` on the group, and
 * `render` (replace the group element). The old container adapter dropped them.
 */
export type ResizableProps = {
  /** Axis the panels are laid out along. */
  direction?: "horizontal" | "vertical";
  /** The panels, in render order. At least two makes separators meaningful. */
  panels?: readonly ResizablePanel[];
  /** Refuses drags and key moves; the separators leave the tab path. */
  disabled?: boolean;
  /** Accessible name of the group. */
  label?: string;
  /** Reports the sizes, in percent, after a gesture commits. */
  onResize?: (sizes: number[]) => void;
  /** One entry per panel, by index: the panel's content. */
  children?: ReactNode | readonly Child[];
  className?: string;
  style?: CSSProperties;
  id?: string;
  /** Replace the group's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  /** The group element. */
  ref?: Ref<HTMLElement> | { current: HTMLElement | null } | null;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type ResizableHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;

/**
 * The panels a host with none gave. A module-level array, not an inline `[]`:
 * the adapter resends options on every render, and a fresh array identity would
 * read as a change on every render and re-notify forever.
 */
const EMPTY_PANELS: readonly ResizablePanel[] = [];

/** Whether this value is the description list the components have always taken. */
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

function isDescriptionList(value: unknown): value is readonly Child[] {
  return Array.isArray(value) && value.every(isDescriptionChild);
}

/** The host's children as one node per panel, description trees converted. */
function panelContent(children: ReactNode | readonly Child[] | undefined): ReactNode[] {
  if (children === undefined) return [];
  if (isDescriptionList(children)) {
    return (children as readonly Child[]).map((child, index) => descriptionNode(child as Description, index));
  }
  return Children.toArray(children);
}

/** One panel: a component so the hook count follows this panel, not the group. */
function ResizablePanelAt(props: {
  readonly handle: ResizableHandle;
  readonly index: number;
  readonly content: ReactNode;
}): ReactNode {
  const content = props.content;
  return usePart(
    props.handle,
    "panel",
    content === undefined ? {} : { children: content },
    undefined,
    { index: props.index },
  );
}

/** One separator: the part carries the range and both gestures. */
function ResizableHandleAt(props: {
  readonly handle: ResizableHandle;
  readonly index: number;
}): ReactNode {
  return usePart(props.handle, "handle", {}, undefined, { index: props.index });
}

export function Resizable(props: ResizableProps): ReactNode {
  const {
    direction = "horizontal",
    panels = EMPTY_PANELS,
    disabled = false,
    label = "",
    onResize,
    children,
    render,
    ref,
    className,
    style,
    ...element
  } = props;

  const handle = usePrimitive(resizablePrimitive, {
    direction,
    panels,
    disabled,
    label,
    ...(onResize === undefined ? {} : { onResize }),
    measureGroup: resizableGroupExtent,
    prepareDrag: resizablePrepareDrag,
    releaseDrag: resizableReleaseDrag,
  } as Partial<PrimitiveResizableOptions>);

  const content = panelContent(children);
  const parts: ReactNode[] = [];
  panels.forEach((panel, index) => {
    if (index > 0) {
      parts.push(
        createElement(ResizableHandleAt, {
          key: "separator:" + String(index - 1),
          handle: handle as unknown as ResizableHandle,
          index: index - 1,
        }),
      );
    }
    parts.push(
      createElement(ResizablePanelAt, {
        key: "panel:" + panel.id,
        handle: handle as unknown as ResizableHandle,
        index,
        content: content[index],
      }),
    );
  });

  return usePart(
    handle,
    "root",
    { ...element, className, style, ref, children: parts },
    render as never,
  );
}

export { ResizableRoot, ResizablePanel, ResizableHandle, ResizableSurface } from "./resizable-parts";
export type { ResizableRootProps } from "./resizable-parts";
