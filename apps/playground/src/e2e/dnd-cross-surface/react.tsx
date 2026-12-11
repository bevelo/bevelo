import { useCallback, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { applyBoardDrop, applyTreeDrop } from "@bevelo/dnd/apply";
import { autoscroll, clonePreview, selection, treeZones, virtualZones } from "@bevelo/dnd/dom";
import type { PreviewStrategy, SourceShape, TreeSpec, ZoneSpec } from "@bevelo/dnd/dom";
import { editorBlocks } from "@bevelo/dnd/editor-blocks";
import { entityZones } from "@bevelo/dnd/entities";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import type { DropResult } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import { boardText, depthOf, label, TREE_INDENT, treeOrder, treeText, type Columns, type TreeNode } from "../shared";

const DOCUMENT: readonly TreeNode[] = [
  { id: "intro", parent: null },
  { id: "callout", parent: null },
  { id: "nested", parent: "callout" },
  { id: "sibling", parent: "callout" },
  { id: "target", parent: null },
  { id: "payload", parent: null },
];
const VIRTUAL_LANE = new URLSearchParams(location.search).get("lane") === "virtual";
const VIRTUAL_CARDS = Array.from({ length: 200 }, (_, index) => "card-v-" + String(index));
const BOARD: Columns = VIRTUAL_LANE
  ? {
      todo: VIRTUAL_CARDS,
      doing: ["card-3"],
      done: [],
    }
  : {
      todo: ["card-1", "card-2"],
      doing: ["card-3"],
      done: [],
    };
const BOARD_COLUMNS = ["todo", "doing", "done"] as const;
const BLOCK_ENTITY = { type: "block", scope: "page-1" } as const;
const CARD_ENTITY = { type: "board-card", scope: "board-1" } as const;
const DOCUMENT_ENTITY = { type: "document", scope: "page-1" } as const;
const BOARD_ENTITY = { type: "board-column", scope: "board-1" } as const;

type CrossDnd = Dnd<"move", ZoneSpec<SourceShape, { readonly tree?: TreeSpec }>>;

const rank: EntityZoneRank = (source, target) => {
  if (source?.entity?.type === "block" && target?.type === "board-column") return 0;
  if ((source?.entity?.type === "block" || source?.entity?.type === "board-card") && target?.type === "document") return 1;
  if (source?.entity?.type === "board-card" && target?.type === "board-column" && target.scope === source.entity.scope) return 0;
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
  return source + "->" + target + ":" + result.zone + facts;
}

function removeCards(columns: Columns, moving: ReadonlySet<string>): Columns {
  return Object.fromEntries(Object.entries(columns).map(([column, cards]) => [column, cards.filter((id) => !moving.has(id))]));
}

function countCarriedBlocks(item: HTMLElement, selected: ReadonlySet<string>): number {
  const key = item.getAttribute("data-key");
  if (key === null || !selected.has(key)) return 1;
  const rows = [...(item.parentElement?.children ?? [])].filter((row): row is HTMLElement => row instanceof HTMLElement && row.hasAttribute("data-key"));
  let count = 0;
  let coveredDepth: number | null = null;
  for (const row of rows) {
    const depth = Number(row.getAttribute("data-depth") ?? "0");
    if (coveredDepth !== null && depth > coveredDepth) {
      count += 1;
      continue;
    }
    coveredDepth = null;
    if (selected.has(row.getAttribute("data-key") ?? "")) {
      count += 1;
      coveredDepth = depth;
    }
  }
  return Math.max(1, count);
}

function countedClonePreview(selected: () => ReadonlySet<string>): PreviewStrategy {
  return (item, overlay, rect) => {
    const preview = clonePreview(item, overlay, rect);
    const total = countCarriedBlocks(item, selected());
    if (total > 1) preview.el.setAttribute("data-drag-count", String(total));
    return preview;
  };
}

function Block({ dnd, id, depth, selected, toggle }: { readonly dnd: CrossDnd; readonly id: string; readonly depth: number; readonly selected: boolean; readonly toggle: (id: string) => void }) {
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

function Card({ dnd, id }: { readonly dnd: CrossDnd; readonly id: string }) {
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

function BoardColumn({ dnd, id, cards }: { readonly dnd: CrossDnd; readonly id: string; readonly cards: readonly string[] }) {
  const zone = useDropZone(dnd, { id, items: cards, entity: BOARD_ENTITY });
  return (
    <ul ref={zone.ref} data-zone={id} data-over={zone.over ? "" : undefined} className="e2e-zone e2e-cross-board-column" aria-label={id}>
      {cards.length === 0 && zone.placeholder !== null ? (
        <li aria-hidden="true" data-drop-placeholder="" className="e2e-drop-placeholder" style={{ height: zone.placeholder.size }} />
      ) : null}
      {cards.map((card) => (
        <Card key={card} dnd={dnd} id={card} />
      ))}
    </ul>
  );
}

function VirtualCard({ dnd, id, top, measure }: { readonly dnd: CrossDnd; readonly id: string; readonly top: number; readonly measure: (el: Element | null) => void }) {
  const item = useDragItem(dnd, id, { entity: CARD_ENTITY });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      measure(el);
      return item.ref(el);
    },
    [measure, item.ref],
  );
  return (
    <div ref={ref} data-key={id} className="e2e-row e2e-board-card e2e-board-virtual-card" style={{ top }}>
      <span ref={item.handleRef} {...item.attrs} data-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </div>
  );
}

function VirtualBoardColumn({ dnd, id, cards }: { readonly dnd: CrossDnd; readonly id: string; readonly cards: readonly string[] }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const list = useVirtualizer({
    scroller: () => scroller.current,
    count: cards.length,
    key: (index) => cards[index] ?? String(index),
    estimate: 40,
    overscan: 4,
  });
  const zone = useDropZone(dnd, { id, source: list.source, entity: BOARD_ENTITY });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      scroller.current = el;
      return zone.ref(el);
    },
    [zone.ref],
  );
  return (
    <div ref={ref} data-zone={id} data-over={zone.over ? "" : undefined} className="e2e-zone e2e-cross-board-column e2e-cross-board-virtual" aria-label={id}>
      <div className="e2e-cross-board-spacer" style={{ height: list.total }}>
        {zone.placeholder !== null ? (
          <div aria-hidden="true" data-drop-placeholder="" className="e2e-drop-placeholder e2e-drop-placeholder-virtual" style={{ height: zone.placeholder.size, top: zone.placeholder.start }} />
        ) : null}
        {list.items.map((row) => {
          const card = cards[row.index];
          return card === undefined ? null : <VirtualCard key={card} dnd={dnd} id={card} top={row.start} measure={list.measure} />;
        })}
      </div>
    </div>
  );
}

