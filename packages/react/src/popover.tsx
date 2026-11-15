import { popover } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Popover = createReactComponent(popover);

/** Props for `Popover`. */
export type PopoverProps = PropsOfComponent<typeof Popover>;
