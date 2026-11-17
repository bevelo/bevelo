/**
 * @stable
 *
 * `element: "direct"` because a progress bar is placed inside a compact row (a
 * header, a file list) where the container would add a block-level node; the
 * component has no interaction of its own.
 *
 * The composition surface — `ProgressRoot` and one component per part — is
 * generated next door in ./progress-parts: the parts are a fact about the
 * component, so hand-listing them would be a chance to mistype one.
 */
import { progress } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Progress = createReactComponent(progress, { element: "direct" });

/** Props for `Progress`. */
export type ProgressProps = PropsOfComponent<typeof Progress>;

export {
  ProgressBar,
  ProgressLabel,
  ProgressRoot,
  ProgressTrack,
  ProgressValue,
} from "./progress-parts";
export type { ProgressRootProps } from "./progress-parts";
