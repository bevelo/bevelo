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
import { createController, useControllerAttach } from "./controller";
import type { Controller } from "./controller";

/** The imperative half of a `Timeline`. */
export interface TimelineController {
  /** Focuses an event by position, or by its item `id` (or a composed row's `data-value`). */
  focus(target: number | string): void;
}

/** Focuses one event row inside `root`, making it focusable from script first. */
function focusRow(root: Element | null | undefined, target: number | string): void {
  if (root === null || root === undefined) return;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-slot="timeline-item"]')];
  const row =
    typeof target === "number"
      ? rows[target]
      : rows.find((el) => el.dataset["id"] === target || el.dataset["value"] === target);
  if (row === undefined) return;
  row.setAttribute("tabindex", "-1");
  row.focus();
}

/** A controller for a `Timeline`: `focus(row)`, once the list is mounted. */
export function createTimelineController(): Controller<TimelineController> {
  return createController<TimelineController>();
}
import { descriptionNodes, hostProps } from "./headless-props";

const TIMELINE_OWNED = ["items", "orientation", "label", "feed", "busy", "controller"] as const;

/** The props `Timeline` takes. */
export interface TimelineProps {
  items?: readonly TimelineItem[];
  orientation?: TimelineOrientation;
  /** The list's accessible name. An empty name leaves the list unnamed. */
  label?: string;
  /** Marks the list as a feed (`role="feed"`) for a stream that grows. */
  feed?: boolean;
  /** Marks feed updates in progress (`aria-busy`); absent leaves it unset. */
  busy?: boolean;
  /** Receives `focus(row)` while mounted. */
  controller?: Controller<TimelineController>;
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
  let rootElement: Element | undefined;
  useControllerAttach(props.controller, { focus: (target) => focusRow(rootElement, target) });
  const items = (): readonly TimelineItem[] => props.items ?? NO_ITEMS;
  const rows = (
    <For each={items()}>
      {(item, index) => timelineRow(handle as unknown as PartHandle, item, index())}
    </For>
  );
  return usePart(handle as never, "root", () => ({
    ...(props.feed === true ? { role: "feed" } : {}),
    ...(props.busy === undefined ? {} : { "aria-busy": props.busy ? "true" : "false" }),
    ...hostProps(props as unknown as Record<string, unknown>, TIMELINE_OWNED),
    ref: (element: Element) => {
      rootElement = element;
    },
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
