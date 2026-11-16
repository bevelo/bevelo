/**
 * @stable
 */
import { triggerMenu } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const TriggerMenu = createReactComponent(triggerMenu);

/** Props for `TriggerMenu`. */
export type TriggerMenuProps = PropsOfComponent<typeof TriggerMenu>;
