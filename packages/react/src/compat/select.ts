// Compatibility type names for this entry.

import type { SelectChangeReason } from "@bevelo/core";
import { selectPrimitive } from "@bevelo/core";
import type { PrimitiveSelectState, PrimitiveSelectApi, PrimitiveSelectOptions } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { SelectClear, SelectContent, SelectItemIcon, SelectItemIndicator, SelectItem, SelectTrigger, SelectValue } from "../select";
import type { ListItem } from "./list-types";

export type { ListAnnouncement, ListFilter, ListGroup, ListHighlightDetails, ListItem, ListSeparator, MatchSegment } from "./list-types";

export type SelectArrowState = PrimitiveSelectState;
export type SelectChangeOptions = { readonly reason?: string | undefined; readonly event?: Event | undefined };
export type SelectClearProps = ComponentProps<typeof SelectClear>;
export type SelectClearState = PrimitiveSelectState;
export type SelectContentProps = ComponentProps<typeof SelectContent>;
export type SelectContentState = PrimitiveSelectState;
export type SelectController = Controller<PrimitiveSelectApi>;
export type SelectDismissReason = SelectChangeReason;
export type SelectEmptyState = PrimitiveSelectState;
export type SelectInputState = PrimitiveSelectState;
export type SelectItemIconProps = ComponentProps<typeof SelectItemIcon>;
export type SelectItemIconState = PrimitiveSelectState;
export type SelectItemIndicatorProps = ComponentProps<typeof SelectItemIndicator>;
export type SelectItemIndicatorState = PrimitiveSelectState;
export type SelectItemProps = ComponentProps<typeof SelectItem>;
export type SelectItemState = PrimitiveSelectState;
export type SelectItemTextState = PrimitiveSelectState;
export type SelectOpenChangeReason = SelectChangeReason;
export type SelectOptions = PrimitiveSelectOptions;
export type SelectPrimitive = typeof selectPrimitive;
export type SelectQueryChangeReason = SelectChangeReason;
export type SelectSelectAllState = PrimitiveSelectState;
export type SelectSharedOptions = PrimitiveSelectOptions;
export type SelectStatusState = PrimitiveSelectState;
export type SelectTriggerProps = ComponentProps<typeof SelectTrigger>;
export type SelectTriggerState = PrimitiveSelectState;
export type SelectValueData = ListItem;
export type SelectValueChangeReason = SelectChangeReason;
export type SelectValueProps = ComponentProps<typeof SelectValue>;
export type SelectValueState = PrimitiveSelectState;
