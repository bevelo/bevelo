/**
 * @stable
 *
 * `element: "direct"` because a progress bar is placed inside a compact row (a header, a file list) where
 * the container would add a block-level node; the component has no interaction of
 * its own.
 */
import { progress } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Progress = createReactComponent(progress, { element: "direct" });

/** Props for `Progress`. */
export type ProgressProps = PropsOfComponent<typeof Progress>;