function CrossSurface() {
  const [nodes, setNodes] = useState<readonly TreeNode[]>(DOCUMENT);
  const [columns, setColumns] = useState<Columns>(BOARD);
  const [transfer, setTransfer] = useState("");
  const [selectedBlocks, setSelectedBlocks] = useState<ReadonlySet<string>>(new Set());
  const chosenBlocks = useRef(selectedBlocks);
  chosenBlocks.current = selectedBlocks;
  const plugins = useMemo(
    () => [virtualZones(), autoscroll(), entityZones({ rank, mainAxisOverflow: "sequence" }), treeZones(outline), editorBlocks({ acceptsInterior: (key) => key === "callout" }), selection(() => chosenBlocks.current)] as const,
    [],
  );
  const dnd = useDnd({
    plugins,
    preview: countedClonePreview(() => chosenBlocks.current),
    label,
    onDrop: (result) => {
      setTransfer(transferText(result));
      setSelectedBlocks(new Set());
      const moving = new Set(result.ids);
      if (result.zone === "document") {
        setColumns((current) => removeCards(current, moving));
        setNodes((current) => {
          const missing = result.ids.filter((id) => !current.some((node) => node.id === id)).map((id) => ({ id, parent: null }));
          const seeded = missing.length === 0 ? current : [...current, ...missing];
          return applyTreeDrop(seeded, result, treeOptions);
        });
        return;
      }
      if ((BOARD_COLUMNS as readonly string[]).includes(result.zone)) {
        setNodes((current) => current.filter((node) => !moving.has(node.id)));
        setColumns((current) => {
          const target = result.zone;
          const missing = result.ids.filter((id) => !Object.values(current).some((cards) => cards.includes(id)));
          const seeded = missing.length === 0 ? current : { ...current, [target]: [...(current[target] ?? []), ...missing] };
          return applyBoardDrop(seeded, result, { key: (id) => id });
        });
        return;
      }
    },
  });
  const toggleBlock = (block: string): void =>
    setSelectedBlocks((current) => {
      const next = new Set(current);
      if (!next.delete(block)) next.add(block);
      return next;
    });
  const ordered = treeOrder(nodes).map((node) => node.id);
  const documentZone = useDropZone(dnd, {
    id: "document",
    items: ordered,
    hitPoint: "pointer",
    entity: DOCUMENT_ENTITY,
    tree: { indent: TREE_INDENT, depthOf: (id: string) => depthOf(nodes, id) },
  });
  return (
    <>
      <div className="e2e-cross-surface">
        <ul ref={documentZone.ref} data-zone="document" data-over={documentZone.over ? "" : undefined} className="e2e-zone e2e-editor e2e-cross-document">
          {ordered.map((id) => (
            <Block key={id} dnd={dnd} id={id} depth={depthOf(nodes, id)} selected={selectedBlocks.has(id)} toggle={toggleBlock} />
          ))}
        </ul>
        <div className="e2e-cross-board">
          {BOARD_COLUMNS.map((column) =>
            VIRTUAL_LANE && column === "todo" ? (
              <VirtualBoardColumn key={column} dnd={dnd} id={column} cards={columns[column] ?? []} />
            ) : (
              <BoardColumn key={column} dnd={dnd} id={column} cards={columns[column] ?? []} />
            ),
          )}
        </div>
      </div>
      <output data-state-text="">{treeText(nodes) + "|" + boardText(columns)}</output>
      <output data-drop-result="">{transfer}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<CrossSurface />);
}
