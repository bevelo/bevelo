/**
 * @stable
 */
import { datePicker } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const DatePicker = createReactComponent(datePicker);

/** Props for `DatePicker`. */
export type DatePickerProps = PropsOfComponent<typeof DatePicker>;

export { DatePickerRoot, DatePickerPreset, DatePickerClear, DatePickerHint } from "./date-picker-parts";
export type { DatePickerRootProps } from "./date-picker-parts";
