// A waterfall (masonry) grid on Solid's headless path.
//
// `waterfallPrimitive` owns the placement maths and the scroll report; Solid owns
// every element. The wrapper hands the primitive the container node (`attach`) so
// its own scroll listener can report the visible id set, and renders one `item`
// part per placement with the host's child at the same position.
//
// `children` was a description list on the core component; this wrapper accepts a
// `Child[]` description and Solid nodes. A description is rendered through the
// shared converter, so the markup is identical; anything else is placed
// positionally.
//
// @stable — follows semver.

import { For, createMemo, onCleanup, splitProps } from "solid-js";
import type { JSX } from "solid-js";
import type { Child } from "@ui-kit/core";
import { waterfallPrimitive } from "@ui-kit/core/primitives/waterfall";
import type {
  PrimitiveWaterfallApi,
  PrimitiveWaterfallOptions,
  WaterfallItem,
  WaterfallPlacement,
} from "@ui-kit/core/primitives/waterfall";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { createWaterfallChannel } from "@ui-kit/dom";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle, HeadlessPartRender } from "./headless";
import { descriptionNodes } from "./headless-props";

// Shared with every omitting render: the kernel diffs payloads by identity,
// so a fresh fallback array would resynchronize state every pass.
const EMPTY_ITEMS: readonly never[] = [];

export type WaterfallProps = {
  /** The items to place; each carries the height the host wants it rendered at. */
  items?: readonly WaterfallItem[];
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
  scheduler?: PrimitiveWaterfallOptions["scheduler"];
  /** Item content, positionally: children[i] is items[i]. */
  children?: JSX.Element | readonly Child[];
  class?: string;
  className?: string;
  style?: JSX.CSSProperties | string;
  /** Replace the container's element. It receives the part's props and state. */
  render?: HeadlessPartRender<Record<string, unknown>>;
  /** The container element. */
  ref?: HTMLElement | ((element: HTMLElement) => void);
  /** Receives the component's api (`visibleIds`, `placements`, `sync`) while mounted. */
  controller?: Controller<PrimitiveWaterfallApi>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

type WaterfallHandle = HeadlessHandle<Record<string, unknown>, unknown, unknown>;

const OPTION_KEYS = [
  "items",
  "columns",
  "gap",
  "height",
  "label",
  "onVisibleChange",
  "scheduler",
  "children",
  "render",
  "ref",
  "controller",
] as const;

/** One callback ref for several: functions are called, boxes are written. */
function chainRefs(refs: readonly unknown[]): (value: unknown) => void {
  return (value) => {
    for (const ref of refs) {
      if (ref === null || ref === undefined) {
        continue;
      }
      if (typeof ref === "function") {
        (ref as (node: unknown) => void)(value);
        continue;
      }
      if (typeof ref === "object") {
        (ref as { current?: unknown }).current = value;
      }
    }
  };
}

function isDescription(value: unknown): boolean {
  return typeof value === "object" && value !== null && "tag" in (value as Record<string, unknown>);
}

/** One item's content: children[position], description-converted when it is one. */
function childAt(
  children: JSX.Element | readonly Child[] | undefined,
  position: number,
): JSX.Element {
  if (children === undefined || children === null) {
    return undefined;
  }
  const list: readonly unknown[] = Array.isArray(children)
    ? (children as readonly unknown[])
    : [children];
  const child = list[position];
  if (child === null || child === undefined || child === false) {
    return undefined;
  }
  if (typeof child === "string" || typeof child === "number") {
    return child;
  }
  if (isDescription(child)) {
    return descriptionNodes([child as Child]);
  }
  return child as JSX.Element;
}

/** One placed item; a component so the placement keeps a stable identity. */
function WaterfallItemNode(props: {
  readonly handle: WaterfallHandle;
  readonly position: number;
  readonly placement: WaterfallPlacement;
  readonly children: JSX.Element;
}): JSX.Element {
  return usePart(
    props.handle,
    "item",
    () => ({ children: props.children }),
    undefined,
    { index: props.position },
  );
}

export function Waterfall(props: WaterfallProps): JSX.Element {
  const [local, element] = splitProps(props, OPTION_KEYS);

  const handle = usePrimitive(waterfallPrimitive, () => ({
    items: local.items ?? EMPTY_ITEMS,
    columns: local.columns ?? 2,
    gap: local.gap ?? 8,
    height: local.height ?? 0,
    label: local.label ?? "",
    ...(local.onVisibleChange === undefined ? {} : { onVisibleChange: local.onVisibleChange }),
    ...(local.scheduler === undefined ? {} : { scheduler: local.scheduler }),
  }));
  const api = handle.api;
  useControllerAttach(local.controller, api);

  // The scroller stays adapter-owned; the primitive reads it through this lazy
  // channel, and the part's own scroll listener schedules the report.
  let containerNode: HTMLElement | null = null;
  const channel = createWaterfallChannel(() => containerNode);
  const attach = (value: unknown): void => {
    containerNode = value instanceof HTMLElement ? value : null;
  };
  api.attach(channel);
  onCleanup(() => {
    api.attach(null);
  });
  const rootRef = chainRefs([attach, local.ref]);

  const placements = createMemo(() => {
    handle.revision();
    return api.placements();
  });

  const spacer = usePart(handle, "spacer");

  // Built once: each item follows the primitive through its own part.
  const content = [
    <For each={placements()}>
      {(placement, position) => (
        <WaterfallItemNode
          handle={handle as WaterfallHandle}
          position={position()}
          placement={placement}
          children={childAt(local.children, position())}
        />
      )}
    </For>,
    spacer,
  ];

  return usePart(
    handle,
    "root",
    () => ({ ...element, ref: rootRef, children: content }),
    local.render,
  );
}

/** A controller for a `Waterfall`: its api, once the container is mounted. */
export function createWaterfallController(): Controller<PrimitiveWaterfallApi> {
  return createController<PrimitiveWaterfallApi>();
}
