// Compatibility type names for this entry.

import type { CommandDismissReason } from "@bevelo/core";
import { commandPrimitive } from "@bevelo/core";
import type { PrimitiveCommandApi, PrimitiveCommandState, PrimitiveCommandOptions, ChangeDetails } from "@bevelo/core";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { CommandItemIcon, CommandItem, CommandPage, CommandShortcut } from "../command";
import type { ListGroup } from "./list-types";

export type { ListGroup, ListAnnouncement, ListFilter, ListSeparator, MatchSegment, SearchFilter } from "./list-types";

export type CommandActionDetails = ChangeDetails<string>;
export type CommandChangeOptions = { readonly reason?: string | undefined; readonly event?: Event | undefined };
export type CommandController = Controller<PrimitiveCommandApi>;
export type CommandDataGroup = ListGroup;
export type CommandEmptyState = PrimitiveCommandState;
export type CommandInputState = PrimitiveCommandState;
export type CommandItemIconProps = ComponentProps<typeof CommandItemIcon>;
export type CommandItemIconState = PrimitiveCommandState;
export type CommandItemProps = ComponentProps<typeof CommandItem>;
export type CommandItemState = PrimitiveCommandState;
export type CommandItemTextState = PrimitiveCommandState;
export type CommandListState = PrimitiveCommandState;
export type CommandOptions = PrimitiveCommandOptions;
export type CommandPageProps = ComponentProps<typeof CommandPage>;
export type CommandPagesChangeReason = CommandDismissReason | "input-change" | "item-press" | "imperative";
export type CommandPrimitive = typeof commandPrimitive;
export type CommandQueryChangeReason = CommandDismissReason | "input-change" | "item-press" | "imperative";
export type CommandState = PrimitiveCommandState;
export type CommandShortcutProps = ComponentProps<typeof CommandShortcut>;
export type CommandShortcutState = PrimitiveCommandState;
export type CommandStatusState = PrimitiveCommandState;
export type CommandValueChangeDetails = ChangeDetails<string>;
export type CommandValueChangeReason = CommandDismissReason | "input-change" | "item-press" | "imperative";
