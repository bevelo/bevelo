import { useState } from "react";
import { createRoot } from "react-dom/client";
import { treeZones } from "@bevelo/dnd/dom";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { applyTree, depthOf, label, TREE, TREE_INDENT, treeText, type TreeNode } from "../shared";

const PLUGINS = [treeZones(outline)] as const;

function Row({ dnd, id, depth }: { readonly dnd: Dnd<"move">; readonly id: string; readonly depth: number }) {
  const item = useDragItem(dnd, id);
  return (
    <li ref={item.ref} {...item.attrs} data-key={id} data-depth={depth} className="e2e-row">
      {id}
    </li>
  );
}

function Tree() {
  const [nodes, setNodes] = useState<readonly TreeNode[]>(TREE);
  const dnd = useDnd({ plugins: PLUGINS, label, onDrop: (result) => setNodes((current) => applyTree(current, result)) });
  const items = nodes.map((node) => node.id);
  const zone = useDropZone(dnd, { id: "tree", items, tree: { indent: TREE_INDENT, depthOf: (id: string) => depthOf(nodes, id) } });
  return (
    <>
      <ul ref={zone.ref} data-zone="tree" className="e2e-zone">
        {nodes.map((node) => (
          <Row key={node.id} dnd={dnd} id={node.id} depth={depthOf(nodes, node.id)} />
        ))}
      </ul>
      <output data-state-text="">{treeText(nodes)}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Tree />);
}
