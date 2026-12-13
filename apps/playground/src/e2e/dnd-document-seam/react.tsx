import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { createRoot } from "react-dom/client";
import { autoscroll, treeZones, virtualZones } from "@bevelo/dnd/dom";
import type { DndPlugin, SourceShape, TreeSpec, ZoneSpec } from "@bevelo/dnd/dom";
import { editorBlocks } from "@bevelo/dnd/editor-blocks";
import { entityZones } from "@bevelo/dnd/entities";
import type { EntityZoneRank } from "@bevelo/dnd/entities";
import type { Carry, DragState, DropResult, DropTarget, EntityIdentity, GapTarget, Placement, Root } from "@bevelo/dnd/state";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDragState, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer } from "@bevelo/react/virtual";
import type { TrackSource } from "@bevelo/runtime";
import { label, TREE_INDENT } from "../shared";

const ROOT_ZONE = "document-root";
const CALLOUT_ZONE = "scope-callout";
const LANE_A_ZONE = "scope-lane-a";
const LANE_B_ZONE = "scope-lane-b";
const BOARD_ZONE = "board-inbox";
const DOCUMENT_SCOPES = [ROOT_ZONE, CALLOUT_ZONE, LANE_A_ZONE, LANE_B_ZONE] as const;
type DocumentZoneId = (typeof DOCUMENT_SCOPES)[number];

const ZONE_OWNER: Record<DocumentZoneId, string | null> = {
  [ROOT_ZONE]: null,
  [CALLOUT_ZONE]: "callout",
  [LANE_A_ZONE]: "lane-a",
  [LANE_B_ZONE]: "lane-b",
};
const OWNER_ZONE = new Map<string, DocumentZoneId>([
  ["callout", CALLOUT_ZONE],
  ["lane-a", LANE_A_ZONE],
  ["lane-b", LANE_B_ZONE],
]);

const ROOT_SCOPE_TOKEN = "root";
const BLOCK_ENTITY = { type: "block", scope: "page-1" } as const;
const CARD_ENTITY = { type: "board-card", scope: "board-1" } as const;
const BOARD_ENTITY = { type: "board-column", scope: "board-1" } as const;
const ROOT_ENTITY = { type: "document", scope: ROOT_SCOPE_TOKEN } as const;

const FILLERS = Array.from({ length: 56 }, (_, index) => "filler-" + String(index));

interface DocumentState {
  readonly scopes: Record<DocumentZoneId, readonly string[]>;
  readonly parents: Readonly<Record<string, string | null>>;
  readonly types: Readonly<Record<string, string>>;
}

type ScopeMap = Record<DocumentZoneId, readonly string[]>;

const INITIAL_TYPES: Record<string, string> = {
  intro: "paragraph",
  callout: "callout",
  columns: "columns",
  payload: "paragraph",
  after: "paragraph",
  note: "paragraph",
  toggle: "toggle",
  "toggle-child": "paragraph",
  "lane-a-one": "paragraph",
  "lane-a": "lane",
  "lane-b": "lane",
};
for (const filler of FILLERS) INITIAL_TYPES[filler] = "paragraph";

const INITIAL_DOCUMENT: DocumentState = {
  scopes: {
    [ROOT_ZONE]: ["intro", "callout", "columns", "payload", "after", ...FILLERS],
    [CALLOUT_ZONE]: ["note", "toggle", "toggle-child"],
    [LANE_A_ZONE]: ["lane-a-one"],
    [LANE_B_ZONE]: [],
  },
  parents: {
    note: null,
    toggle: null,
    "toggle-child": "toggle",
    "lane-a-one": null,
  },
  types: INITIAL_TYPES,
};

type CrossDnd = Dnd<"move", ZoneSpec<SourceShape, { readonly tree?: TreeSpec }>>;

function zoneEntity(zone: DocumentZoneId): EntityIdentity {
  const owner = ZONE_OWNER[zone];
  return owner === null ? ROOT_ENTITY : { type: "document", scope: owner };
}

function acceptsInterior(key: string): boolean {
  return key === "callout" || key === "toggle";
}

function parentInScope(parents: Readonly<Record<string, string | null>>, ids: readonly string[], id: string): string | null {
  const parent = parents[id] ?? null;
  return parent !== null && ids.includes(parent) ? parent : null;
}

