// A sidebar: a collapsible navigation shell.
//
// `children` is React content, portalled into the nav landmark's content slot.
// `ref` hands a host the instance's api - `open()`, `close()`, `toggle()`,
// `isOpen()` - because the control that toggles the shell lives in a header the
// shell does not render. `onOpenChange` is the schema's own name.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { sidebar } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Sidebar = createReactComponent(sidebar, { channels: true });

/** Props for `Sidebar`. */
export type SidebarProps = PropsOfComponent<typeof Sidebar>;
export { SidebarRoot, SidebarSurface, SidebarNav } from "./sidebar-parts";
export type { SidebarRootProps } from "./sidebar-parts";
