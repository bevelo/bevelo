// Compatibility type names for this entry.

import type { PrimitiveMenuOpenReason, PrimitiveMenuCloseReason } from "@bevelo/core";
import { menuPrimitive } from "@bevelo/core";
import type { PrimitiveMenuApi, PrimitiveMenuState, PrimitiveMenuOptions, ChangeDetails } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { MenuItemIcon, MenuItemIndicator } from "../menu";
import type { ListData, ListItem } from "./list-types";

export type { ListData, ListItem } from "./list-types";

export type MenuApi = PrimitiveMenuApi;
export type MenuArrowState = PrimitiveMenuState;
export type MenuCheckboxItemState = PrimitiveMenuState;
export type MenuActionDetails = ChangeDetails<string>;
export type MenuCheckedChangeDetails = ChangeDetails<string>;
export type MenuCheckedChangeReason = PrimitiveMenuOpenReason | PrimitiveMenuCloseReason;
export type MenuContentState = PrimitiveMenuState;
export type MenuContextTriggerState = PrimitiveMenuState;
export type MenuData = ListData;
export type MenuDataItem = ListItem;
export type MenuDismissReason = PrimitiveMenuOpenReason | PrimitiveMenuCloseReason;
export type MenuFinalFocus =
  | "trigger"
  | "none"
  | (string & {})
  | HTMLElement
  | (() => HTMLElement | null | undefined);
export type MenuItemIconProps = ComponentProps<typeof MenuItemIcon>;
export type MenuItemIconState = PrimitiveMenuState;
export type MenuItemIndicatorProps = ComponentProps<typeof MenuItemIndicator>;
export type MenuItemIndicatorState = PrimitiveMenuState;
export type MenuOpenChangeReason = PrimitiveMenuOpenReason | PrimitiveMenuCloseReason;
export type MenuOpenOptions = { readonly reason?: string | undefined; readonly event?: Event | undefined };
export type MenuOptions = PrimitiveMenuOptions;
export type MenuPayloadChangeReason = PrimitiveMenuOpenReason | PrimitiveMenuCloseReason;
export type MenuPrimitive = typeof menuPrimitive;
export type MenuRadioGroupState = PrimitiveMenuState;
export type MenuRadioItemState = PrimitiveMenuState;
export type MenuTriggerState = PrimitiveMenuState;
export type MenuValueChangeDetails = ChangeDetails<string>;
export type MenuValueChangeReason = PrimitiveMenuOpenReason | PrimitiveMenuCloseReason;
