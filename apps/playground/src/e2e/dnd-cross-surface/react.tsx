import { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { applyListDrop, applyTreeDrop } from "@bevelo/dnd/apply";
import { clonePreview, selection, treeZones } from "@bevelo/dnd/dom";
import { editorBlocks } from "@bevelo/dnd/editor-blocks";
import { entityZones } from "@bevelo/dnd/entities";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import type { DropResult } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { applyTree, depthOf, label, TREE_INDENT, treeOrder, treeText, type TreeNode } from "../shared";

const DOCUMENT: readonly TreeNode[] = [
  { id: "intro", parent: null },
  { id: "callout", parent: null },
  { id: "nested", parent: "callout" },
  { id: "sibling", parent: "callout" },
  { id: "target", parent: null },
  { id: "payload", parent: null },
];
const CARDS = ["card-1", "card-2"];
const BLOCK_ENTITY = { type: "block", scope: "page-1" } as const;
const CARD_ENTITY = { type: "board-card", scope: "board-1" } as const;
const DOCUMENT_ENTITY = { type: "document", scope: "page-1" } as const;
const BOARD_ENTITY = { type: "board", scope: "board-1" } as const;

const rank: EntityZoneRank = (source, target) => {
  if (source?.entity?.type === "block" && target?.type === "board") return 0;
  if ((source?.entity?.type === "block" || source?.entity?.type === "board-card") && target?.type === "document") return 1;
  if (source?.entity?.type === "board-card" && target?.type === "board" && target.scope === source.entity.scope) return 0;
  return null;
};

const treeOptions = {
  key: (node: TreeNode) => node.id,
  parentOf: (node: TreeNode) => node.parent,
  withParent: (node: TreeNode, parent: string | null) => ({ ...node, parent }),
};

function transferText(result: DropResult): string {
  const source = result.sourceEntity?.type ?? "unknown";
  const target = result.targetZoneEntity?.type ?? "unknown";
  const facts = (result.operation === "move" || result.operation === "copy") && result.facts !== undefined ? " " + result.facts.key + ":" + result.facts.edge : "";
  return source + "->" + target + facts;
}

function Block({ dnd, id, depth, selected, toggle }: { readonly dnd: Dnd<"move">; readonly id: string; readonly depth: number; readonly selected: boolean; readonly toggle: (id: string) => void }) {
  const item = useDragItem(dnd, id, { entity: BLOCK_ENTITY });
  return (
    <li
      ref={item.ref}
      data-key={id}
      data-depth={depth}
      data-selected={selected ? "" : undefined}
      className="e2e-editor-block"
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("[data-handle]") === null) toggle(id);
      }}
    >
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </li>
  );
}

function Card({ dnd, id }: { readonly dnd: Dnd<"move">; readonly id: string }) {
  const item = useDragItem(dnd, id, { entity: CARD_ENTITY });
  return (
    <li ref={item.ref} data-key={id} className="e2e-row e2e-board-card">
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </li>
  );
}

function CrossSurface() {
  const [nodes, setNodes] = useState<readonly TreeNode[]>(DOCUMENT);
  const [cards, setCards] = useState<readonly string[]>(CARDS);
  const [transfer, setTransfer] = useState("");
  const [selectedBlocks, setSelectedBlocks] = useState<ReadonlySet<string>>(new Set());
  const chosenBlocks = useRef(selectedBlocks);
  chosenBlocks.current = selectedBlocks;
  const plugins = useMemo(
    () => [entityZones({ rank, mainAxisOverflow: "sequence" }), treeZones(outline), editorBlocks({ acceptsInterior: (key) => key === "callout" }), selection(() => chosenBlocks.current)] as const,
    [],
  );
  const dnd = useDnd({
    plugins,
    preview: clonePreview,
    label,
    onDrop: (result) => {
      setTransfer(transferText(result));
      setSelectedBlocks(new Set());
      const moving = new Set(result.ids);
      if (result.zone === "document") {
        setCards((current) => current.filter((id) => !moving.has(id)));
        setNodes((current) => {
          const missing = result.ids.filter((id) => !current.some((node) => node.id === id)).map((id) => ({ id, parent: null }));
          const seeded = missing.length === 0 ? current : [...current, ...missing];
          return moving.size === 0 ? current : applyTreeDrop(seeded, result, treeOptions);
        });
        return;
      }
      if (result.zone === "board") {
        setNodes((current) => current.filter((node) => !moving.has(node.id)));
        setCards((current) => {
          const seeded = [...current, ...result.ids.filter((id) => !current.includes(id))];
          return applyListDrop(seeded, result, { key: (id) => id });
        });
        return;
      }
      setNodes((current) => applyTree(current, result));
    },
  });
  const toggleBlock = (block: string): void =>
    setSelectedBlocks((current) => {
      const next = new Set(current);
      if (!next.delete(block)) next.add(block);
      return next;
    });
  const ordered = treeOrder([...nodes]).map((node) => node.id);
  const documentZone = useDropZone(dnd, {
    id: "document",
    items: ordered,
    hitPoint: "pointer",
    entity: DOCUMENT_ENTITY,
    tree: { indent: TREE_INDENT, depthOf: (id: string) => depthOf(nodes, id) },
  });
  const boardZone = useDropZone(dnd, { id: "board", items: cards, entity: BOARD_ENTITY });
  return (
    <>
      <div className="e2e-cross-surface">
        <ul ref={documentZone.ref} data-zone="document" data-over={documentZone.over ? "" : undefined} className="e2e-zone e2e-editor e2e-cross-document">
          {ordered.map((id) => (
            <Block key={id} dnd={dnd} id={id} depth={depthOf(nodes, id)} selected={selectedBlocks.has(id)} toggle={toggleBlock} />
          ))}
        </ul>
        <ul ref={boardZone.ref} data-zone="board" data-over={boardZone.over ? "" : undefined} className="e2e-zone e2e-cross-board">
          {cards.map((id) => (
            <Card key={id} dnd={dnd} id={id} />
          ))}
        </ul>
      </div>
      <output data-state-text="">{treeText(nodes) + "|board:" + cards.join(",")}</output>
      <output data-drop-result="">{transfer}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<CrossSurface />);
}
