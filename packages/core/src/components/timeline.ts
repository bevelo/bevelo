// A timeline: an ordered list of events, presentational by design.
//
// It owns no interaction and no clock. A time is text plus an optional ISO
// datetime for machines, and a status is both a data attribute for the
// stylesheet and a word in the item's content: colour alone would leave the
// state invisible to anyone who cannot see it.
//
// @stable — follows semver.

import { defineComponent, prop } from "../component";
import type { Child } from "../render";

export type TimelineStatus = "complete" | "active" | "pending" | "error";
export type TimelineOrientation = "vertical" | "horizontal";

/** One event on the timeline. */
export interface TimelineItem {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  /** A display string; when it is ISO 8601 it also becomes the datetime value. */
  readonly time?: string | undefined;
  readonly status?: TimelineStatus | undefined;
  /** Decorative content in the item's icon slot. */
  readonly icon?: readonly Child[] | undefined;
}

// ISO 8601 forms the <time> element understands: a calendar date, a local or
// zoned date-time, and a time of day. Anything else stays display text.
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/u;
const TIME_OF_DAY = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/u;

/** Whether a timeline time can be written to datetime as well as shown. */
export function isISOTime(value: string): boolean {
  const text = value.trim();
  if (DATE.test(text) || DATE_TIME.test(text)) {
    // A shape test alone accepts 2024-13-45; Date.parse is the calendar check.
    return !Number.isNaN(Date.parse(text));
  }
  const time = TIME_OF_DAY.exec(text);
  if (!time) {
    return false;
  }
  // A time of day has no date for Date.parse to check, so the ranges are.
  const hours = Number(time[1]);
  const minutes = Number(time[2]);
  const seconds = time[3] === undefined ? 0 : Number(time[3]);
  return hours < 24 && minutes < 60 && seconds < 60;
}

export const timeline = defineComponent({
  name: "timeline",
  props: {
    items: prop.list<TimelineItem>([]),
    orientation: prop.choice(["vertical", "horizontal"], "vertical"),
    label: prop.text("Timeline"),
  },
  setup({ props }) {
    return {
      api: {
        get count(): number {
          return props.peek().items.length;
        },
      },
      view() {
        const p = props();
        return {
          tag: "ol",
          attrs: {
            "aria-label": p.label === "" ? undefined : p.label,
            "data-orientation": p.orientation,
            "data-part": "timeline",
            "data-slot": "timeline",
          },
          children: p.items.map((item, index) => {
            const status = item.status ?? "pending";
            const last = index === p.items.length - 1;
            const children: Child[] = [];

            // The marker is the item's icon position. It is always there as a
            // real element now, even without a host icon: the dot is part of the
            // timeline's structure, and the reference paints both the ring and a
            // supplied icon through this part.
            children.push({
              tag: "span",
              attrs: {
                "data-part": "icon",
                "data-slot": "timeline-marker",
                "aria-hidden": "true",
                "data-status": status,
              },
              children: item.icon === undefined ? [] : [...item.icon],
            });

            // The rail between this marker and the next. Decoration, hidden from
            // assistive technology; the list's order is the content.
            children.push({
              tag: "span",
              attrs: {
                "data-part": "connector",
                "data-slot": "timeline-connector",
                "aria-hidden": "true",
                "data-status": status,
              },
            });

            children.push({
              tag: "span",
              attrs: { "data-part": "title", "data-slot": "timeline-title" },
              children: [item.title],
            });

            // The status as a word, not just a colour: the item must be
            // readable when the stylesheet is not.
            children.push({
              tag: "span",
              attrs: { "data-part": "status" },
              children: [status],
            });

            if (item.description !== undefined) {
              children.push({
                tag: "span",
                attrs: { "data-part": "description", "data-slot": "timeline-description" },
                children: [item.description],
              });
            }

            if (item.time !== undefined) {
              children.push({
                tag: "time",
                attrs: {
                  "data-part": "time",
                  "data-slot": "timeline-time",
                  datetime: isISOTime(item.time) ? item.time : undefined,
                },
                children: [item.time],
              });
            }

            return {
              tag: "li",
              key: item.id,
              attrs: {
                "data-part": "item",
                "data-slot": "timeline-item",
                "data-id": item.id,
                "data-status": status,
                // A stylesheet hides the last item's connector; the attribute
                // saves it from having to assume the connector is a child.
                "data-last": last ? "" : undefined,
              },
              children,
            };
          }),
        };
      },
    };
  },
});