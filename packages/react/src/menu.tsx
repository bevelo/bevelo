/**
 * @stable
 */
import { menu } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Menu = createReactComponent(menu);

/** Props for `Menu`. */
export type MenuProps = PropsOfComponent<typeof Menu>;
export { MenuRoot, MenuItem, MenuIndicator, MenuIcon, MenuArrow, MenuLabel } from "./menu-parts";
export type { MenuRootProps } from "./menu-parts";
