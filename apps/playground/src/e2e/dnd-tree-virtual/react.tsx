// Browser proof for the shared sortable engine: a large variable-height tree in a real
// scroller, with tree projection, virtual retention and selection carry composed together.

import { inPlacePreview, treeZones } from "@bevelo/dnd/dom";
import { outline } from "@bevelo/dnd/tree";
import { createVirtualizer } from "@bevelo/virtual";
import type { Virtualizer } from "@bevelo/virtual";
import { createSortableEngine } from "../../../../../packages/core/src/bindings/sortable-dnd";
import type { SortableEngine } from "../../../../../packages/core/src/bindings/sortable-dnd";
import { applyTree, depthOf, treeOrder } from "../shared";
import type { TreeNode } from "../shared";

const ROOTS = 200;
const CHILDREN = 5;

function makeTree(): readonly TreeNode[] {
  return Array.from({ length: ROOTS }, (_, root) => [
    { id: `root-${root}`, parent: null },
    ...Array.from({ length: CHILDREN }, (_, child) => ({ id: `root-${root}-child-${child}`, parent: `root-${root}` })),
  ]).flat();
}

function heightOf(id: string): number {
  const numeric = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return 28 + (numeric % 3) * 12;
}

function facts(rows: readonly TreeNode[], ids: readonly string[]): string {
  return ids.map((id) => {
    const row = rows.find((node) => node.id === id);
    const siblings = rows.filter((node) => node.parent === row?.parent);
    return `${id}:${row?.parent ?? "root"}@${depthOf(rows, id)}#${siblings.findIndex((node) => node.id === id)}`;
  }).join(",");
}

export function mount(root: HTMLElement): void {
  let nodes = treeOrder([...makeTree()]);
  let rows = nodes;
  const watched = [rows[1]!.id, rows[2]!.id] as const;
  const selected = new Set<string>(watched);

  const zone = document.createElement("div");
  zone.dataset.zone = "tree-virtual";
  zone.className = "e2e-viewport";
  zone.tabIndex = 0;
  const content = document.createElement("div");
  content.className = "e2e-spacer";
  zone.append(content);
  const output = document.createElement("output");
  output.dataset.stateText = "";
  const metrics = document.createElement("output");
  metrics.dataset.metrics = "";
  const live = document.createElement("div");
  live.dataset.dndLive = "";
  live.style.position = "absolute";
  live.style.width = "1px";
  live.style.height = "1px";
  live.style.overflow = "hidden";
  root.append(zone, output, metrics, live);

  const virtualizer: Virtualizer = createVirtualizer({
    scroller: zone,
    count: rows.length,
    key: (index) => rows[index]?.id ?? `missing-${index}`,
    estimate: 40,
    overscan: 4,
    initialRect: { width: 320, height: 360 },
  });

  let engine: SortableEngine | undefined;
  let maxRenderMs = 0;
  const elements = new Map<string, HTMLElement>();

  function syncRows(): void {
    rows = treeOrder(nodes);
    virtualizer.update({
      scroller: zone,
      count: rows.length,
      key: (index) => rows[index]?.id ?? `missing-${index}`,
      estimate: 40,
      overscan: 4,
      initialRect: { width: 320, height: 360 },
    });
  }

  function render(snapshot = virtualizer.get()): void {
    const started = performance.now();
    content.style.height = `${snapshot.total}px`;
    const wanted = new Set(snapshot.items.map((item) => item.key));
    for (const [id, element] of elements) {
      if (wanted.has(id)) continue;
      element.remove();
      elements.delete(id);
    }
    for (const item of snapshot.items) {
      const row = rows[item.index];
      if (row === undefined) continue;
      let element = elements.get(item.key);
      const created = element === undefined;
      if (element === undefined) {
        element = document.createElement("div");
        element.dataset.key = item.key;
        element.dataset.id = item.key;
        element.tabIndex = 0;
        element.className = "e2e-drag-row";
        elements.set(item.key, element);
      }
      element.textContent = item.key;
      element.dataset.index = String(item.index);
      element.dataset.depth = String(depthOf(rows, item.key));
      element.style.top = `${item.start}px`;
      element.style.height = `${heightOf(item.key)}px`;
      element.style.paddingLeft = `${8 + depthOf(rows, item.key) * 24}px`;
      element.toggleAttribute("data-selected", selected.has(item.key));
      content.append(element);
      if (created) virtualizer.measure(element);
    }
    output.textContent = facts(rows, watched);
    engine?.sync();
    maxRenderMs = Math.max(maxRenderMs, performance.now() - started);
    metrics.textContent = `mounted=${String(elements.size)};render-ms=${maxRenderMs.toFixed(2)}`;
  }

  const settings = {
    disabled: false,
    handleOnly: false,
    preview: inPlacePreview,
    commitTimeoutMs: 250,
    board: false,
    selected: () => [...selected],
    plugins: [treeZones(outline)],
  } as const;

  engine = createSortableEngine({
    root: zone,
    zones: () => [{
      id: "tree",
      el: zone,
      items: rows.map((row) => row.id),
      axis: "y",
      source: virtualizer.source,
      tree: {
        indent: 24,
        depthOf: (id) => depthOf(rows, id),
        canNest: (parentId) => parentId === null || !parentId.includes("-child"),
      },
    }],
    rows: () => [...content.querySelectorAll<HTMLElement>("[data-id]")],
    settings: () => settings,
    announcer: () => live,
    change: () => undefined,
    drop(result) {
      nodes = applyTree(nodes, result);
      syncRows();
      render();
    },
  });

  virtualizer.subscribe(() => render());
  render();
}
