/**
 * @stable
 */
import { toolbar } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Toolbar = createReactComponent(toolbar);

/** Props for `Toolbar`. */
export type ToolbarProps = PropsOfComponent<typeof Toolbar>;

export {
  ToolbarButton,
  ToolbarGroup,
  ToolbarInput,
  ToolbarLink,
  ToolbarSeparator,
} from "./toolbar-parts";
export type { ToolbarRootProps } from "./toolbar-parts";
