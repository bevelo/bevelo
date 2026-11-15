import { avatar } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Avatar = createReactComponent(avatar);

/** Props for `Avatar`. */
export type AvatarProps = PropsOfComponent<typeof Avatar>;
