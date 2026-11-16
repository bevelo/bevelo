/**
 * @stable
 */
import { drawer } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Drawer = createReactComponent(drawer);

/** Props for `Drawer`. */
export type DrawerProps = PropsOfComponent<typeof Drawer>;
