import { applyTreeDrop } from "@bevelo/dnd/apply";
import { createDnd, treeZones } from "@bevelo/dnd/dom";
import { outline, projectTree } from "@bevelo/dnd/tree";

interface Node {
  readonly id: string;
  readonly parent: string | null;
}

let nodes: Node[] = [{ id: "a", parent: null }];
export const project = projectTree;
export const dnd = createDnd({
  plugins: [treeZones(outline)],
  onDrop(result) {
    nodes = applyTreeDrop(nodes, result, {
      key: (node) => node.id,
      parentOf: (node) => node.parent,
      withParent: (node, parent) => ({ ...node, parent }),
    });
  },
});
export const zone = dnd.zone({
  id: "tree",
  items: nodes.map((node) => node.id),
  tree: { depthOf: () => 0, indent: 16, maxDepth: 4 },
});
