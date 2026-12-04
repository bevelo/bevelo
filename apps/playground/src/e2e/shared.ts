// Data and pure helpers every framework's e2e fixture shares, so the specs in e2e/ read
// one DOM contract whichever adapter rendered it:
//
//   [data-zone="<id>"]          a drop zone; its [data-key] children are its items in order
//   [data-handle]               the only element that starts a drag of its item
//   output[data-state-text]     the app's committed data, as text (boardText, treeText)
//
// The data is fixed and small, and nothing here starts a timer.

import { applyBoardDrop, applyListDrop, applyTreeDrop } from "@bevelo/dnd/apply";
import type { DropPolicy, DropResult, Operation } from "@bevelo/dnd/state";

export const LIST: readonly string[] = Array.from({ length: 20 }, (_, index) => "item-" + String(index + 1));

export type Columns = Record<string, readonly string[]>;

export const BOARD: Columns = {
  todo: ["t-1", "t-2", "t-3", "t-4"],
  doing: ["d-1", "d-2"],
  done: ["x-1"],
};

export interface TreeNode {
  readonly id: string;
  readonly parent: string | null;
}

export const TREE: readonly TreeNode[] = [
  { id: "a", parent: null },
  { id: "a1", parent: "a" },
  { id: "b", parent: null },
  { id: "c", parent: null },
  { id: "d", parent: null },
];

export const TREE_INDENT = 24;

/** Rows of the virtual board column. */
export const VIRTUAL_COUNT = 1000;
export const VIRTUAL_ROW = 40;
export const VIRTUAL_KEYS: readonly string[] = Array.from({ length: VIRTUAL_COUNT }, (_, index) => "v-" + String(index));

export const listText = (items: readonly string[]): string => items.join(",");

export const boardText = (columns: Columns): string =>
  Object.entries(columns)
    .map(([id, items]) => id + ":" + items.join(","))
    .join("|");

export function depthOf(nodes: readonly TreeNode[], id: string): number {
  const parents = new Map(nodes.map((node) => [node.id, node.parent]));
  let depth = 0;
  for (let at = parents.get(id) ?? null; at !== null; at = parents.get(at) ?? null) depth += 1;
  return depth;
}

/** The tree in document order: every node, depth-first, as `id@depth`. */
export function treeOrder(nodes: readonly TreeNode[]): TreeNode[] {
  const out: TreeNode[] = [];
  const visit = (parent: string | null): void => {
    for (const node of nodes) {
      if (node.parent !== parent) continue;
      out.push(node);
      visit(node.id);
    }
  };
  visit(null);
  return out;
}

export const treeText = (nodes: readonly TreeNode[]): string =>
  treeOrder(nodes)
    .map((node) => node.id + "@" + String(depthOf(nodes, node.id)))
    .join(",");

export const applyList = (items: readonly string[], result: DropResult): string[] =>
  applyListDrop(items, result as DropResult<"move">, { key: (id: string) => id });

export const applyBoard = (columns: Columns, result: DropResult<"move" | "copy">): Columns =>
  applyBoardDrop(columns, result, { key: (id: string) => id, copy: (id: string) => id + "-copy" });

export const applyTree = (nodes: readonly TreeNode[], result: DropResult): TreeNode[] =>
  treeOrder(
    applyTreeDrop(nodes, result as DropResult<"move">, {
      key: (node) => node.id,
      parentOf: (node) => node.parent,
      withParent: (node, parent) => ({ ...node, parent }),
    }),
  );

/** Alt copies, anything else moves. */
export const altCopies: DropPolicy<"move" | "copy"> = ({ modifiers }) => (modifiers.alt ? "copy" : "move");

export const label = (key: string): string => key;

export type { DropResult, Operation };

/** The board components' data: the shape `containers` and `onBoardChange` use. */
export type BoardColumns = readonly { readonly id: string; readonly items: readonly string[] }[];

export const BOARD_COMPONENT: BoardColumns = [
  { id: "todo", items: ["c-1", "c-2", "c-3"] },
  { id: "doing", items: ["c-4"] },
  { id: "done", items: [] },
];

// Virtual list and chat.

/** Index 0 is the sticky header; rows 1..ROWS follow it. */
export const ROWS = 10_000;
export const HEADER = 32;
export const ROW_ESTIMATE = 40;
export const rowKey = (index: number): string => (index === 0 ? "header" : "row-" + String(index));
/** A row's size class: four real heights the estimate does not match. */
export const rowSize = (index: number): string => String(index % 4);

export interface Message {
  readonly id: string;
  readonly text: string;
}

export const message = (n: number): Message => ({
  id: "m-" + String(n),
  text: "Message " + String(n) + (n % 3 === 0 ? ". A longer line that wraps onto a second and a third line in the narrow chat column." : "."),
});

export const CHAT_FIRST = 200;
export const CHAT_INITIAL: readonly Message[] = Array.from({ length: 40 }, (_, index) => message(CHAT_FIRST + index));
export const CHAT_PAGE = 30;

export const older = (messages: readonly Message[]): Message[] => {
  const first = Number((messages[0]?.id ?? "m-0").slice(2));
  return [...Array.from({ length: CHAT_PAGE }, (_, index) => message(first - CHAT_PAGE + index)), ...messages];
};

export const appended = (messages: readonly Message[]): Message[] => {
  const last = Number((messages[messages.length - 1]?.id ?? "m-0").slice(2));
  return [...messages, message(last + 1)];
};

/** The last message gets a few more words: a streamed reply growing in place. */
export const grown = (messages: readonly Message[]): Message[] =>
  messages.map((entry, index) =>
    index === messages.length - 1 ? { ...entry, text: entry.text + " More streamed words arrive and the reply grows taller." } : entry,
  );

// Presence.

export const GROUP: readonly string[] = ["a", "b", "c"];
export const SWAPPED: readonly string[] = ["a", "d", "c"];
export type GroupMode = "sync" | "wait" | "popLayout";
export const groupMode = (): GroupMode => {
  const mode = new URLSearchParams(location.search).get("mode");
  return mode === "wait" || mode === "popLayout" ? mode : "sync";
};
