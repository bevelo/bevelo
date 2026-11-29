/**
 * @stable
 */
import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { Child, Description } from "@ui-kit/core";
import type { Scheduler } from "@ui-kit/motion";
import { waterfallPrimitive } from "@ui-kit/core/primitives/waterfall";
import type { WaterfallItem as WaterfallItemModel, WaterfallPlacement } from "@ui-kit/core/primitives/waterfall";
import type { PrimitiveWaterfallApi } from "@ui-kit/core/primitives/waterfall";
import { descriptionNode } from "./describe";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { createWaterfallChannel } from "@ui-kit/dom";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { mergeRefs } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

// A waterfall (masonry) grid on the headless path.
//
// `waterfallPrimitive` owns the placement maths and the scroll report; React owns
// every element. The wrapper hands the primitive the container node (`attach`) so
// its own scroll listener can report the visible id set, and renders one `item`
// part per placement with the host's child at the same position.
//
// `children` was a description list on the core component, and React's adapter
// converted JSX into one. The headless wrapper accepts both directly: a `Child[]`
// description is rendered through describe (so the markup is identical), and
// anything else is React content placed positionally.

export type WaterfallProps = {
  /** The items to place; each carries the height the host wants it rendered at. */
  items?: readonly WaterfallItemModel[];
  /** How many equal columns to use. */
  columns?: number;
  /** Vertical gap between stacked items, in pixels. */
  gap?: number;
  /** Height of the scroll container, in pixels. 0 (the default) grows with the content. */
  height?: number;
  /** The container's accessible name. */
  label?: string;
  /** Reports the visible id set whenever it changes on scroll. */
  onVisibleChange?: (ids: string[]) => void;
  /** Frame injection for scroll coalescing. */
  scheduler?: Scheduler;
  /** Item content, positionally: children[i] is items[i]. */
  children?: ReactNode | readonly Child[];
  className?: string;
  style?: CSSProperties;
  /** Replace the container's element. It receives the part's props and state. */
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>;
  /** The container's element. */
  ref?: Ref<HTMLElement>;
  /** Receives the component's api (`placements`, `visibleIds`, `sync`) while mounted. */
  controller?: Controller<PrimitiveWaterfallApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

const NO_ITEMS: readonly WaterfallItemModel[] = Object.freeze([]);

type WaterfallHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

/** One item's content: children[position], description-converted when it is one. */
function childAt(
  children: ReactNode | readonly Child[] | undefined,
  position: number,
): ReactNode {
  const list: readonly unknown[] = Array.isArray(children)
    ? (children as readonly unknown[])
    : children === undefined || children === null
      ? []
      : [children];
  const child = list[position];
  if (child === null || child === undefined || child === false) {
    return undefined;
  }
  if (typeof child === "string" || typeof child === "number") {
    return child;
  }
  if (typeof child === "object" && child !== null && "tag" in (child as Record<string, unknown>)) {
    return descriptionNode(child as Description, position);
  }
  return child as ReactNode;
}

/** One placed item; a component so the address reaches usePart as a stable value. */
function WaterfallItemNode(props: {
  readonly handle: WaterfallHandle;
  readonly position: number;
  readonly placement: WaterfallPlacement;
  readonly children: ReactNode;
}): ReactNode {
  return usePart(
    props.handle,
    "item",
    { key: props.placement.id, children: props.children },
    undefined,
    { index: props.position },
  );
}

export function Waterfall(props: WaterfallProps): ReactNode {
  const {
    items: _items,
    columns: _columns,
    gap: _gap,
    height: _height,
    label: _label,
    onVisibleChange: _onVisibleChange,
    scheduler: _scheduler,
    children,
    render,
    ref: hostRef,
    controller,
    ...element
  } = props;

  const handle = usePrimitive(waterfallPrimitive, {
    items: props.items ?? NO_ITEMS,
    columns: props.columns ?? 2,
    gap: props.gap ?? 8,
    height: props.height ?? 0,
    label: props.label ?? "",
    ...(props.onVisibleChange === undefined ? {} : { onVisibleChange: props.onVisibleChange }),
    ...(props.scheduler === undefined ? {} : { scheduler: props.scheduler }),
  });
  const api = handle.api;
  useControllerAttach(controller, api);

  const containerNode = useRef<HTMLElement | null>(null);
  const channel = useMemo(() => createWaterfallChannel(() => containerNode.current), []);
  const attach = useCallback((node: unknown) => {
    containerNode.current = node instanceof HTMLElement ? node : null;
  }, []);
  useIsomorphicLayoutEffect(() => {
    api.attach(channel);
    return () => {
      api.attach(null);
    };
  }, [api, channel]);
  const capture = hostRef;

  const placements = api.placements();
  const nodes: ReactNode[] = [];
  for (let position = 0; position < placements.length; position += 1) {
    const placement = placements[position];
    if (placement === undefined) {
      continue;
    }
    nodes.push(
      createElement(WaterfallItemNode, {
        key: placement.id,
        handle: handle as WaterfallHandle,
        position,
        placement,
        children: childAt(children, position),
      }),
    );
  }

  const spacer = usePart(handle, "spacer");

  return usePart(
    handle,
    "root",
    {
      ...element,
      ref: mergeRefs(attach, capture),
      children: createElement(Fragment, null, ...nodes, spacer),
    },
    render as never,
  ) as ReactNode;
}

Waterfall.displayName = "waterfall";

/** A controller for a `Waterfall`: its api, once the container is mounted. */
export function createWaterfallController(): Controller<PrimitiveWaterfallApi> {
  return createController<PrimitiveWaterfallApi>();
}

export { WaterfallContainer, WaterfallItem, WaterfallSpacer } from "./waterfall-parts";
export type { WaterfallRootProps } from "./waterfall-parts";
