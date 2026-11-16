/**
 * @stable
 */
import { menubar } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Menubar = createReactComponent(menubar);

/** Props for `Menubar`. */
export type MenubarProps = PropsOfComponent<typeof Menubar>;
