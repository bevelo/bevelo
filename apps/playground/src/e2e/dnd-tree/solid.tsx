import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { treeZones } from "@bevelo/dnd/dom";
import { outline } from "@bevelo/dnd/tree";
import { createDragDrop, createDragItem, createDropZone, type Dnd } from "@bevelo/solid/dnd";
import { applyTree, depthOf, label, TREE, TREE_INDENT, treeText, type TreeNode } from "../shared";

const PLUGINS = [treeZones(outline)] as const;

function Row(props: { readonly dnd: Dnd<"move">; readonly id: string; readonly depth: number }) {
  const item = createDragItem(props.dnd, () => props.id);
  return (
    <li ref={item.ref} {...item.attrs()} data-key={props.id} data-depth={props.depth} class="e2e-row">
      {props.id}
    </li>
  );
}

function Tree() {
  const [nodes, setNodes] = createSignal<readonly TreeNode[]>(TREE);
  const dnd = createDragDrop(() => ({ plugins: PLUGINS, label, onDrop: (result) => setNodes((current) => applyTree(current, result)) }));
  const zone = createDropZone(dnd, () => {
    const current = nodes();
    return { id: "tree", items: current.map((node) => node.id), tree: { indent: TREE_INDENT, depthOf: (id: string) => depthOf(current, id) } };
  });
  return (
    <>
      <ul ref={zone.ref} data-zone="tree" class="e2e-zone">
        <For each={nodes()}>{(node) => <Row dnd={dnd} id={node.id} depth={depthOf(nodes(), node.id)} />}</For>
      </ul>
      <output data-state-text="">{treeText(nodes())}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <Tree />, root);
}
