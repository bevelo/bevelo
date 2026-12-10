// Compatibility type names for this entry.

import type { PrimitiveComboboxReason } from "@bevelo/core";
import { comboboxPrimitive } from "@bevelo/core";
import type { PrimitiveComboboxState, PrimitiveComboboxApi, PrimitiveComboboxOptions } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { ComboboxChip, ComboboxClear, ComboboxContent, ComboboxCreate, ComboboxItemIcon, ComboboxItemIndicator, ComboboxItem, ComboboxValue } from "../combobox";
import type { ListItem } from "./list-types";

export type { ListItem, ListAnnouncement, ListData, ListFilter, ListGroup, ListHighlightDetails, ListSeparator, MatchSegment } from "./list-types";

export type ComboboxArrowState = PrimitiveComboboxState;
export type ComboboxChangeOptions = { readonly reason?: string | undefined; readonly event?: Event | undefined };
export type ComboboxChipProps = ComponentProps<typeof ComboboxChip>;
export type ComboboxChipState = PrimitiveComboboxState;
export type ComboboxChipsOverflowState = PrimitiveComboboxState;
export type ComboboxClearProps = ComponentProps<typeof ComboboxClear>;
export type ComboboxClearState = PrimitiveComboboxState;
export type ComboboxContentProps = ComponentProps<typeof ComboboxContent>;
export type ComboboxContentState = PrimitiveComboboxState;
export type ComboboxController = Controller<PrimitiveComboboxApi>;
export type ComboboxCreateProps = ComponentProps<typeof ComboboxCreate>;
export type ComboboxCreateState = PrimitiveComboboxState;
export type ComboboxDismissReason = PrimitiveComboboxReason;
export type ComboboxEmptyState = PrimitiveComboboxState;
export type ComboboxInputState = PrimitiveComboboxState;
export type ComboboxItemIconProps = ComponentProps<typeof ComboboxItemIcon>;
export type ComboboxItemIconState = PrimitiveComboboxState;
export type ComboboxItemIndicatorProps = ComponentProps<typeof ComboboxItemIndicator>;
export type ComboboxItemIndicatorState = PrimitiveComboboxState;
export type ComboboxItemProps = ComponentProps<typeof ComboboxItem>;
export type ComboboxItemState = PrimitiveComboboxState;
export type ComboboxItemTextState = PrimitiveComboboxState;
export type ComboboxOpenChangeReason = PrimitiveComboboxReason;
export type ComboboxOptions = PrimitiveComboboxOptions;
export type ComboboxPrimitive = typeof comboboxPrimitive;
export type ComboboxQueryChangeReason = PrimitiveComboboxReason;
export type ComboboxSelectAllState = PrimitiveComboboxState;
export type ComboboxSharedOptions = PrimitiveComboboxOptions;
export type ComboboxStatusState = PrimitiveComboboxState;
export type ComboboxTriggerState = PrimitiveComboboxState;
export type ComboboxValueData = ListItem;
export type ComboboxValueChangeReason = PrimitiveComboboxReason;
export type ComboboxValueProps = ComponentProps<typeof ComboboxValue>;
export type ComboboxValueState = PrimitiveComboboxState;
