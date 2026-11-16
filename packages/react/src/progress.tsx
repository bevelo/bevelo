/**
 * @stable
 */
import { progress } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Progress = createReactComponent(progress);

/** Props for `Progress`. */
export type ProgressProps = PropsOfComponent<typeof Progress>;
