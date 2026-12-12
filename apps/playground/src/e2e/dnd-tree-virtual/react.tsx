// Pilot for the compositional tree architecture: bindTree, bindSelection, the live
// virtualizer and the public React dnd hooks share one large variable-height tree.

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { bindSelection, bindTree, emptySelection, treeCollection, treeRows } from "@bevelo/core";
import type { Selection, SelectionBinding, TreeBinding, TreeCollectionRow } from "@bevelo/core";
import { autoscroll, expandAfter, inPlacePreview, selection as dndSelection, treeZones, virtualZones } from "@bevelo/dnd/dom";
import type { SourceShape, TreeSpec, ZoneSpec } from "@bevelo/dnd/dom";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDropZone, type Dnd } from "@bevelo/react/dnd";
import { useVirtualizer, type VirtualizerHandle } from "@bevelo/react/virtual";
import { applyTree, depthOf, treeOrder } from "../shared";
import type { TreeNode } from "../shared";

const ROOTS = 120;
const CHILDREN = 4;
const GRANDCHILDREN = 2;
const INDENT = 24;
const INITIAL_EXPANDED = ["root-0", "root-0-child-0", "root-0-child-0-grand-0", "root-1"] as const;

interface PilotNode {
  readonly id: string;
  readonly parent: string | null;
  readonly children?: readonly PilotNode[];
}

type PilotDnd = Dnd<"move", ZoneSpec<SourceShape, { readonly tree?: TreeSpec }>>;

function makeTree(): readonly TreeNode[] {
  return Array.from({ length: ROOTS }, (_, root) => {
    const rootId = `root-${root}`;
    return [
      { id: rootId, parent: null },
      ...Array.from({ length: CHILDREN }, (_, child) => {
        const childId = `${rootId}-child-${child}`;
        return [
          { id: childId, parent: rootId },
          ...Array.from({ length: GRANDCHILDREN }, (_, grand) => {
            const grandId = `${childId}-grand-${grand}`;
            return [
              { id: grandId, parent: childId },
              ...(grand === 0 ? [{ id: `${grandId}-great-0`, parent: grandId }] : []),
            ];
          }).flat(),
        ];
      }).flat(),
    ];
  }).flat();
}

function heightOf(id: string): number {
  const numeric = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return 28 + (numeric % 3) * 12;
}

function nestedTree(nodes: readonly TreeNode[]): readonly PilotNode[] {
  const byParent = new Map<string | null, TreeNode[]>();
  for (const node of nodes) {
    const siblings = byParent.get(node.parent) ?? [];
    siblings.push(node);
    byParent.set(node.parent, siblings);
  }
  const build = (parent: string | null): readonly PilotNode[] =>
    (byParent.get(parent) ?? []).map((node) => {
      const children = build(node.id);
      return children.length === 0 ? { id: node.id, parent: node.parent } : { id: node.id, parent: node.parent, children };
    });
  return build(null);
}

function orderedSelection(selection: Selection, rows: readonly TreeCollectionRow<PilotNode>[]): readonly string[] {
  const chosen = new Set(selection.ids);
  return rows.map((row) => row.id).filter((id) => chosen.has(id));
}

function nodeFacts(nodes: readonly TreeNode[], id: string): string {
  const node = nodes.find((entry) => entry.id === id);
  if (node === undefined) return "missing";
  const siblings = nodes.filter((entry) => entry.parent === node.parent);
  return `${id}:${node.parent ?? "root"}@${String(depthOf(nodes, id))}#${String(siblings.findIndex((entry) => entry.id === id))}`;
}

