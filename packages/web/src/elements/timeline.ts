// <bevelo-timeline> — strict custom element: one item per entry with an icon, a
// connector, title, status, description and time.
//
// Light-DOM children with `slot="title-<id>"` replace that event's title. The
// `feed` and `busy` properties mark a growing stream (`role="feed"`,
// `aria-busy`), and `api.focus(row)` moves focus to an event by position or id.
//
// @stable — follows semver.

import { timelinePrimitive } from "@bevelo/core/primitives/timeline";
import type { TimelineItem } from "@bevelo/core";
import { asChildren, defineStrictElement } from "../strict/element";
import { withMethods } from "../strict/extend-api";
import type { WithApi } from "../strict/extend-api";

/** `<bevelo-timeline>`'s controller methods. */
export interface TimelineElementMethods {
  /** Focuses an event by position, or by its item `id`. */
  focus(target: number | string): void;
}

function focusRow(root: Element, target: number | string): void {
  const rows = [...root.querySelectorAll<HTMLElement>('[data-slot="timeline-item"]')];
  const row =
    typeof target === "number"
      ? rows[target]
      : rows.find((el) => el.dataset["id"] === target || el.dataset["value"] === target);
  if (row === undefined) return;
  row.setAttribute("tabindex", "-1");
  row.focus();
}

const TimelineElement = defineStrictElement(timelinePrimitive, {
  tag: "bevelo-timeline",
  events: {},
  properties: ["feed", "busy"],
  compose: ({ part, slotted, host, options }) => {
    const items = (options.items ?? []) as readonly TimelineItem[];
    const rows = items.map((item, index) => {
      const address = { index };
      const title = slotted("title-" + item.id);
      return part(
        "item",
        [
          part("icon", asChildren(item.icon), {}, address),
          part("connector", [], {}, address),
          part("title", title.length > 0 ? title : [item.title], {}, address),
          part("status", [item.status ?? "pending"], {}, address),
          part("description", asChildren(item.description), {}, address),
          part("time", asChildren(item.time), {}, address),
        ],
        { key: item.id },
        address,
      );
    });
    const flags = host as { feed?: unknown; busy?: unknown } | undefined;
    return [
      part("root", rows, {
        ...(flags?.feed === true ? { role: "feed" } : {}),
        ...(typeof flags?.busy === "boolean" ? { "aria-busy": flags.busy ? "true" : "false" } : {}),
      }),
    ];
  },
  extendApi: (api: object, host) =>
    withMethods(api, { focus: (target: number | string): void => focusRow(host, target) } satisfies TimelineElementMethods),
});

/** The element: the timeline with `feed`, `busy` and the `focus` controller. */
export const UiTimelineElement = TimelineElement as WithApi<typeof TimelineElement, TimelineElementMethods>;

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-timeline": InstanceType<typeof UiTimelineElement> & {
      feed: boolean | undefined;
      busy: boolean | undefined;
    };
  }
}
