/**
 * @stable
 *
 * A presentational list: the primitive owns the contract every event's elements
 * carry — the status hook and word, the ISO check that decides `datetime`, the
 * `data-last` flag that hides the trailing rail — and this wrapper places the
 * host's events, because a slot carries attributes and not content.
 *
 * The wrapper still renders the component's own root element rather than a
 * container: a timeline is placed inside a page or a panel, where a wrapper adds
 * a block-level node the caller did not ask for.
 */
import { createElement, Fragment } from "react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { timelinePrimitive } from "@ui-kit/core";
import type {
  PrimitiveOptions,
  TimelineItem,
  TimelineOrientation,
  TimelineStatus,
} from "@ui-kit/core";
import { hostChannelProps } from "./host-channels";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";

/** The props `Timeline` takes. */
export type TimelineProps = {
  items?: readonly TimelineItem[] | undefined;
  orientation?: TimelineOrientation | undefined;
  /** The list's accessible name. An empty name leaves the list unnamed. */
  label?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  ref?: Ref<HTMLElement> | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
};

const NO_ITEMS: readonly TimelineItem[] = [];

interface RowProps {
  readonly handle: HeadlessHandle<PrimitiveOptions, unknown, unknown>;
  readonly item: TimelineItem;
  readonly index: number;
}

/** The status word an item shows next to its colour hook. */
function statusWord(status: TimelineStatus | undefined): TimelineStatus {
  return status ?? "pending";
}

/**
 * One event.
 *
 * Its own component because the number of events changes with the data: a loop of
 * `usePart` calls in the parent would change the parent's hook count with it.
 */
function TimelineRow(props: RowProps): ReactNode {
  const { handle, item, index } = props;
  const icon = usePart(
    handle,
    "icon",
    { children: descriptionNodes(item.icon) },
    undefined,
    { index },
  );
  const connector = usePart(handle, "connector", {}, undefined, { index });
  const title = usePart(handle, "title", { children: item.title }, undefined, { index });
  // The status as a word, not just a colour: the item must be readable when the
  // stylesheet is not.
  const status = usePart(
    handle,
    "status",
    { children: statusWord(item.status) },
    undefined,
    { index },
  );
  const description = usePart(
    handle,
    "description",
    { children: item.description },
    undefined,
    { index },
  );
  const time = usePart(handle, "time", { children: item.time }, undefined, { index });
  return usePart(
    handle,
    "item",
    {
      children: createElement(
        Fragment,
        null,
        icon,
        connector,
        title,
        status,
        description,
        time,
      ),
    },
    undefined,
    { index },
  );
}

/**
 * An ordered list of events.
 *
 * The root is the `<ol>`; each event is an `<li>` with a marker, a connector, a
 * title, the status word, an optional description and an optional `<time>`.
 */
export function Timeline(props: TimelineProps): ReactNode {
  const record = props as unknown as Record<string, unknown>;
  const items = props.items ?? NO_ITEMS;
  const handle = usePrimitive(timelinePrimitive, {
    items,
    orientation: props.orientation ?? "vertical",
    label: props.label ?? "Timeline",
  });
  const capture = props.ref;
  return usePart(
    handle as never,
    "root",
    {
      ...hostChannelProps(record),
      ref: capture,
      children: items.map((item, index) =>
        createElement(TimelineRow, {
          key: item.id,
          handle: handle as unknown as HeadlessHandle<PrimitiveOptions, unknown, unknown>,
          item,
          index,
        }),
      ),
    },
    props.render as never,
  );
}

export {
  TimelineConnector,
  TimelineDescription,
  TimelineIcon,
  TimelineItem,
  TimelineStatus,
  TimelineTime,
  TimelineTitle,
} from "./timeline-parts";
export type { TimelineRootProps } from "./timeline-parts";