function orderScope(ids: readonly string[], parents: Readonly<Record<string, string | null>>): string[] {
  const out: string[] = [];
  const visit = (parent: string | null): void => {
    for (const id of ids) {
      if (parentInScope(parents, ids, id) !== parent) continue;
      out.push(id);
      visit(id);
    }
  };
  visit(null);
  return out;
}

function depthInScope(ids: readonly string[], parents: Readonly<Record<string, string | null>>, id: string): number {
  let depth = 0;
  for (let at = parentInScope(parents, ids, id); at !== null; at = parentInScope(parents, ids, at)) depth += 1;
  return depth;
}

function flowChildrenOf(state: DocumentState, id: string): string[] {
  return Object.entries(state.parents)
    .filter(([, parent]) => parent === id)
    .map(([child]) => child)
    .filter((child) => state.types[child] !== undefined);
}

function flowSubtreeOf(state: DocumentState, id: string): string[] {
  const out: string[] = [];
  const visit = (at: string): void => {
    for (const child of flowChildrenOf(state, at)) {
      out.push(child);
      visit(child);
    }
  };
  visit(id);
  return out;
}

function descendantsOf(state: DocumentState, id: string): string[] {
  const out = new Set(flowSubtreeOf(state, id));
  const owned = OWNER_ZONE.get(id);
  if (owned !== undefined) {
    for (const child of state.scopes[owned]) {
      out.add(child);
      for (const descendant of flowSubtreeOf(state, child)) out.add(descendant);
    }
  }
  if (id === "columns") {
    out.add("lane-a");
    out.add("lane-b");
    for (const zone of [LANE_A_ZONE, LANE_B_ZONE] as const) {
      for (const child of state.scopes[zone]) {
        out.add(child);
        for (const descendant of flowSubtreeOf(state, child)) out.add(descendant);
      }
    }
  }
  return [...out];
}

function orderedDocumentIds(state: DocumentState): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  const emitFlow = (scope: DocumentZoneId, id: string): void => {
    push(id);
    for (const child of orderScope(state.scopes[scope], state.parents).filter((candidate) => parentInScope(state.parents, state.scopes[scope], candidate) === id)) {
      emitFlow(scope, child);
    }
  };
  const emitScope = (scope: DocumentZoneId): void => {
    for (const id of orderScope(state.scopes[scope], state.parents).filter((candidate) => parentInScope(state.parents, state.scopes[scope], candidate) === null)) {
      emitFlow(scope, id);
    }
  };
  for (const id of orderScope(state.scopes[ROOT_ZONE], state.parents).filter((candidate) => parentInScope(state.parents, state.scopes[ROOT_ZONE], candidate) === null)) {
    emitFlow(ROOT_ZONE, id);
    if (id === "callout") emitScope(CALLOUT_ZONE);
    if (id === "columns") {
      emitScope(LANE_A_ZONE);
      emitScope(LANE_B_ZONE);
    }
  }
  for (const scope of DOCUMENT_SCOPES) for (const id of state.scopes[scope]) push(id);
  return out;
}

function normalizedSelection(state: DocumentState, selected: ReadonlySet<string>): string[] {
  const order = orderedDocumentIds(state);
  return order.filter((id) => {
    if (!selected.has(id)) return false;
    for (const other of selected) {
      if (other !== id && descendantsOf(state, other).includes(id)) return false;
    }
    return true;
  });
}

function documentCarry(options: {
  readonly selected: () => readonly string[];
  readonly descendantsOf: (id: string) => readonly string[];
  readonly orderOf: (id: string) => number;
}): DndPlugin {
  return {
    ids: options.selected,
    carry(layout, ids, primary): Carry {
      const explicit = [...new Set(ids.includes(primary) ? ids : [primary])];
      const roots: Root[] = [];
      for (const zone of layout.zones) {
        for (const key of explicit) {
          if (roots.some((root) => root.key === key)) continue;
          const index = zone.track.indexOf(key);
          if (index >= 0) roots.push({ key, zone, index });
        }
      }
      roots.sort((a, b) => options.orderOf(a.key) - options.orderOf(b.key));
      const carried = new Set(explicit);
      for (const key of explicit) for (const descendant of options.descendantsOf(key)) carried.add(descendant);
      return { roots, carried: [...carried], height: 0 };
    },
  };
}

