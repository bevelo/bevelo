/**
 * @stable
 */
import { scrollArea } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const ScrollArea = createReactComponent(scrollArea);

/** Props for `ScrollArea`. */
export type ScrollAreaProps = PropsOfComponent<typeof ScrollArea>;

export {
  ScrollAreaContent,
  ScrollAreaCorner,
} from "./scroll-area-parts";
export type { ScrollAreaRootProps } from "./scroll-area-parts";
