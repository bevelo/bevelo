/**
 * @stable
 */
import { timeInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const TimeInput = createReactComponent(timeInput);

/** Props for `TimeInput`. */
export type TimeInputProps = PropsOfComponent<typeof TimeInput>;
export { TimeInputRoot, TimeInputInputSegment, TimeInputInput } from "./time-input-parts";
export type { TimeInputRootProps } from "./time-input-parts";
