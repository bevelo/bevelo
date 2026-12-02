import { describe, expect, it } from "vite-plus/test";
import { applyBoardDrop, applyListDrop, applyTreeDrop } from "../src/pure/apply";
import type { DropResult } from "../src/pure/state";

type Card = { readonly id: string };
const card = (id: string): Card => ({ id });
const cards = (...ids: string[]) => ids.map(card);
const ids = (items: readonly Card[]) => items.map((item) => item.id);
const key = (item: Card) => item.id;
const clone = (item: Card): Card => ({ id: item.id + "'" });

const moveBD: DropResult<"move"> = {
  operation: "move",
  zone: "list",
  ids: ["B", "D"],
  from: [
    { parentId: "list", before: "C" },
    { parentId: "list", before: null },
  ],
  to: { parentId: "list", before: "A" },
  depth: 0,
};

describe("applyListDrop", () => {
  const list = cards("A", "B", "C", "D");

  it("move gathers the ids before `to.before` and is idempotent", () => {
    const once = applyListDrop(list, moveBD, { key });
    expect(ids(once)).toEqual(["B", "D", "A", "C"]);
    expect(applyListDrop(once, moveBD, { key })).toEqual(once);
  });

  it("a missing before key falls back to the end", () => {
    expect(ids(applyListDrop(list, { ...moveBD, to: { parentId: "list", before: "gone" } }, { key }))).toEqual([
      "A",
      "C",
      "B",
      "D",
    ]);
  });

  it("copy inserts the app's copies and keeps the originals", () => {
    const result: DropResult<"move" | "copy"> = { ...moveBD, operation: "copy", ids: ["B"], to: { parentId: "list", before: null } };
    const once = applyListDrop(list, result, { key, copy: clone });
    expect(ids(once)).toEqual(["A", "B", "C", "D", "B'"]);
    expect(ids(applyListDrop(once, result, { key, copy: clone }))).toEqual(["A", "B", "C", "D", "B'", "B'"]);
  });

  it("swap exchanges two keys and applying it twice restores the list", () => {
    const swap: DropResult<"swap"> = {
      operation: "swap",
      zone: "list",
      ids: ["A"],
      from: [{ parentId: "list", before: "B" }],
      with: "C",
      withFrom: { parentId: "list", before: "D" },
    };
    const once = applyListDrop(list, swap, { key });
    expect(ids(once)).toEqual(["C", "B", "A", "D"]);
    expect(applyListDrop(once, swap, { key })).toEqual(list);
  });

  it("link leaves the order alone", () => {
    const link: DropResult<"link"> = { operation: "link", zone: "list", ids: ["A"], from: moveBD.from, onto: "C" };
    expect(applyListDrop(list, link, { key })).toEqual(list);
  });

  it("requires `copy` exactly when the result admits copy", () => {
    const moveOnly = moveBD as DropResult<"move">;
    const moveOrCopy = moveBD as DropResult<"move" | "copy">;
    // @ts-expect-error copy is not allowed when the drop cannot copy
    applyListDrop(list, moveOnly, { key, copy: clone });
    // @ts-expect-error copy is required when the drop can copy
    applyListDrop(list, moveOrCopy, { key });
    // @ts-expect-error the board helper follows the same rule
    applyBoardDrop({ todo: list }, moveOrCopy, { key });
    expect(ids(applyListDrop(list, moveOrCopy, { key, copy: clone }))).toEqual(["B", "D", "A", "C"]);
  });
});

