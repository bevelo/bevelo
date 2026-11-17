/**
 * @stable
 */
import { waterfall } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Waterfall = createReactComponent(waterfall);

/** Props for `Waterfall`. */
export type WaterfallProps = PropsOfComponent<typeof Waterfall>;

export {
  WaterfallContainer,
  WaterfallItem,
  WaterfallSpacer,
} from "./waterfall-parts";
export type { WaterfallRootProps } from "./waterfall-parts";
