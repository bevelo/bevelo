// Compatibility type names for this entry.

import { treePrimitive } from "@bevelo/core/primitives/tree";
import type {
  PrimitiveTreeOptions,
  PrimitiveTreeState,
} from "@bevelo/core/primitives/tree";
import type { ComponentProps } from "react";
import type { Controller } from "../controller";
import type { TreeApi, TreeItemData, TreeItem } from "../tree";
import type { ChangeSource } from "@bevelo/core";
import type { ListHighlightDetails } from "./list-types";

export type { ListHighlightDetails };

export interface TreeCollectionNode {
  readonly key: string;
  readonly parent: string | null;
  readonly branch?: boolean | undefined;
}

export interface TreeCollection {
  readonly size: number;
  has(key: string): boolean;
  parent(key: string): string | null;
  children(key: string | null): readonly string[];
  isBranch(key: string): boolean;
  level(key: string): number;
  position(key: string): { readonly index: number; readonly size: number };
  ancestors(key: string): readonly string[];
  descendants(key: string): readonly string[];
  keys(): readonly string[];
  visible(expanded: readonly string[]): readonly string[];
}

export interface TreeRow {
  readonly item: TreeItemData;
  readonly parent: string | null;
  readonly level: number;
  readonly index: number;
}

export interface TreeActionDetails {
  readonly event?: Event | undefined;
  readonly source: ChangeSource;
}

export interface TreeAnnouncement {
  readonly type: "expanded" | "collapsed" | "loading" | "load-failed";
  readonly value: string;
  readonly label: string;
}

export type TreeChangeOptions<Reason extends string = string> = {
  readonly reason?: Reason | undefined;
  readonly event?: Event | undefined;
};

export type TreeCheckStrategy = "leaf" | "trunk" | "branch" | "independent";
export type TreeCheckedState = boolean | "indeterminate";
export type TreeCheckedChangeReason = "item-press" | "imperative";
export type TreeExpandedChangeReason =
  | "item-press"
  | "trigger-press"
  | "list-navigation"
  | "find-in-page"
  | "imperative";
export type TreeValueChangeReason = "item-press" | "list-navigation" | "imperative";
export type TreeMode = "none" | "single" | "multiple";
export type TreeOptions = PrimitiveTreeOptions;
export type TreeState = PrimitiveTreeState;
export type TreePrimitive = typeof treePrimitive;
export type TreeController = Controller<TreeApi>;
export type TreeGroupState = PrimitiveTreeState;
export type TreeItemPartProps = ComponentProps<typeof TreeItem>;
export type TreeItemProps = ComponentProps<typeof TreeItem>;
export type TreeItemState = PrimitiveTreeState;
