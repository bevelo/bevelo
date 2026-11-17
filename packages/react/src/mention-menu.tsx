/**
 * @stable
 */
import { mentionMenu } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const MentionMenu = createReactComponent(mentionMenu);

/** Props for `MentionMenu`. */
export type MentionMenuProps = PropsOfComponent<typeof MentionMenu>;

export { MentionMenuRoot, MentionMenuItem, MentionMenuIcon, MentionMenuLabel, MentionMenuHint, MentionMenuSeparator, MentionMenuGroup, MentionMenuGroupLabel, MentionMenuEmpty, MentionMenuStatus, MentionMenuPanel, MentionMenuList, MentionMenuInput } from "./mention-menu-parts";
export type { MentionMenuRootProps } from "./mention-menu-parts";
