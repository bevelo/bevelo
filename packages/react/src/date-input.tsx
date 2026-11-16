/**
 * @stable
 */
import { dateInput } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const DateInput = createReactComponent(dateInput);

/** Props for `DateInput`. */
export type DateInputProps = PropsOfComponent<typeof DateInput>;
