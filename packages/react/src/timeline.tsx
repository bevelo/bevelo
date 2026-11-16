/**
 * @stable
 */
import { timeline } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Timeline = createReactComponent(timeline);

/** Props for `Timeline`. */
export type TimelineProps = PropsOfComponent<typeof Timeline>;
