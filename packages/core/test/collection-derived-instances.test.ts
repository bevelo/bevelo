import { describe, expect, it } from "vite-plus/test";

import { tablePrimitive } from "../src/primitives/table";
import { treeGridPrimitive } from "../src/primitives/tree-grid";
import { treePrimitive } from "../src/primitives/tree";

const treeA = [
  { id: "a", label: "A", children: [{ id: "a-child", label: "A child" }] },
] as const;
const treeB = [
  { id: "b", label: "B", children: [{ id: "b-child", label: "B child" }] },
] as const;

describe("collection derived projections", () => {
  it("keeps tree projections independent across alternating instances", () => {
    const first = treePrimitive({ items: treeA, expanded: ["a"] });
    const second = treePrimitive({ items: treeB, expanded: ["b"] });

    expect(first.part("row", 0)?.attrs["data-id"]).toBe("a");
    expect(second.part("row", 0)?.attrs["data-id"]).toBe("b");
    expect(first.part("row", 1)?.attrs["data-id"]).toBe("a-child");
    expect(second.part("row", 1)?.attrs["data-id"]).toBe("b-child");
    expect(first.api.visibleIds()).toEqual(["a", "a-child"]);
    expect(second.api.visibleIds()).toEqual(["b", "b-child"]);

    first.update({ items: [{ id: "c", label: "C" }], expanded: [] });
    expect(first.part("row", 0)?.attrs["data-id"]).toBe("c");
    expect(second.part("row", 0)?.attrs["data-id"]).toBe("b");

    first.dispose();
    second.dispose();
  });

  it("keeps table row projections independent across alternating instances", () => {
    const columns = [{ id: "name", header: "Name" }];
    const first = tablePrimitive({ columns, rows: [{ id: "a", cells: ["A"] }], selection: "multiple" });
    const second = tablePrimitive({ columns, rows: [{ id: "b", cells: ["B"] }], selection: "multiple" });

    expect(first.part("row", 0)?.attrs["data-row"]).toBe("a");
    expect(second.part("row", 0)?.attrs["data-row"]).toBe("b");
    expect(first.part("row", 0)?.attrs.tabindex).toBe(0);
    expect(second.part("row", 0)?.attrs.tabindex).toBe(0);

    first.dispose();
    second.dispose();
  });

  it("keeps tree-grid projections independent across alternating instances", () => {
    const columns = [{ id: "name", header: "Name" }];
    const first = treeGridPrimitive({ columns, items: treeA, expanded: ["a"] });
    const second = treeGridPrimitive({ columns, items: treeB, expanded: ["b"] });

    expect(first.part("row", 0)?.attrs["data-id"]).toBe("a");
    expect(second.part("row", 0)?.attrs["data-id"]).toBe("b");
    expect(first.part("row", 1)?.attrs["data-id"]).toBe("a-child");
    expect(second.part("row", 1)?.attrs["data-id"]).toBe("b-child");
    expect(first.api.visibleIds()).toEqual(["a", "a-child"]);
    expect(second.api.visibleIds()).toEqual(["b", "b-child"]);

    first.dispose();
    second.dispose();
  });
});
