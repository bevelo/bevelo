/**
 * @stable
 *
 * `element: "direct"` because a meter is placed beside the number it qualifies, where the container would
 * add a block-level node between them; the component has no interaction of its own.
 */
import { meter } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Meter = createReactComponent(meter, { element: "direct" });

/** Props for `Meter`. */
export type MeterProps = PropsOfComponent<typeof Meter>;

export {
  MeterBar,
  MeterLabel,
  MeterTrack,
} from "./meter-parts";
export type { MeterRootProps } from "./meter-parts";
