/**
 * @stable
 */
import { popover } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

/**
 * `children` is React content: it is portalled into the panel's content slot, which
 * exists even while the panel is closed, so the content keeps its React state
 * across open/close. A Child[] tree is still converted and renders after the slot.
 */
export const Popover = createReactComponent(popover);

/** Props for `Popover`. */
export type PopoverProps = PropsOfComponent<typeof Popover>;