describe("applyBoardDrop", () => {
  const columns = { todo: cards("A", "B", "C"), done: cards("X", "Y"), later: cards("L") };
  const across: DropResult<"move"> = {
    operation: "move",
    zone: "done",
    ids: ["B"],
    from: [{ parentId: "todo", before: "C" }],
    to: { parentId: "done", before: "Y" },
    depth: 0,
  };

  it("moves across columns, keeps untouched columns and is idempotent", () => {
    const once = applyBoardDrop(columns, across, { key });
    expect(ids(once.todo)).toEqual(["A", "C"]);
    expect(ids(once.done)).toEqual(["X", "B", "Y"]);
    expect(once.later).toBe(columns.later);
    expect(applyBoardDrop(once, across, { key })).toEqual(once);
  });

  it("copies into the target column only", () => {
    const copy: DropResult<"copy"> = { ...across, operation: "copy" };
    const once = applyBoardDrop(columns, copy, { key, copy: clone });
    expect(once.todo).toBe(columns.todo);
    expect(ids(once.done)).toEqual(["X", "B'", "Y"]);
  });

  it("swaps across columns, and twice restores", () => {
    const swap: DropResult<"swap"> = {
      operation: "swap",
      zone: "done",
      ids: ["A"],
      from: [{ parentId: "todo", before: "B" }],
      with: "Y",
      withFrom: { parentId: "done", before: null },
    };
    const once = applyBoardDrop(columns, swap, { key });
    expect(ids(once.todo)).toEqual(["Y", "B", "C"]);
    expect(ids(once.done)).toEqual(["X", "A"]);
    expect(applyBoardDrop(once, swap, { key })).toEqual(columns);
  });

  it("link returns every column as it was", () => {
    const link: DropResult<"link"> = { operation: "link", zone: "done", ids: ["A"], from: across.from, onto: "X" };
    const once = applyBoardDrop(columns, link, { key });
    expect(once.todo).toBe(columns.todo);
    expect(once.done).toBe(columns.done);
  });
});

describe("applyTreeDrop", () => {
  type Node = { readonly id: string; readonly parentId: string | null };
  const node = (id: string, parentId: string | null): Node => ({ id, parentId });
  // a > (b > c), d
  const nodes = [node("a", null), node("b", "a"), node("c", "b"), node("d", null)];
  const options = {
    key: (n: Node) => n.id,
    parentOf: (n: Node) => n.parentId,
    withParent: (n: Node, parentId: string | null) => ({ ...n, parentId }),
  };
  const moveB: DropResult<"move"> = {
    operation: "move",
    zone: "doc",
    ids: ["b"],
    from: [{ parentId: "a", before: null }],
    to: { parentId: "d", before: null },
    depth: 1,
  };

  it("re-parents the moved root, its descendants follow, and is idempotent", () => {
    const once = applyTreeDrop(nodes, moveB, options);
    expect(once).toEqual([node("a", null), node("c", "b"), node("d", null), node("b", "d")]);
    expect(applyTreeDrop(once, moveB, options)).toEqual(once);
  });

  it("refuses a move into the node's own subtree", () => {
    const into: DropResult<"move"> = { ...moveB, ids: ["a"], to: { parentId: "c", before: null } };
    expect(applyTreeDrop(nodes, into, options)).toEqual(nodes);
  });

  it("copy inserts the whole copied subtree with the root re-parented", () => {
    const copy: DropResult<"copy"> = { ...moveB, operation: "copy", to: { parentId: null, before: "d" } };
    const copied = applyTreeDrop(nodes, copy, {
      ...options,
      copy: (n: Node) => [node(n.id + "'", n.parentId), node("c'", n.id + "'")],
    });
    expect(copied).toEqual([...nodes.slice(0, 3), node("b'", null), node("c'", "b'"), node("d", null)]);
  });

  it("swap exchanges places and parents, and twice restores", () => {
    const swap: DropResult<"swap"> = {
      operation: "swap",
      zone: "doc",
      ids: ["b"],
      from: [{ parentId: "a", before: null }],
      with: "d",
      withFrom: { parentId: null, before: null },
    };
    const once = applyTreeDrop(nodes, swap, options);
    expect(once).toEqual([node("a", null), node("d", "a"), node("c", "b"), node("b", null)]);
    expect(applyTreeDrop(once, swap, options)).toEqual(nodes);
  });

  it("link leaves the nodes alone", () => {
    const link: DropResult<"link"> = { operation: "link", zone: "doc", ids: ["b"], from: moveB.from, onto: "d" };
    expect(applyTreeDrop(nodes, link, options)).toEqual(nodes);
  });
});
