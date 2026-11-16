/**
 * @stable
 */
import { calendar } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Calendar = createReactComponent(calendar);

/** Props for `Calendar`. */
export type CalendarProps = PropsOfComponent<typeof Calendar>;
