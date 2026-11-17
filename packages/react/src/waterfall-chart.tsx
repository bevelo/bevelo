/**
 * @stable
 */
import { waterfallChart } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const WaterfallChart = createReactComponent(waterfallChart);

/** Props for `WaterfallChart`. */
export type WaterfallChartProps = PropsOfComponent<typeof WaterfallChart>;

export {
  WaterfallChartAxis,
  WaterfallChartBar,
  WaterfallChartCell,
  WaterfallChartColumnHeader,
  WaterfallChartEmpty,
  WaterfallChartHeaderRow,
  WaterfallChartIndicator,
  WaterfallChartLabel,
  WaterfallChartMark,
  WaterfallChartRow,
  WaterfallChartRowHeader,
  WaterfallChartTick,
} from "./waterfall-chart-parts";
export type { WaterfallChartRootProps } from "./waterfall-chart-parts";