const rank: EntityZoneRank = (source, target) => {
  if (target?.type === "document" && target.scope !== undefined && target.scope !== ROOT_SCOPE_TOKEN && source?.carried.includes(target.scope)) return null;
  if (source?.entity?.type === "block" && target?.type === "board-column") return 0;
  if ((source?.entity?.type === "block" || source?.entity?.type === "board-card") && target?.type === "document") return 1;
  if (source?.entity?.type === "board-card" && target?.type === "board-column" && target.scope === source.entity.scope) return 0;
  return null;
};

function gapPlacement(target: DropTarget): Placement | null {
  return target.kind === "gap" ? target.placement : null;
}

function gapFacts(target: DropTarget): GapTarget["facts"] {
  return target.kind === "gap" ? target.facts : undefined;
}

function intentText(zone: string, placement: Placement | null, facts: GapTarget["facts"]): string {
  if (facts !== undefined) return facts.key + ":" + facts.edge;
  if (placement?.before != null) return placement.before + ":before";
  if (placement?.parentId != null) return placement.parentId + ":into";
  const owner = (ZONE_OWNER as Record<string, string | null>)[zone];
  if (owner != null) return owner + ":into";
  return "document:end";
}

function resultText(result: DropResult<"move">): string {
  return result.ids.join("+") + "@" + result.zone + ":" + intentText(result.zone, result.to, result.facts);
}

function liveText(state: DragState<"move">): string {
  if (state.phase !== "dragging") return "idle";
  if (state.target === null) return "none";
  const placement = gapPlacement(state.target);
  return intentText(state.target.zoneId, placement, gapFacts(state.target));
}

function scopeText(state: DocumentState, board: readonly string[]): string {
  const documentPart = DOCUMENT_SCOPES.map((scope) => scope + ":" + orderScope(state.scopes[scope], state.parents).join(",")).join("|");
  return documentPart + "|" + BOARD_ZONE + ":" + board.join(",");
}

function flowMoveSet(state: DocumentState, ids: readonly string[]): Set<string> {
  const moving = new Set(ids);
  for (const id of ids) for (const descendant of flowSubtreeOf(state, id)) moving.add(descendant);
  return moving;
}

function removeFromScopes(scopes: ScopeMap, moving: ReadonlySet<string>): ScopeMap {
  return {
    [ROOT_ZONE]: scopes[ROOT_ZONE].filter((id) => !moving.has(id)),
    [CALLOUT_ZONE]: scopes[CALLOUT_ZONE].filter((id) => !moving.has(id)),
    [LANE_A_ZONE]: scopes[LANE_A_ZONE].filter((id) => !moving.has(id)),
    [LANE_B_ZONE]: scopes[LANE_B_ZONE].filter((id) => !moving.has(id)),
  };
}

function isDocumentZone(zone: string): zone is DocumentZoneId {
  return (DOCUMENT_SCOPES as readonly string[]).includes(zone);
}

function applyDocumentDrop(state: DocumentState, result: DropResult<"move">): DocumentState {
  if (!isDocumentZone(result.zone)) return state;
  const moving = flowMoveSet(state, result.ids);
  const scopes = removeFromScopes(state.scopes, moving);
  const target = [...scopes[result.zone]];
  const insertAt = result.to.before === null ? -1 : target.indexOf(result.to.before);
  const roots = result.ids.filter((id, index) => result.ids.indexOf(id) === index);
  const additions: string[] = [];
  for (const id of roots) {
    additions.push(id);
    for (const descendant of flowSubtreeOf(state, id)) {
      if (!moving.has(descendant) || result.ids.includes(descendant)) continue;
      additions.push(descendant);
    }
  }
  if (insertAt < 0) target.push(...additions);
  else target.splice(insertAt, 0, ...additions);
  const parents: Record<string, string | null> = { ...state.parents };
  for (const id of roots) parents[id] = result.to.parentId;
  const types: Record<string, string> = { ...state.types };
  for (const id of result.ids) types[id] ??= "paragraph";
  return {
    scopes: { ...scopes, [result.zone]: target },
    parents,
    types,
  };
}

function removeFromDocument(state: DocumentState, ids: readonly string[]): DocumentState {
  const moving = new Set(ids);
  for (const id of ids) for (const descendant of descendantsOf(state, id)) moving.add(descendant);
  return { ...state, scopes: removeFromScopes(state.scopes, moving) };
}

