// Compatibility type names for this entry.

import { waterfallPrimitive } from "@bevelo/core";
import type {
  PrimitiveWaterfallApi,
  PrimitiveWaterfallOptions,
  PrimitiveWaterfallState,
} from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type {
  WaterfallApi,
  WaterfallAxis,
  WaterfallDataItem,
  WaterfallRow,
  WaterfallTick,
} from "../waterfall";
import type { ListHighlightDetails } from "./list-types";

export type { ListHighlightDetails };

export type NumberFormat =
  | Intl.NumberFormatOptions
  | ((value: number) => string);

export interface WaterfallBarLabelDetails {
  readonly start: string;
  readonly duration: string;
}

export interface WaterfallDataRow {
  readonly item: WaterfallDataItem;
  readonly parent: string | null;
  readonly level: number;
  readonly index: number;
}

export type WaterfallChangeOptions<Reason extends string = string> = {
  readonly reason?: Reason | undefined;
  readonly event?: Event | undefined;
};
export type WaterfallValueChangeReason = "item-press" | "imperative";
export type WaterfallController = Controller<WaterfallApi>;
export type WaterfallOptions = PrimitiveWaterfallOptions;
export type WaterfallPrimitive = typeof waterfallPrimitive;
export type WaterfallState = PrimitiveWaterfallState;
export type WaterfallAxisProps = ComponentProps<typeof WaterfallAxis>;
export type WaterfallAxisState = PrimitiveWaterfallState;
export type WaterfallRowPartProps = ComponentProps<typeof WaterfallRow>;
export type WaterfallRowProps = ComponentProps<typeof WaterfallRow>;
export type WaterfallRowState = PrimitiveWaterfallState;
export type WaterfallTimeProps = ComponentProps<typeof WaterfallTick>;
export type WaterfallTimeState = PrimitiveWaterfallState;

export type { PrimitiveWaterfallApi };
