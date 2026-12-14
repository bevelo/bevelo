/**
 * @stable
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import type { AttrValue, SortableItem as SortableItemData } from "@bevelo/core";
import type {
  PrimitiveSortableStrictCommit,
  PrimitiveSortableStrictItemPartState,
  PrimitiveSortableStrictOptions,
  PrimitiveSortableStrictRootPartState,
} from "@bevelo/core/primitives/sortable-strict";
import type { PreviewStrategy } from "@bevelo/dnd/dom";
import type { PartElementProps, RenderProp } from "./primitive";
import {
  SortableRoot,
  SortableInstructions,
  SortableAnnouncer,
  SortableItem,
  useSortableHandle,
} from "./sortable-root";

// The one sortable entry point. `Sortable` is the whole list in one component,
// a facade over the composition parts this module also exports (`SortableRoot`,
// `SortableItem`, ... and the multi-container `SortableBoard*` parts): the flat
// props (`items` with labels, `onReorder`, the render escape hatch) map onto
// `SortableRoot` plus one `SortableItem` per row. The primitive owns the
// machine, the sensors, the measured keyboard step and the ARIA wiring; the
// adapter binding owns every DOM effect; React owns every element. The markup:
//
//   div[role=list][aria-describedby] > div[data-part=instructions] + div[role=listitem][data-id]...
//
// Controlled behaviour is the component's own: `items` is the rendered order, a
// drag only shows a prospective order by transform, and `onReorder` tells the
// host what to render next. A host that ignores it gets its rows back when the
// patience budget expires.

/** The root part's state, as a render function sees it. */
type SortablePartState = PrimitiveSortableStrictRootPartState;

/** One row part's state, as `renderItem` sees it. */
export type SortableRowState = Omit<PrimitiveSortableStrictItemPartState, "id"> & { readonly id: string };

/** Rendering helpers the facade derives for one row. */
export interface SortableRowRenderContext {
  /** Spread these props on the row's handle element when `handleOnly` is used. */
  readonly handleProps: Readonly<Record<string, AttrValue>>;
}

/** Renders one row's content inside its sortable item part. */
export type SortableRenderItem<Item extends SortableItemData> = (
  item: Item,
  state: SortableRowState,
  context: SortableRowRenderContext,
) => ReactNode;

/** The generated row element's class, fixed or derived from its item. */
export type SortableItemClassName<Item extends SortableItemData = SortableItemData> =
  | string
  | ((item: Item) => string | undefined);

/**
 * Props for `Sortable`.
 *
 * The strict list's options plus the host's own element props. `items` carries
 * labels and row data; `onReorder` is the committed order proposal. `render`
 * replaces the root element while the component keeps its behaviour.
 */
export type SortableProps<Item extends SortableItemData = SortableItemData> = Omit<
  PrimitiveSortableStrictOptions<PreviewStrategy>,
  "items" | "onSortChange" | "onSortCommit"
> & {
  /** The rows, in the order to render them; the host owns this order. */
  items?: readonly Item[];
  /** Called once per drag with the order the drag settled on and the rows that moved. */
  onReorder?: (ids: string[], activeIds: readonly string[]) => void;
  /** Renders rich row content inside the item part. */
  renderItem?: SortableRenderItem<Item>;
  /** The generated row element's class. */
  itemClassName?: SortableItemClassName<Item>;
  className?: string;
  style?: CSSProperties;
  /** Replace the list element; the attributes, listeners and behaviour stay the kit's. */
  render?: RenderProp<PartElementProps<SortablePartState>, SortablePartState>;
  /** The list element. */
  ref?: Ref<HTMLElement>;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
  readonly [key: `aria-${string}`]: string | number | boolean | undefined;
};

function SortableFacadeRow<Item extends SortableItemData>({
  item,
  itemClassName,
  renderItem,
}: {
  readonly item: Item;
  readonly itemClassName?: SortableItemClassName<Item> | undefined;
  readonly renderItem?: SortableRenderItem<Item> | undefined;
}): ReactNode {
  const sortable = useSortableHandle();
  return (
    <SortableItem<SortableRowState>
      itemId={item.id}
      className={typeof itemClassName === "function" ? itemClassName(item) : itemClassName}
    >
      {(state) => {
        if (renderItem === undefined) return item.label;
        const handleProps = sortable.part("handle", { id: item.id })?.attrs ?? {};
        return renderItem(item, state, { handleProps });
      }}
    </SortableItem>
  );
}

/**
 * A sortable list: items reorder by pointer or keyboard and the gap is closed
 * with motion.
 */
export function Sortable<Item extends SortableItemData = SortableItemData>(props: SortableProps<Item>): ReactNode {
  const { items, onReorder, renderItem, itemClassName, ...element } = props;

  const rows = items ?? [];
  const ids = rows.map((item) => item.id);
  const labels = new Map(rows.map((item) => [item.id, item.label]));

  const content = createElement(
    Fragment,
    null,
    createElement(SortableInstructions, null),
    createElement(SortableAnnouncer, null),
    rows.map((item) => (
      <SortableFacadeRow
        key={item.id}
        item={item}
        {...(itemClassName === undefined ? {} : { itemClassName })}
        {...(renderItem === undefined ? {} : { renderItem })}
      />
    )),
  );

  return createElement(
    SortableRoot<SortablePartState>,
    {
      itemLabel: (id: string) => labels.get(id) ?? id,
      ...element,
      items: ids,
      ...(onReorder === undefined
        ? {}
        : { onSortCommit: (change: PrimitiveSortableStrictCommit) => onReorder(change.ids, change.activeIds) }),
    },
    content,
  );
}

Sortable.displayName = "sortable";

export {
  SortableAnnouncer,
  SortableHandle,
  SortableInstructions,
  SortableItem,
  SortableRoot,
  useSortableHandle,
} from "./sortable-root";
export type {
  SortableAnnouncerProps,
  SortableHandleProps,
  SortableInstructionsProps,
  SortableItemProps,
  SortableRootProps,
} from "./sortable-root";
export {
  SortableBoardAnnouncer,
  SortableBoardContainer,
  SortableBoardEmpty,
  SortableBoardHandle,
  SortableBoardInstructions,
  SortableBoardItem,
  SortableBoardRoot,
} from "./sortable-board";
export type {
  SortableBoardAnnouncerProps,
  SortableBoardContainerProps,
  SortableBoardEmptyProps,
  SortableBoardHandleProps,
  SortableBoardInstructionsProps,
  SortableBoardItemProps,
  SortableBoardRootProps,
} from "./sortable-board";

