import { tooltip } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Tooltip = createReactComponent(tooltip);

/** Props for `Tooltip`. */
export type TooltipProps = PropsOfComponent<typeof Tooltip>;