function seedMissingDocumentRows(state: DocumentState, ids: readonly string[]): DocumentState {
  const missing = ids.filter((id) => state.types[id] === undefined);
  if (missing.length === 0) return state;
  const types: Record<string, string> = { ...state.types };
  for (const id of missing) types[id] = "paragraph";
  return { ...state, types };
}

function insertBoardItems(board: readonly string[], result: DropResult<"move">): string[] {
  const moving = new Set(result.ids);
  const found = result.ids.filter((id) => board.includes(id));
  const rest = board.filter((id) => !moving.has(id));
  const missing = result.ids.filter((id) => !found.includes(id));
  const inserted = [...found, ...missing];
  const at = result.to.before === null ? -1 : rest.indexOf(result.to.before);
  return at < 0 ? [...rest, ...inserted] : [...rest.slice(0, at), ...inserted, ...rest.slice(at)];
}

function editorTrackSource(source: TrackSource, width: RefObject<number>): TrackSource {
  return {
    retain: (keys) => source.retain(keys),
    reveal: (index) => source.reveal(index),
    origin: () => source.origin(),
    track() {
      const base = source.track();
      return {
        ...base,
        rectOf(index: number) {
          return { x: 0, y: base.startOf(index), width: width.current, height: base.sizeOf(index) };
        },
      };
    },
  };
}

function useFloatingBlockHandle(dnd: CrossDnd, dragActive: boolean) {
  const [handle, setHandle] = useState<{ readonly id: string; readonly x: number; readonly y: number } | null>(null);
  const element = useRef<HTMLButtonElement | null>(null);
  const handleId = handle?.id ?? null;
  useLayoutEffect(() => {
    const el = element.current;
    if (el === null || handleId === null) return;
    return dnd.handle(handleId, el);
  }, [dnd, handleId]);
  const show = useCallback(
    (id: string, row: HTMLElement) => {
      if (dragActive) return;
      const rect = row.getBoundingClientRect();
      setHandle({ id, x: rect.left - 28, y: rect.top + 4 });
    },
    [dragActive],
  );
  const pressed = useDragState(dnd, (state) => state.phase !== "idle" && handleId !== null && state.source.primary === handleId);
  const view = handle === null ? null : (
    <button
      ref={element}
      type="button"
      data-floating-handle=""
      data-dnd-handle=""
      data-for-block={handle.id}
      aria-label={"Move " + handle.id}
      tabIndex={0}
      aria-roledescription="draggable"
      aria-describedby={dnd.instructionsId}
      aria-pressed={pressed}
      className="e2e-document-floating-handle"
      style={{ left: handle.x, top: handle.y }}
    >
      ⠿
    </button>
  );
  return { show, view };
}

function BlockRow({
  dnd,
  id,
  depth,
  state,
  selected,
  onSelect,
  onHover,
  selectedIds,
  virtualTop,
  measure,
}: {
  readonly dnd: CrossDnd;
  readonly id: string;
  readonly depth: number;
  readonly state: DocumentState;
  readonly selected: boolean;
  readonly onSelect: (id: string) => void;
  readonly onHover: (id: string, row: HTMLElement) => void;
  readonly selectedIds: ReadonlySet<string>;
  readonly virtualTop?: number;
  readonly measure?: (el: Element | null) => void;
}) {
  const item = useDragItem(dnd, id, { entity: BLOCK_ENTITY });
  const edge = useDragState(dnd, (drag) => {
    if (drag.phase !== "dragging" || drag.target === null || drag.target.kind !== "gap" || drag.target.facts?.key !== id) return "";
    return drag.target.facts.edge;
  });
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      if (el === null) return;
      measure?.(el);
      const unregister = item.ref(el);
      return () => {
        measure?.(null);
        if (typeof unregister === "function") unregister();
      };
    },
    [item.ref, measure],
  );
  const type = state.types[id] ?? "paragraph";
  return (
    <div
      ref={ref}
      data-key={id}
      data-depth={depth}
      data-selected={selected ? "" : undefined}
      data-dragging={item.dragging ? "" : undefined}
      data-drop-edge={edge === "" ? undefined : edge}
      className={virtualTop === undefined ? "e2e-document-scope-row" : "e2e-document-row"}
      style={virtualTop === undefined ? undefined : { top: virtualTop }}
      onPointerEnter={(event) => onHover(id, event.currentTarget)}
    >
      <button type="button" data-block-select="" className="e2e-document-row-select" onClick={() => onSelect(id)}>
        {id}
      </button>
      {id === "callout" ? <ScopedSurface dnd={dnd} zone={CALLOUT_ZONE} state={state} onSelect={onSelect} onHover={onHover} selectedIds={selectedIds} /> : null}
      {id === "columns" ? (
        <div className="e2e-document-lanes">
          <ScopedSurface dnd={dnd} zone={LANE_A_ZONE} state={state} onSelect={onSelect} onHover={onHover} selectedIds={selectedIds} />
          <ScopedSurface dnd={dnd} zone={LANE_B_ZONE} state={state} onSelect={onSelect} onHover={onHover} selectedIds={selectedIds} />
        </div>
      ) : null}
      {type === "columns" || type === "callout" ? null : <span className="e2e-document-row-spacer" />}
    </div>
  );
}

