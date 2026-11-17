// Steps: where the user is in a sequence.
//
// The sequence is data (`items`, `current`), because older/current/upcoming are
// derived from the position rather than stored beside it. A step is a button
// only while `onSelect` is passed, which is the one event the component emits.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { steps } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Steps = createReactComponent(steps, { channels: true });

/** Props for `Steps`. */
export type StepsProps = PropsOfComponent<typeof Steps>;

export {
  StepsDescription,
  StepsIndicator,
  StepsLabel,
  StepsLabels,
  StepsStep,
} from "./steps-parts";
export type { StepsRootProps } from "./steps-parts";
