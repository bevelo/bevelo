/**
 * @stable
 */
import { tooltip } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `children` is React content: it is portalled into the bubble's content slot, so a
 * tooltip can hold a kit component or markup rather than one short label. The
 * description channel still works: `label` is the text-only form, and a Child[]
 * passed as `children` is converted and rendered after the slot.
 */
export const Tooltip = createReactComponent(tooltip);

/** Props for `Tooltip`. */
export type TooltipProps = PropsOfComponent<typeof Tooltip>;
