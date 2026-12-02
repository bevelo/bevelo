// The Solid port of components/tree/react/basic.tsx (tree-basic): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Tree } from "@bevelo/solid";
import type { TreeItem } from "@bevelo/core";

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
          { id: "tree.ts", label: "tree.ts" },
        ],
      },
      { id: "index.ts", label: "index.ts" },
    ],
  },
  { id: "docs", label: "docs", children: [{ id: "guide.md", label: "guide.md" }] },
  { id: "readme.md", label: "readme.md" },
];

/** The tree renders the visible rows of the host's data; the host owns expansion. */
export function Example() {
  const [selected, setSelected] = createSignal("readme.md");
  return (
    <div class="stack">
      <Tree
        label="Project files"
        items={project}
        defaultExpanded={["src", "components"]}
        selected={selected()}
        onSelect={setSelected}
      />
      <p class="muted" data-log>selected: {selected()}</p>
    </div>
  );
}
