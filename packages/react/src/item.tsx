// An item: one row of a list, with a leading, a content and a trailing region.
//
// The row is presentational — the role belongs to the list that owns it — and
// the primitive owns the hooks a stylesheet selects and the swipe behaviour. This
// wrapper places the host's nodes:
//
// - `children` is the free content under the title and description. The
//   view-based component put React nodes in an inner `[data-slot=content]`
//   element and description children after it, and this wrapper keeps both
//   positions rather than quietly moving one channel into the other.
// - `leading`, `trailing`, `actionsStart` and `actionsEnd` take React nodes or a
//   description list, told apart by shape.
// - the row is bound to the swipe gesture from a ref, because binding needs a
//   live element. The structure (`data-part=swipe-row`/`swipe-content`/
//   `swipe-actions`) is the primitive's, so the behaviour's own selectors and
//   attribute writes are the ones the view-based component used.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { createElement, Fragment, useCallback, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { Child, SwipeSide } from "@ui-kit/core";
import { createSwipeActions } from "@ui-kit/core/interactions";
import type { SwipeActions } from "@ui-kit/core/interactions";
import { itemPrimitive } from "@ui-kit/core/primitives/item";
import type { PrimitiveItemState } from "@ui-kit/core/primitives/item";
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";
import { hostChannelProps } from "./host-channels";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import { contentOf } from "./slot-content";
import { mergeRefs } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import { useIsomorphicLayoutEffect } from "./primitive";

/** The props `Item` takes. */
export type ItemProps = {
  /** The row's first line. */
  title?: string | undefined;
  /** Its second line. */
  description?: string | undefined;
  /** A hint before the trailing region (a timestamp, a count). */
  meta?: string | undefined;
  leading?: ReactNode | readonly Child[] | undefined;
  trailing?: ReactNode | readonly Child[] | undefined;
  /** Free content under the title and description. */
  children?: ReactNode | readonly Child[] | undefined;
  size?: "sm" | "md" | undefined;
  variant?: "default" | "outline" | "muted" | undefined;
  selected?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Buttons revealed by swiping toward the reading-start edge. */
  actionsStart?: ReactNode | readonly Child[] | undefined;
  /** Buttons revealed by swiping toward the reading-end edge. */
  actionsEnd?: ReactNode | readonly Child[] | undefined;
  /** Runs past the full-swipe threshold; true means the action ran and the row closes. */
  onFullSwipe?: ((key: string, side: SwipeSide, event: Event) => boolean) | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  /** Receives the component's api (`bindSwipe`, `swipe`) while mounted. */
  controller?: Controller<SwipeActions["api"]>;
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
 * One row of a list.
 *
 * `selected` and `disabled` are styling facts: the component adds no role, no
 * tabindex and no handler. A row that responds to a press is the host's button
 * around it.
 */
export function Item(props: ItemProps): ReactNode {
  const record = props as unknown as Record<string, unknown>;
  const handle = usePrimitive(itemPrimitive, {
    title: props.title ?? "",
    description: props.description ?? "",
    meta: props.meta ?? "",
    size: props.size ?? "md",
    variant: props.variant ?? "default",
    selected: props.selected === true,
    disabled: props.disabled === true,
    ...(props.leading === undefined ? {} : { leading: props.leading }),
    ...(props.trailing === undefined ? {} : { trailing: props.trailing }),
    ...(props.actionsStart === undefined ? {} : { actionsStart: props.actionsStart }),
    ...(props.actionsEnd === undefined ? {} : { actionsEnd: props.actionsEnd }),
  });
  const state = handle.state as unknown as PrimitiveItemState;
  const hasActions = state.hasActions === true;

  // The swipe gesture is the adapter's: the row element lives here, so the
  // behaviour is created here and bound to it. Host props reach it through refs
  // because the behaviour reads them per press, long after creation.
  const fullSwipeRef = useRef(props.onFullSwipe);
  fullSwipeRef.current = props.onFullSwipe;
  const disabledRef = useRef(props.disabled === true);
  disabledRef.current = props.disabled === true;
  const swipeRef = useRef<SwipeActions | null>(null);
  if (swipeRef.current === null) {
    swipeRef.current = createSwipeActions({
      onFullSwipe: (key, side, event) => fullSwipeRef.current?.(key, side, event) ?? false,
      disabled: () => disabledRef.current,
    });
  }
  const swipe = swipeRef.current;
  useControllerAttach(props.controller, swipe.api as never);
  useIsomorphicLayoutEffect(() => {
    return () => {
      swipe.dispose();
    };
  }, [swipe]);

  // The gesture binds to the row element, so the wrapper keeps a ref of its own
  // beside the host's; mergeRefs chains them, and usePart chains the result with
  // the adapter's listener ref.
  const rowNode = useRef<HTMLElement | null>(null);
  const bindRow = useCallback((node: unknown) => {
    rowNode.current = node instanceof HTMLElement ? node : null;
  }, []);
  const capture = props.ref;
  const rootRef = useMemo(() => mergeRefs(capture, bindRow), [capture, bindRow]);
  useIsomorphicLayoutEffect(() => {
    const node = rowNode.current;
    if (node === null || !hasActions) {
      return;
    }
    return swipe.bind(node);
  }, [swipe, hasActions]);

  // The description channel renders after the title and description; React
  // nodes go into the inner content slot, the position the view-based component
  // portalled them into.
  const descriptions = isDescriptionList(props.children) ? props.children : undefined;
  const hostChildren = descriptions === undefined
    ? (props.children as ReactNode | undefined)
    : undefined;
  const slot = createElement(
    "div",
    { key: "slot", "data-slot": "content" },
    hostChildren,
  );

  // Every part is read unconditionally: a part the shape excludes renders null,
  // and the swipe structure only exists when the host gave an action list.
  const leading = usePart(handle as never, "leading", {
    children: contentOf(props.leading),
  });
  const title = usePart(handle as never, "title", { children: props.title ?? "" });
  const description = usePart(handle as never, "description", {
    children: props.description ?? "",
  });
  const content = usePart(handle as never, "content", {
    children: createElement(
      Fragment,
      null,
      slot,
      title,
      description,
      descriptions === undefined ? null : descriptionNodes(descriptions),
    ),
  });
  const meta = usePart(handle as never, "meta", { children: props.meta ?? "" });
  const trailing = usePart(handle as never, "trailing", {
    children: createElement(Fragment, null, meta, contentOf(props.trailing)),
  });
  const trayStart = usePart(
    handle as never,
    "swipe-actions",
    { children: contentOf(props.actionsStart) },
    undefined,
    { scope: "start" },
  );
  const trayEnd = usePart(
    handle as never,
    "swipe-actions",
    { children: contentOf(props.actionsEnd) },
    undefined,
    { scope: "end" },
  );
  const frame = usePart(handle as never, "swipe-content", {
    children: createElement(Fragment, null, leading, content, trailing),
  });
  const swipeRow = usePart(handle as never, "swipe-row", {
    children: createElement(Fragment, null, trayStart, frame, trayEnd),
  });

  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(record),
      ref: rootRef,
      children: hasActions
        ? swipeRow
        : createElement(Fragment, null, leading, content, trailing),
    },
    props.render as never,
  );
}

export {
  ItemContent,
  ItemDescription,
  ItemLeading,
  ItemMeta,
  ItemRoot,
  ItemTitle,
  ItemTrailing,
} from "./item-parts";
export type { ItemRootProps } from "./item-parts";

/** A controller for an `Item`: its swipe api, once the row is mounted. */
export function createItemController(): Controller<SwipeActions["api"]> {
  return createController<SwipeActions["api"]>();
}
