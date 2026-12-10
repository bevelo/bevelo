// Shared document-list fixture for comparing the ordinary tree projection with the
// editor-block target projection on identical layout and rows.

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { JSX } from "react";
import { createRoot } from "react-dom/client";
import { applyTreeDrop } from "@bevelo/dnd/apply";
import { treeZones } from "@bevelo/dnd/dom";
import { editorBlocks } from "@bevelo/dnd/editor-blocks";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDropZone } from "@bevelo/react/dnd";
import type { Dnd } from "@bevelo/react/dnd";
import { bench } from "../harness";
import { int } from "../data";

interface RowData {
  readonly id: string;
  readonly parent: string | null;
}

function rows(count: number): RowData[] {
  return Array.from({ length: count }, (_, i) => {
    const root = Math.floor(i / 10) * 10;
    return { id: `k${i}`, parent: i % 10 > 0 && i % 10 < 5 ? `k${root}` : null };
  });
}

const container = (key: string): boolean => Number(key.slice(1)) % 10 === 0;
const TREE = [treeZones(outline)] as const;
const EDITOR = [treeZones(outline), editorBlocks({ acceptsInterior: container })] as const;

function Row({ dnd, node }: { dnd: Dnd<"move">; node: RowData }): JSX.Element {
  const item = useDragItem(dnd, node.id);
  return (
    <li ref={item.ref} {...item.attrs} data-row={node.id} data-depth={node.parent === null ? 0 : 1}>
      {node.id}
    </li>
  );
}

function Document({ initial, plugins }: { initial: readonly RowData[]; plugins: typeof TREE | typeof EDITOR }): JSX.Element {
  const [nodes, setNodes] = useState(initial);
  const dnd = useDnd({
    plugins,
    onDrop: (result) =>
      setNodes((current) =>
        applyTreeDrop(current, result, {
          key: (node) => node.id,
          parentOf: (node) => node.parent,
          withParent: (node, parent) => ({ ...node, parent }),
        }),
      ),
  });
  const depths = useMemo(() => new Map(nodes.map((node) => [node.id, node.parent === null ? 0 : 1])), [nodes]);
  const zone = useDropZone(dnd, {
    id: "document",
    items: nodes.map((node) => node.id),
    tree: { indent: 24, depthOf: (id) => depths.get(id) ?? 0 },
  });
  useLayoutEffect(() => bench.commit(), []);
  useEffect(() => bench.publish({ list: nodes.map((node) => node.id) }), [nodes]);
  return (
    <ul ref={zone.ref} className="editor-document">
      {nodes.map((node) => (
        <Row key={node.id} dnd={dnd} node={node} />
      ))}
    </ul>
  );
}

export function mountDocument(editor: boolean): (root: HTMLElement, params: URLSearchParams) => Record<string, never> {
  return (root, params) => {
    createRoot(root).render(<Document initial={rows(int(params, "n", 1000))} plugins={editor ? EDITOR : TREE} />);
    return {};
  };
}
