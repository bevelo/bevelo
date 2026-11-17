/**
 * @stable
 */
import { navigationMenu } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const NavigationMenu = createReactComponent(navigationMenu);

/** Props for `NavigationMenu`. */
export type NavigationMenuProps = PropsOfComponent<typeof NavigationMenu>;

export { NavigationMenuRoot, NavigationMenuViewport, NavigationMenuIndicator, NavigationMenuItem } from "./navigation-menu-parts";
export type { NavigationMenuRootProps } from "./navigation-menu-parts";
