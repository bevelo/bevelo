// Compatibility type names for this entry.

import type { ListboxChangeReason } from "@bevelo/core";
import { listboxPrimitive } from "@bevelo/core";
import type { PrimitiveListboxApi, PrimitiveListboxState, PrimitiveListboxOptions } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { ListboxItemIcon, ListboxItemIndicator, ListboxItem } from "../listbox";

export type { ListGroup, ListHighlightDetails, ListItem, ListSeparator } from "./list-types";

export type ListboxChangeOptions = { readonly reason?: string | undefined; readonly event?: Event | undefined };
export type ListboxController = Controller<PrimitiveListboxApi>;
export type ListboxItemIconProps = ComponentProps<typeof ListboxItemIcon>;
export type ListboxItemIconState = PrimitiveListboxState;
export type ListboxItemIndicatorProps = ComponentProps<typeof ListboxItemIndicator>;
export type ListboxItemIndicatorState = PrimitiveListboxState;
export type ListboxItemProps = ComponentProps<typeof ListboxItem>;
export type ListboxItemState = PrimitiveListboxState;
export type ListboxOptions = PrimitiveListboxOptions;
export type ListboxPrimitive = typeof listboxPrimitive;
export type ListboxSharedOptions = PrimitiveListboxOptions;
export type ListboxState = PrimitiveListboxState;
export type ListboxValue = string | readonly string[];
export type ListboxValueChangeReason = ListboxChangeReason;
