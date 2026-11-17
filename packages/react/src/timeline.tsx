/**
 * @stable
 *
 * `element: "direct"` because a timeline is a presentational list placed inside a
 * page or a panel, where a container would add a block-level node the caller did
 * not ask for. It owns no interaction and no clock — its own header says so —
 * which is the condition the option requires.
 */
import { timeline } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Timeline = createReactComponent(timeline, { element: "direct" });

/** Props for `Timeline`. */
export type TimelineProps = PropsOfComponent<typeof Timeline>;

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
