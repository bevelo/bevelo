// The Solid port of components/tree-grid/react/basic.tsx (tree-grid-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { TreeGrid } from "@bevelo/solid";
import type { TreeGridColumn, TreeItem } from "@bevelo/core";

const sizes = new Map<string, string>([
  ["src", "—"],
  ["components", "—"],
  ["button.ts", "7.4 kB"],
  ["table.ts", "21.8 kB"],
  ["tree-grid.ts", "15.2 kB"],
  ["index.ts", "2.1 kB"],
  ["docs", "—"],
  ["guide.md", "9.6 kB"],
  ["package.json", "1.3 kB"],
]);
const project: readonly TreeItem[] = [
  {
    id: "src",
    label: "src",
    children: [
      {
        id: "components",
        label: "components",
        children: [
          { id: "button.ts", label: "button.ts" },
          { id: "table.ts", label: "table.ts" },
          { id: "tree-grid.ts", label: "tree-grid.ts" },
        ],
      },
      { id: "index.ts", label: "index.ts" },
    ],
  },
  { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
  { id: "package.json", label: "package.json" },
];
const columns: readonly TreeGridColumn[] = [
  { id: "name", header: "Name" },
  {
    id: "size",
    header: "Size",
    kind: "number",
    align: "right",
    width: 90,
    cell: (item) => sizes.get(item.id) ?? "",
  },
];

/** The first column is the tree; the others are facts the tree's data does not carry. */
export function Example() {
  const [selected, setSelected] = createSignal<readonly string[]>(["index.ts"]);
  return (
    <div class="stack">
      <TreeGrid
        label="Project files"
        columns={columns}
        items={project}
        defaultExpanded={["src", "components"]}
        selection="single"
        selected={selected()}
        onChange={(ids) => setSelected(ids)}
      />
      <p class="muted" data-log>
        selected: {selected().length === 0 ? "none" : selected().join(", ")}
      </p>
    </div>
  );
}