function ScopedSurface({
  dnd,
  zone,
  state,
  onSelect,
  onHover,
  selectedIds,
}: {
  readonly dnd: CrossDnd;
  readonly zone: Exclude<DocumentZoneId, typeof ROOT_ZONE>;
  readonly state: DocumentState;
  readonly onSelect: (id: string) => void;
  readonly onHover: (id: string, row: HTMLElement) => void;
  readonly selectedIds: ReadonlySet<string>;
}) {
  const ordered = orderScope(state.scopes[zone], state.parents);
  const dropZone = useDropZone(dnd, {
    id: zone,
    items: ordered,
    hitPoint: "pointer",
    entity: zoneEntity(zone),
    tree: { indent: TREE_INDENT, depthOf: (id: string) => depthInScope(ordered, state.parents, id) },
  });
  return (
    <div ref={dropZone.ref} data-zone={zone} data-over={dropZone.over ? "" : undefined} className="e2e-document-scope">
      {ordered.map((id) => (
        <ScopedBlock key={id} dnd={dnd} id={id} depth={depthInScope(ordered, state.parents, id)} selected={selectedIds.has(id)} onSelect={onSelect} onHover={onHover} />
      ))}
      {ordered.length === 0 ? <div className="e2e-document-empty-scope">empty lane</div> : null}
    </div>
  );
}

function ScopedBlock({
  dnd,
  id,
  depth,
  selected,
  onSelect,
  onHover,
}: {
  readonly dnd: CrossDnd;
  readonly id: string;
  readonly depth: number;
  readonly selected: boolean;
  readonly onSelect: (id: string) => void;
  readonly onHover: (id: string, row: HTMLElement) => void;
}) {
  const item = useDragItem(dnd, id, { entity: BLOCK_ENTITY });
  const edge = useDragState(dnd, (drag) => {
    if (drag.phase !== "dragging" || drag.target === null || drag.target.kind !== "gap" || drag.target.facts?.key !== id) return "";
    return drag.target.facts.edge;
  });
  return (
    <div
      ref={item.ref}
      data-key={id}
      data-depth={depth}
      data-selected={selected ? "" : undefined}
      data-dragging={item.dragging ? "" : undefined}
      data-drop-edge={edge === "" ? undefined : edge}
      className="e2e-document-scope-row"
      onPointerEnter={(event) => onHover(id, event.currentTarget)}
    >
      <button type="button" data-block-select="" className="e2e-document-row-select" onClick={() => onSelect(id)}>
        {id}
      </button>
    </div>
  );
}

function BoardCard({ dnd, id }: { readonly dnd: CrossDnd; readonly id: string }) {
  const item = useDragItem(dnd, id, { entity: CARD_ENTITY });
  return (
    <div ref={item.ref} data-key={id} className="e2e-document-board-card">
      <span ref={item.handleRef} {...item.attrs} data-handle="" data-dnd-handle="" className="e2e-handle" aria-label={"Move " + id}>
        ⠿
      </span>
      <span>{id}</span>
    </div>
  );
}

