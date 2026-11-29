// An item on Solid's headless path.
//
// The row is presentational — the role belongs to the list that owns it — and the
// primitive owns the hooks a stylesheet selects and the swipe behaviour. This
// wrapper places the host's nodes:
//
// - `children` is the free content under the title and description. Solid nodes
//   go in the inner `[data-slot=content]` element and a description list renders
//   after them, the two positions the view-based component used.
// - `leading`, `trailing`, `actionsStart` and `actionsEnd` take Solid nodes or a
//   description list, told apart by shape.
// - the swipe structure only exists while an action list is non-empty; `Show`
//   swaps the flat row and the swipe row so a list that grows actions on update
//   gets the gesture, as the view-based component did.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { Show, createEffect, onCleanup } from "solid-js";
import type { JSX } from "solid-js";
import type { Child, SwipeSide } from "@ui-kit/core";
import { itemPrimitive } from "@ui-kit/core/primitives/item";
import type { PrimitiveItemState } from "@ui-kit/core/primitives/item";
import { createSwipeActions } from "@ui-kit/core/interactions";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessPartRender } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

const ITEM_OWNED = [
  "title",
  "description",
  "meta",
  "leading",
  "trailing",
  "size",
  "variant",
  "selected",
  "disabled",
  "actionsStart",
  "actionsEnd",
  "onFullSwipe",
] as const;

/** The props `Item` takes. */
export interface ItemProps {
  /** The row's first line. */
  title?: string;
  /** Its second line. */
  description?: string;
  /** A hint before the trailing region (a timestamp, a count). */
  meta?: string;
  leading?: JSX.Element | readonly Child[];
  trailing?: JSX.Element | readonly Child[];
  /** Free content under the title and description, or a description list. */
  children?: JSX.Element | readonly Child[];
  size?: "sm" | "md";
  variant?: "default" | "outline" | "muted";
  selected?: boolean;
  disabled?: boolean;
  /** Buttons revealed by swiping toward the reading-start edge. */
  actionsStart?: JSX.Element | readonly Child[];
  /** Buttons revealed by swiping toward the reading-end edge. */
  actionsEnd?: JSX.Element | readonly Child[];
  /** Runs past the full-swipe threshold; true means the action ran and the row closes. */
  onFullSwipe?: (key: string, side: SwipeSide, event: Event) => boolean;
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

/** A node-valued prop as Solid content: a description list, or nodes as they are. */
function contentOf(value: JSX.Element | readonly Child[] | undefined): JSX.Element {
  if (value === undefined) {
    return undefined;
  }
  return Array.isArray(value)
    ? descriptionNodes(value as readonly Child[])
    : (value as JSX.Element);
}

/**
 * One row of a list.
 *
 * `selected` and `disabled` are styling facts: the component adds no role, no
 * tabindex and no handler. A row that responds to a press is the host's button
 * around it.
 */
export function Item(props: ItemProps): JSX.Element {
  const handle = usePrimitive(itemPrimitive, () => ({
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
  }));
  const hasActions = (): boolean =>
    (handle.state() as unknown as PrimitiveItemState).hasActions === true;

  // The swipe gesture is the adapter's: the row element lives here, so the
  // behaviour is created here and bound to it. Solid props are getters, so the
  // behaviour's closures read the current value on every press.
  const swipe = createSwipeActions({
    onFullSwipe: (key, side, event) => props.onFullSwipe?.(key, side, event) ?? false,
    disabled: () => props.disabled === true,
  });
  onCleanup(() => {
    swipe.dispose();
  });

  // The gesture binds to the row element, so the wrapper keeps a ref of its own;
  // usePart chains it with the adapter's listener ref.
  let rowNode: HTMLElement | null = null;
  const bindRow = (node: unknown): void => {
    rowNode = node instanceof HTMLElement ? node : null;
  };
  createEffect(() => {
    if (!hasActions()) {
      return;
    }
    const node = rowNode;
    if (node === null) {
      return;
    }
    // Solid takes effect cleanup through onCleanup, not a returned function: the
    // bind is released before the effect re-runs (actions gone) and on unmount.
    const unbind = swipe.bind(node);
    onCleanup(unbind);
  });

  const descriptions = (): readonly Child[] | undefined =>
    isDescriptionList(props.children) ? props.children : undefined;

  // The description channel renders after the title and description; Solid nodes
  // go into the inner content slot, the position the view-based component
  // portalled them into.
  const slot = (): JSX.Element => (
    <div data-slot="content">
      {descriptions() === undefined ? (props.children as JSX.Element) : undefined}
    </div>
  );

  const regionParts = () => {
    const leading = usePart(handle, "leading", () => ({
      get children() {
        return contentOf(props.leading);
      },
    }));
    const title = usePart(handle, "title", () => ({
      get children() {
        return props.title;
      },
    }));
    const description = usePart(handle, "description", () => ({
      get children() {
        return props.description;
      },
    }));
    const content = usePart(handle, "content", () => ({
      get children() {
        const extra = descriptions();
        return [
          slot(),
          title,
          description,
          extra === undefined ? undefined : descriptionNodes(extra),
        ];
      },
    }));
    const meta = usePart(handle, "meta", () => ({
      get children() {
        return props.meta;
      },
    }));
    const trailing = usePart(handle, "trailing", () => ({
      get children() {
        return [meta, contentOf(props.trailing)];
      },
    }));
    return [leading, content, trailing] as const;
  };

  // Two structures: the flat row, and the swipe row the gesture needs. `Show`
  // builds only the mounted one, so a row without actions has no trays in its
  // markup, exactly as the view-based component rendered it.
  const flatRow = (): JSX.Element => {
    const [leading, content, trailing] = regionParts();
    return (
      <>
        {leading}
        {content}
        {trailing}
      </>
    );
  };

  const swipeRow = (): JSX.Element => {
    const [leading, content, trailing] = regionParts();
    const trayStart = usePart(handle, "swipe-actions", () => ({
      get children() {
        return contentOf(props.actionsStart);
      },
    }), undefined, { scope: "start" });
    const trayEnd = usePart(handle, "swipe-actions", () => ({
      get children() {
        return contentOf(props.actionsEnd);
      },
    }), undefined, { scope: "end" });
    const frame = usePart(handle, "swipe-content", () => ({
      children: [leading, content, trailing],
    }));
    return usePart(handle, "swipe-row", () => ({
      children: [trayStart, frame, trayEnd],
    }));
  };

  return usePart(
    handle,
    "root",
    () => ({
      ...hostProps(props as unknown as Record<string, unknown>, ITEM_OWNED),
      ref: bindRow,
      children: (
        <Show when={hasActions()} fallback={flatRow()}>
          {swipeRow()}
        </Show>
      ),
    }),
    props.render,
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
