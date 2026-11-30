// The timeline primitive: an ordered list of events, each with a status.
//
// It owns no interaction and no clock: every time and status arrives from the
// host. What it adds is the contract each element carries — the status as both a
// `data-status` hook and a word (the word is the wrapper's child, since a slot
// carries no content), the ISO check that decides whether a display string also
// becomes a machine-readable `datetime`, and the `data-last` flag a stylesheet
// uses to hide the trailing rail.
//
// Parts are addressed by the item's position. `isISOTime` is the view-based
// component's, imported so the accepted forms cannot drift.

//
// @experimental — the shape may change in any minor release; it becomes @stable
// when a component ships on it.
import { definePrimitive } from "../primitive";
import type { PartAddress } from "../primitive";
import type { AttrValue } from "../description";
import { isISOTime } from "./timeline-logic";
import type { TimelineItem, TimelineOrientation, TimelineStatus } from "./timeline-logic";

export type PrimitiveTimelineOptions = {
  items?: readonly TimelineItem[];
  orientation?: TimelineOrientation;
  /** The list's accessible name. An empty name removes the aria-label. */
  label?: string;
};

export type PrimitiveTimelineState = {
  items: readonly TimelineItem[];
  orientation: TimelineOrientation;
  count: number;
};

export type PrimitiveTimelineApi = {
  /** How many events the list holds. */
  readonly count: number;
};

const NO_ITEMS: readonly TimelineItem[] = [];

function itemsOf(options: PrimitiveTimelineOptions): readonly TimelineItem[] {
  return options.items ?? NO_ITEMS;
}

function positionOf(address: PartAddress): number {
  return address.index ?? 0;
}

function itemAt(
  options: PrimitiveTimelineOptions,
  address: PartAddress,
): TimelineItem | undefined {
  return itemsOf(options)[positionOf(address)];
}

function statusOf(item: TimelineItem | undefined): TimelineStatus {
  return item?.status ?? "pending";
}

export const timelinePrimitive = definePrimitive<
  PrimitiveTimelineOptions,
  PrimitiveTimelineState,
  PrimitiveTimelineApi
>({
  name: "timeline",
  defaults: { items: NO_ITEMS, orientation: "vertical", label: "Timeline" },
  options: {
    items: "list",
    orientation: "string",
    label: "string",
  },
  state: (options) => ({
    items: itemsOf(options),
    orientation: options.orientation ?? "vertical",
    count: itemsOf(options).length,
  }),
  sync: (options) => ({
    items: itemsOf(options),
    orientation: options.orientation ?? "vertical",
    count: itemsOf(options).length,
  }),
  api: ({ options }) => ({
    get count() {
      return itemsOf(options()).length;
    },
  }),
  slots: (_state, options) => {
    const orientation = options.orientation ?? "vertical";
    const label = options.label ?? "Timeline";
    const surfaceState = (): Record<string, unknown> => ({
      count: itemsOf(options).length,
      orientation,
      label,
    });
    const surfaceAttrs = (): Record<string, AttrValue> => ({
      "aria-label": label === "" ? undefined : label,
      "data-orientation": orientation,
      "data-part": "timeline",
      "data-slot": "timeline",
    });
    return {
      root: {
        tag: "ol",
        selects: (_current, currentOptions) => [
          itemsOf(currentOptions).length,
          currentOptions.orientation,
          currentOptions.label,
        ],
        state: surfaceState,
        attrs: surfaceAttrs,
      },
      // The root also answers to its own part name: the view-based component
      // marked the element `data-part="timeline"`, and the generated composition
      // surface publishes `TimelineSurface` for it, so the name has to keep
      // resolving. It is the same element as `root`, described once.
      timeline: {
        tag: "ol",
        state: surfaceState,
        attrs: surfaceAttrs,
      },
      item: {
        tag: "li",
        selects: (_current, currentOptions, address) => [
          itemAt(currentOptions, address),
          positionOf(address) === itemsOf(currentOptions).length - 1,
        ],
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => {
          const item = itemAt(current, address);
          const position = positionOf(address);
          return {
            item,
            position,
            status: statusOf(item),
            last: position === itemsOf(current).length - 1,
          };
        },
        attrs: (_current, current, address) => {
          const item = itemAt(current, address);
          const position = positionOf(address);
          return {
            "data-part": "item",
            "data-slot": "timeline-item",
            "data-id": item?.id,
            "data-status": statusOf(item),
            // A stylesheet hides the last item's connector; the attribute saves
            // it from having to assume the connector is a child.
            "data-last": position === itemsOf(current).length - 1 ? "" : undefined,
          };
        },
      },
      icon: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => ({
          icon: itemAt(current, address)?.icon,
          status: statusOf(itemAt(current, address)),
        }),
        attrs: (_current, current, address) => ({
          "data-part": "icon",
          "data-slot": "timeline-marker",
          "aria-hidden": "true",
          "data-status": statusOf(itemAt(current, address)),
        }),
      },
      connector: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => ({
          status: statusOf(itemAt(current, address)),
        }),
        attrs: (_current, current, address) => ({
          "data-part": "connector",
          "data-slot": "timeline-connector",
          "aria-hidden": "true",
          "data-status": statusOf(itemAt(current, address)),
        }),
      },
      title: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => ({ title: itemAt(current, address)?.title }),
        attrs: () => ({ "data-part": "title", "data-slot": "timeline-title" }),
      },
      status: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address) !== undefined,
        state: (_current, current, address) => ({
          status: statusOf(itemAt(current, address)),
        }),
        attrs: () => ({ "data-part": "status" }),
      },
      description: {
        tag: "span",
        when: (_current, current, address) => itemAt(current, address)?.description !== undefined,
        state: (_current, current, address) => ({
          description: itemAt(current, address)?.description,
        }),
        attrs: () => ({
          "data-part": "description",
          "data-slot": "timeline-description",
        }),
      },
      time: {
        tag: "time",
        when: (_current, current, address) => itemAt(current, address)?.time !== undefined,
        state: (_current, current, address) => {
          const time = itemAt(current, address)?.time;
          return {
            time,
            datetime: time !== undefined && isISOTime(time) ? time : undefined,
          };
        },
        attrs: (_current, current, address) => {
          const time = itemAt(current, address)?.time;
          return {
            "data-part": "time",
            "data-slot": "timeline-time",
            datetime: time !== undefined && isISOTime(time) ? time : undefined,
          };
        },
      },
    };
  },
});