function DocumentSeam() {
  const [documentState, setDocumentState] = useState<DocumentState>(INITIAL_DOCUMENT);
  const [board, setBoard] = useState<readonly string[]>(["card-1", "card-2"]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [drop, setDrop] = useState("");
  const documentRef = useRef(documentState);
  documentRef.current = documentState;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const width = useRef(360);
  const rootScroller = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);

  const plugins = useMemo(
    () => [
      virtualZones({ retain: "primary" }),
      autoscroll(),
      entityZones({ rank, mainAxisOverflow: "sequence" }),
      treeZones(outline),
      editorBlocks({ acceptsInterior, lateralWrap: true }),
      documentCarry({
        selected: () => normalizedSelection(documentRef.current, selectedRef.current),
        descendantsOf: (id) => descendantsOf(documentRef.current, id),
        orderOf: (id) => orderedDocumentIds(documentRef.current).indexOf(id),
      }),
    ] as const,
    [],
  );
  const dnd = useDnd({
    plugins,
    activation(event) {
      return (event.currentTarget as HTMLElement).hasAttribute("data-dnd-handle") ? { distance: 4 } : null;
    },
    label,
    onDrop: (result) => {
      setDrop(resultText(result));
      setSelected(new Set());
      if (result.zone === BOARD_ZONE) {
        const moving = flowMoveSet(documentRef.current, result.ids);
        setDocumentState((current) => removeFromDocument(current, result.ids));
        setBoard((current) => {
          const withoutMoving = current.filter((id) => !moving.has(id));
          return insertBoardItems(withoutMoving, result);
        });
        return;
      }
      if (isDocumentZone(result.zone)) {
        setBoard((current) => current.filter((id) => !result.ids.includes(id)));
        setDocumentState((current) => applyDocumentDrop(seedMissingDocumentRows(current, result.ids), result));
      }
    },
  });

  const rootIds = orderScope(documentState.scopes[ROOT_ZONE], documentState.parents);
  const list = useVirtualizer({
    scroller: () => rootScroller.current,
    count: rootIds.length,
    key: (index) => rootIds[index] ?? String(index),
    estimate: (index) => (rootIds[index] === "callout" || rootIds[index] === "columns" ? 110 : 42),
    overscan: 4,
  });
  useLayoutEffect(() => {
    width.current = content.current?.clientWidth ?? width.current;
  });
  const rootSource = useMemo(() => editorTrackSource(list.source, width), [list.source]);
  const rootZone = useDropZone(dnd, {
    id: ROOT_ZONE,
    source: rootSource,
    hitPoint: "pointer",
    entity: ROOT_ENTITY,
    tree: { indent: TREE_INDENT, depthOf: (id: string) => depthInScope(rootIds, documentState.parents, id) },
  });
  const rootRef = useCallback(
    (el: HTMLDivElement | null) => {
      rootScroller.current = el;
      return rootZone.ref(el);
    },
    [rootZone.ref],
  );
  const dragActive = useDragState(dnd, (state) => state.phase !== "idle");
  const live = useDragState(dnd, liveText);
  const floating = useFloatingBlockHandle(dnd, dragActive);

  const toggleSelect = useCallback((id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const boardZone = useDropZone(dnd, { id: BOARD_ZONE, items: board, entity: BOARD_ENTITY });

  return (
    <>
      <div className="e2e-document-seam">
        <div ref={rootRef} data-zone={ROOT_ZONE} data-over={rootZone.over ? "" : undefined} className="e2e-document-viewport">
          <div ref={content} className="e2e-document-spacer" style={{ height: list.total }}>
            {rootZone.placeholder !== null ? <div data-drop-placeholder="" className="e2e-document-placeholder" style={{ top: rootZone.placeholder.start, height: rootZone.placeholder.size }} /> : null}
            {list.items.map((row) => {
              const id = rootIds[row.index];
              return id === undefined ? null : (
                <BlockRow
                  key={id}
                  dnd={dnd}
                  id={id}
                  depth={depthInScope(rootIds, documentState.parents, id)}
                  state={documentState}
                  selected={selected.has(id)}
                  onSelect={toggleSelect}
                  onHover={floating.show}
                  selectedIds={selected}
                  virtualTop={row.start}
                  measure={list.measure}
                />
              );
            })}
          </div>
        </div>
        <div ref={boardZone.ref} data-zone={BOARD_ZONE} data-over={boardZone.over ? "" : undefined} className="e2e-document-board">
          {board.map((id) => (
            <BoardCard key={id} dnd={dnd} id={id} />
          ))}
        </div>
      </div>
      {floating.view}
      <output data-state-text="">{scopeText(documentState, board)}</output>
      <output data-drop-result="">{drop}</output>
      <output data-live-intent="">{live}</output>
      <output data-metrics="">mounted={list.items.length} root={rootIds.length}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<DocumentSeam />);
}
