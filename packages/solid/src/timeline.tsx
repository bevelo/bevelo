// A timeline: an ordered list of events, presentational by design.
//
// The primitive owns the contract each element carries — the status hook and the
// ISO check that decides `datetime`, the `data-last` flag that hides the trailing
// rail — and this wrapper places the host's events, because a slot carries
// attributes and not content.
//
// @stable — follows semver.

import { For } from "solid-js";
import type { JSX } from "solid-js";
import { timelinePrimitive } from "@bevelo/core";
import type {
  PrimitiveOptions,
  TimelineItem,
  TimelineOrientation,
  TimelineStatus,
} from "@bevelo/core";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { descriptionNodes, hostProps } from "./headless-props";

const TIMELINE_OWNED = ["items", "orientation", "label"] as const;

/** The props `Timeline` takes. */
export interface TimelineProps {
  items?: readonly TimelineItem[];
  orientation?: TimelineOrientation;
  /** The list's accessible name. An empty name leaves the list unnamed. */
  label?: string;
  class?: string;
  style?: string | JSX.CSSProperties;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

type PartHandle = HeadlessHandle<PrimitiveOptions, unknown, unknown>;
const NO_ITEMS: readonly TimelineItem[] = [];

/** The status word an item shows next to its colour hook. */
function statusWord(status: TimelineStatus | undefined): TimelineStatus {
  return status ?? "pending";
}

/** One event, created per `<For>` item so its parts share that item's address. */
function timelineRow(handle: PartHandle, item: TimelineItem, index: number): JSX.Element {
  const icon = usePart(
    handle,
    "icon",
    () => ({ children: descriptionNodes(item.icon) }),
    undefined,
    { index },
  );
  const connector = usePart(handle, "connector", () => ({}), undefined, { index });
  const title = usePart(handle, "title", () => ({ children: item.title }), undefined, { index });
  // The status as a word, not just a colour: the item must be readable when the
  // stylesheet is not.
  const status = usePart(
    handle,
    "status",
    () => ({ children: statusWord(item.status) }),
    undefined,
    { index },
  );
  const description = usePart(
    handle,
    "description",
    () => ({ children: item.description }),
    undefined,
    { index },
  );
  const time = usePart(handle, "time", () => ({ children: item.time }), undefined, { index });
  return usePart(
    handle,
    "item",
    () => ({ children: [icon, connector, title, status, description, time] }),
    undefined,
    { index },
  );
}

/**
 * An ordered list of events: an `<ol>` whose `<li>`s carry a marker, a connector,
 * a title, the status word, an optional description and an optional `<time>`.
 */
export function Timeline(props: TimelineProps): JSX.Element {
  const handle = usePrimitive(timelinePrimitive, () => ({
    ...(props.items === undefined ? {} : { items: props.items }),
    ...(props.orientation === undefined ? {} : { orientation: props.orientation }),
    ...(props.label === undefined ? {} : { label: props.label }),
  }));
  const items = (): readonly TimelineItem[] => props.items ?? NO_ITEMS;
  const rows = (
    <For each={items()}>
      {(item, index) => timelineRow(handle as unknown as PartHandle, item, index())}
    </For>
  );
  return usePart(handle as never, "root", () => ({
    ...hostProps(props as unknown as Record<string, unknown>, TIMELINE_OWNED),
    children: rows,
  }));
}

export {
  TimelineConnectorPart,
  TimelineDescriptionPart,
  TimelineIconPart,
  TimelineItemPart,
  TimelineStatusPart,
  TimelineTimePart,
  TimelineTitlePart,
} from "./timeline-parts";
