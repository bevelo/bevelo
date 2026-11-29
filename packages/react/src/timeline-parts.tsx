// The composition surface for `Timeline`: a root that publishes the instance and
// one component per part the primitive describes. A host that wants the kit's
// whole element uses `Timeline` from its wrapper; this file is for the host that
// places the pieces itself.
//
// Every repeated part is addressed by the event's position (`index`). The
// component's own text — the title, the status word, the time — is the host's
// child here, because a slot carries attributes and not content.
//
// @experimental — the composition surface follows the component; it becomes
// @stable when the component does.

import { timelinePrimitive } from "@ui-kit/core";
import type { ReactNode } from "react";
import { createParts } from "./headless";

/** Props for the composition root: the whole component's props, plus children. */
export interface TimelineRootProps {
  readonly [prop: string]: unknown;
  readonly children?: ReactNode;
}

const parts = createParts(timelinePrimitive, {
  timeline: {},
  icon: {},
  connector: {},
  title: {},
  status: {},
  description: {},
  time: {},
  item: {},
});

/**
 * The composition root: it creates the instance and renders the element the
 * primitive describes as its root, with the host's children inside it.
 */
export const TimelineRoot = Object.assign(parts.Root, { displayName: "TimelineRoot" });

/** The `timeline` part: the surface itself, for a host placing its own list. */
export const TimelineSurface = parts.Timeline;

/** The `icon` part: the marker's decorative slot, addressed by position. */
export const TimelineIcon = parts.Icon;

/** The `connector` part: the rail between markers, addressed by position. */
export const TimelineConnector = parts.Connector;

/** The `title` part: the event's title, addressed by position. */
export const TimelineTitle = parts.Title;

/** The `status` part: the status word, addressed by position. */
export const TimelineStatus = parts.Status;

/** The `description` part: the optional detail line, addressed by position. */
export const TimelineDescription = parts.Description;

/** The `time` part: the event's time, addressed by position. */
export const TimelineTime = parts.Time;

/** The `item` part: one event's `<li>`, addressed by position. */
export const TimelineItem = parts.Item;
