import { tabs } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Tabs = createReactComponent(tabs);

/** Props for `Tabs`. */
export type TabsProps = PropsOfComponent<typeof Tabs>;