function Row({
  dnd,
  row,
  top,
  measure,
}: {
  readonly dnd: PilotDnd;
  readonly row: TreeCollectionRow<PilotNode>;
  readonly top: number;
  readonly measure: (el: Element | null) => void;
}) {
  const item = useDragItem(dnd, row.id);
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      measure(el);
      return item.ref(el);
    },
    [measure, item.ref],
  );
  return (
    <div
      ref={ref}
      data-key={row.id}
      data-tree-row=""
      data-index={row.index}
      data-depth={row.depth - 1}
      className="e2e-drag-row e2e-tree-virtual-row"
      style={{ top, height: heightOf(row.id), paddingLeft: 8 + (row.depth - 1) * INDENT }}
    >
      {row.expandable ? (
        <button type="button" data-tree-toggle="" className="e2e-tree-toggle" aria-label={`Toggle ${row.id}`}>
          {row.expanded ? "▾" : "▸"}
        </button>
      ) : (
        <span className="e2e-tree-toggle-spacer" aria-hidden="true" />
      )}
      <span className="e2e-tree-label">{row.id}</span>
      <button ref={item.handleRef} {...item.attrs} type="button" data-handle="" className="e2e-handle" aria-label={"Move " + row.id}>
        ⠿
      </button>
    </div>
  );
}

function useTreeBindings({
  viewport,
  nested,
  expanded,
  rows,
  list,
  setExpanded,
  setSelection,
}: {
  readonly viewport: RefObject<HTMLDivElement | null>;
  readonly nested: readonly PilotNode[];
  readonly expanded: readonly string[];
  readonly rows: readonly TreeCollectionRow<PilotNode>[];
  readonly list: VirtualizerHandle;
  readonly setExpanded: (ids: readonly string[]) => void;
  readonly setSelection: (selection: Selection) => void;
}) {
  const tree = useRef<TreeBinding<PilotNode> | undefined>(undefined);
  const selectionBinding = useRef<SelectionBinding | undefined>(undefined);
  const selectionValue = useRef<Selection>(emptySelection);
  const nestedRef = useRef(nested);
  const expandedRef = useRef(expanded);
  const rowsRef = useRef(rows);
  const listRef = useRef(list);
  nestedRef.current = nested;
  expandedRef.current = expanded;
  rowsRef.current = rows;
  listRef.current = list;

  useLayoutEffect(() => {
    const element = viewport.current;
    if (element === null) return;
    let retention: { readonly id: string; readonly release: () => void } | undefined;
    const retainFocus = (id: string): void => {
      if (retention?.id === id) return;
      retention?.release();
      retention = { id, release: listRef.current.retain([id]) };
    };
    const revealFocus = (id: string): void => {
      retainFocus(id);
      listRef.current.scrollToKey(id, { align: "auto" });
    };

    const treeBinding = bindTree<PilotNode>(element, {
      items: () => nestedRef.current,
      expanded: () => expandedRef.current,
      scrollFocused: false,
      toggleOnBranchClick: false,
      itemSelector: "[data-tree-row]",
      idFor: (row) => row.getAttribute("data-key") ?? "",
      label: "Pages",
      onExpandedChange: (ids) => setExpanded(ids),
    });
    const selection = bindSelection(element, {
      itemSelector: "[data-tree-row]",
      idFor: (row) => row.getAttribute("data-key") ?? "",
      mode: "multiple",
      order: () => rowsRef.current.map((row) => row.id),
      ignore: "[data-tree-toggle],[data-handle]",
      onChange: (next) => {
        selectionValue.current = next;
        setSelection(next);
      },
    });
    tree.current = treeBinding;
    selectionBinding.current = selection;

    const afterKeydown = (event: KeyboardEvent): void => {
      if (!event.defaultPrevented) return;
      const id = treeBinding.focusedId();
      if (id !== undefined) revealFocus(id);
    };
    const afterFocusIn = (event: FocusEvent): void => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest("[data-tree-row]");
      const id = row?.getAttribute("data-key");
      if (id !== null && id !== undefined) retainFocus(id);
    };
    const afterFocusOut = (event: FocusEvent): void => {
      const next = event.relatedTarget;
      if (next instanceof Node && element.contains(next)) return;
      if (next !== null) {
        retention?.release();
        retention = undefined;
      }
    };
    element.addEventListener("keydown", afterKeydown);
    element.addEventListener("focusin", afterFocusIn);
    element.addEventListener("focusout", afterFocusOut);
    treeBinding.refresh();
    selection.sync();
    return () => {
      element.removeEventListener("keydown", afterKeydown);
      element.removeEventListener("focusin", afterFocusIn);
      element.removeEventListener("focusout", afterFocusOut);
      retention?.release();
      selection.release();
      treeBinding.dispose();
      tree.current = undefined;
      selectionBinding.current = undefined;
    };
  }, [viewport, setExpanded, setSelection]);

  useLayoutEffect(() => {
    tree.current?.refresh();
    selectionBinding.current?.sync();
  });

  return { tree, selectionValue };
}

