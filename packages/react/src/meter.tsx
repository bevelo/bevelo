/**
 * @stable
 */
import { meter } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Meter = createReactComponent(meter);

/** Props for `Meter`. */
export type MeterProps = PropsOfComponent<typeof Meter>;
