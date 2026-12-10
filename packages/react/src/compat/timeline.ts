// Compatibility type names for this entry.

import { timelinePrimitive } from "@bevelo/core";
import type {
  PrimitiveTimelineApi,
  PrimitiveTimelineOptions,
  PrimitiveTimelineState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type {
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "../timeline";

export type TimelineApi = PrimitiveTimelineApi;
export type TimelineOptions = PrimitiveTimelineOptions;
export type TimelinePrimitive = typeof timelinePrimitive;
export type TimelineState = PrimitiveTimelineState;
export type TimelineOrientation = "horizontal" | "vertical";
export type TimelineConnectorState = PrimitiveTimelineState;
export type TimelineDescriptionState = PrimitiveTimelineState;
export type TimelineItemProps = ComponentProps<typeof TimelineItem>;
export type TimelineItemState = PrimitiveTimelineState;
export type TimelineMarkerState = PrimitiveTimelineState;
export type TimelineTimeState = PrimitiveTimelineState;
export type TimelineTitleState = PrimitiveTimelineState;
export type TimelineConnectorProps = ComponentProps<typeof TimelineConnector>;
export type TimelineDescriptionProps = ComponentProps<typeof TimelineDescription>;
export type TimelineMarkerProps = ComponentProps<typeof TimelineMarker>;
export type TimelineTimeProps = ComponentProps<typeof TimelineTime>;
export type TimelineTitleProps = ComponentProps<typeof TimelineTitle>;