function VirtualTree() {
  const [nodes, setNodes] = useState<readonly TreeNode[]>(() => treeOrder(makeTree()));
  const [expanded, setExpandedState] = useState<readonly string[]>(INITIAL_EXPANDED);
  const [selection, setSelection] = useState<Selection>(emptySelection);
  const [dropText, setDropText] = useState("");
  const viewport = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const nested = useMemo(() => nestedTree(nodes), [nodes]);
  const collection = useMemo(() => treeCollection(nested), [nested]);
  const rows = useMemo(() => treeRows(collection, expanded), [collection, expanded]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const list = useVirtualizer({
    scroller: () => viewport.current,
    element: () => content.current,
    count: rows.length,
    key: (index) => rows[index]?.id ?? `missing-${index}`,
    estimate: (index) => heightOf(rows[index]?.id ?? ""),
    overscan: 4,
    initialRect: { width: 320, height: 360 },
  });

  const setExpanded = useCallback((ids: readonly string[]) => setExpandedState([...ids]), []);
  const { tree, selectionValue } = useTreeBindings({ viewport, nested, expanded, rows, list, setExpanded, setSelection });

  const selectedForDrag = useCallback(() => orderedSelection(selectionValue.current, rowsRef.current), [selectionValue]);
  const plugins = useMemo(
    () => [virtualZones(), autoscroll(), treeZones(outline), dndSelection(selectedForDrag)] as const,
    [selectedForDrag],
  );
  const dnd = useDnd({
    plugins,
    preview: inPlacePreview,
    label: (id) => id,
    onDrop: (result) => {
      setDropText(`${result.ids.join("+")}->${result.to.parentId ?? "root"}#${result.to.before ?? "end"}@${String(result.depth)}`);
      setNodes((current) => applyTree(current, result));
    },
  });
  const expandHovered = useMemo(() => expandAfter(250, (key) => tree.current?.expand(key)), [tree]);
  const zone = useDropZone(dnd, {
    id: "tree",
    source: list.source,
    tree: {
      indent: INDENT,
      depthOf: (id) => depthOf(nodesRef.current, id),
      canNest: (parentId) => parentId === null || depthOf(nodesRef.current, parentId) < 3,
      expand: expandHovered,
    },
  });
  const zoneRef = useCallback(
    (el: HTMLDivElement | null) => {
      viewport.current = el;
      return zone.ref(el);
    },
    [zone.ref],
  );

  const selectedPreview = selection.ids.length <= 3 ? selection.ids.join(",") : `${selection.ids[0] ?? ""}…${selection.ids[selection.ids.length - 1] ?? ""}`;
  const metrics = `logical=${String(rows.length)};mounted=${String(list.items.length)};expanded=${String(expanded.length)};selected=${String(selection.ids.length)}`;
  return (
    <>
      <div ref={zoneRef} data-zone="tree-virtual" className="e2e-viewport" aria-multiselectable="true">
        <div ref={content} className="e2e-spacer" style={{ height: list.total }}>
          {zone.placeholder !== null ? (
            <div aria-hidden="true" data-drop-placeholder="" className="e2e-drop-placeholder e2e-drop-placeholder-virtual" style={{ top: zone.placeholder.start, height: zone.placeholder.size }} />
          ) : null}
          {list.items.map((item) => {
            const row = rows[item.index];
            return row === undefined ? null : <Row key={row.id} dnd={dnd} row={row} top={item.start} measure={list.measure} />;
          })}
        </div>
      </div>
      <output data-state-text="">{nodes.filter((node) => node.parent === null).map((node) => node.id).join(",")}</output>
      <output data-node-facts="">{nodeFacts(nodes, "root-0-child-3")}</output>
      <output data-selection-text="">{selectedPreview}</output>
      <output data-drop-result="">{dropText}</output>
      <output data-metrics="">{metrics}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<VirtualTree />);
}
