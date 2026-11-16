/**
 * @stable
 */
import { mentionMenu } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const MentionMenu = createReactComponent(mentionMenu);

/** Props for `MentionMenu`. */
export type MentionMenuProps = PropsOfComponent<typeof MentionMenu>;
