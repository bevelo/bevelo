import { useState } from "react";
import { createRoot } from "react-dom/client";
import { treeZones } from "@bevelo/dnd/dom";
import { editorBlocks } from "@bevelo/dnd/editor-blocks";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { applyTree, depthOf, label, TREE_INDENT, treeText, type DropResult, type TreeNode } from "../shared";

const DOCUMENT: readonly TreeNode[] = [
  { id: "intro", parent: null },
  { id: "callout", parent: null },
  { id: "nested", parent: "callout" },
  { id: "sibling", parent: "callout" },
  { id: "empty", parent: null },
  { id: "root-after", parent: null },
  { id: "payload", parent: null },
];

const container = (key: string): boolean => key === "callout" || key === "empty";
const PLUGINS = [treeZones(outline), editorBlocks({ acceptsInterior: container, interiorOnly: (key) => key === "empty" })] as const;

function factsText(result: DropResult): string {
  return result.operation === "move" || result.operation === "copy" ? (result.facts ? result.facts.key + ":" + result.facts.edge : "") : "";
}

function Block({ dnd, id, depth }: { readonly dnd: Dnd<"move">; readonly id: string; readonly depth: number }) {
  const item = useDragItem(dnd, id);
  return (
    <li ref={item.ref} data-key={id} data-depth={depth} className="e2e-editor-block">
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </li>
  );
}

function Editor() {
  const [nodes, setNodes] = useState<readonly TreeNode[]>(DOCUMENT);
  const [facts, setFacts] = useState("");
  const dnd = useDnd({
    plugins: PLUGINS,
    label,
    onDrop: (result) => {
      setFacts(factsText(result));
      setNodes((current) => applyTree(current, result));
    },
  });
  const ordered = nodes.map((node) => node.id);
  const zone = useDropZone(dnd, { id: "document", items: ordered, tree: { indent: TREE_INDENT, depthOf: (id: string) => depthOf(nodes, id) } });
  return (
    <>
      <ul ref={zone.ref} data-zone="document" className="e2e-zone e2e-editor">
        {ordered.map((id) => (
          <Block key={id} dnd={dnd} id={id} depth={depthOf(nodes, id)} />
        ))}
      </ul>
      <output data-state-text="">{treeText(nodes)}</output>
      <output data-drop-result="">{facts}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Editor />);
}
