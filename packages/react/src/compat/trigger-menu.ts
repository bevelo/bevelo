export type TriggerMenuReason =
  | "trigger-press"
  | "outside-press"
  | "escape-key"
  | "focus-out"
  | "input-change"
  | "item-press"
  | "imperative";

// Compatibility type names for this entry.

import { triggerMenuPrimitive } from "@bevelo/core";
import type { PrimitiveTriggerMenuState, PrimitiveTriggerMenuApi, PrimitiveTriggerMenuOptions, ChangeDetails } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { TriggerMenuContent, TriggerMenuItemIcon, TriggerMenuItem } from "../trigger-menu";
import type { ListData, ListGroup, ListItem } from "./list-types";
import type { AsyncOptionsContext } from "../async-options";

export type { ListFilter, ListHighlightDetails, ListItem, ListSeparator, ListData, ListGroup } from "./list-types";

export type TriggerAfter = "compose" | "continue" | "submit";
export type TriggerBoundary = "start" | "line" | "word" | "anywhere";

export interface TriggerRule {
  readonly char: string;
  readonly boundary?: TriggerBoundary | undefined;
  readonly spaces?: boolean | number | undefined;
  readonly pattern?: RegExp | undefined;
  readonly maxLength?: number | undefined;
}

export interface TriggerMatch {
  readonly trigger: string;
  readonly start: number;
  readonly end: number;
  readonly query: string;
}

export interface TextRange {
  readonly start: number;
  readonly end: number;
}

export interface TextRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Token {
  readonly type: string;
  readonly value: string;
  readonly label: string;
  readonly id?: string | undefined;
}

export type TokenInsert = Token;

export type EditorChange =
  | {
      readonly type: "input";
      readonly inserted: string;
      readonly range: TextRange;
      readonly user: boolean;
    }
  | { readonly type: "selection" | "compositionstart" | "compositionend" };

export interface EditorReplaceOptions {
  readonly pending?: PromiseLike<void | Partial<TokenInsert>> | undefined;
}

export interface TriggerArgument {
  readonly name: string;
  readonly hint?: string | undefined;
  readonly required?: boolean | undefined;
  readonly items?: TriggerMenuData<string> | TriggerItemsLoader<string> | undefined;
  readonly allowCustomValue?: boolean | undefined;
}

export type TriggerItemsLoader<T = string> = (
  query: string,
  context: AsyncOptionsContext,
) => Promise<TriggerMenuData<T>> | TriggerMenuData<T>;

export interface TriggerMenuDataItem<T = string> extends ListItem<T> {
  readonly after?: TriggerAfter | undefined;
  readonly arguments?: readonly TriggerArgument[] | undefined;
}

export interface TriggerMenuChangeOptions {
  readonly reason?: TriggerMenuReason | undefined;
  readonly event?: Event | undefined;
}
export type TriggerMenuContentProps = ComponentProps<typeof TriggerMenuContent>;
export type TriggerMenuContentState = PrimitiveTriggerMenuState;
export type TriggerMenuController = Controller<PrimitiveTriggerMenuApi>;
export type TriggerMenuDataGroup<T = string> = ListGroup<T, TriggerMenuDataItem<T>>;
export type TriggerMenuData<T = string> = ListData<T, TriggerMenuDataItem<T>>;
export type TriggerMenuDismissReason = TriggerMenuReason;
export type TriggerMenuEmptyState = PrimitiveTriggerMenuState;
export type TriggerMenuHintState = PrimitiveTriggerMenuState;
export type TriggerMenuInputState = PrimitiveTriggerMenuState;
export type TriggerMenuItemIconProps = ComponentProps<typeof TriggerMenuItemIcon>;
export type TriggerMenuItemIconState = PrimitiveTriggerMenuState;
export type TriggerMenuItemProps = ComponentProps<typeof TriggerMenuItem>;
export type TriggerMenuItemState = PrimitiveTriggerMenuState;
export type TriggerMenuOpenChangeReason = TriggerMenuReason;
export type TriggerMenuOptions = PrimitiveTriggerMenuOptions;
export type TriggerMenuPrimitive = typeof triggerMenuPrimitive;
export type TriggerMenuQueryChangeReason = TriggerMenuReason;
export type TriggerMenuSelectDetails = ChangeDetails<TriggerMenuReason>;
export type TriggerMenuStatusState = PrimitiveTriggerMenuState;
