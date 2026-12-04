// The core tree reorder binding (bindTreeReorder) over host-rendered treeitem rows: the
// component-level tree reorder every adapter's tree uses, driven without a framework.
import { bindTreeReorder, moveTreeNode } from "@bevelo/core";

interface Node {
  readonly id: string;
  readonly children?: readonly Node[];
}

const INITIAL: readonly Node[] = [{ id: "a", children: [{ id: "a1" }] }, { id: "b", children: [] }, { id: "c", children: [] }, { id: "d" }];

function flatten(nodes: readonly Node[], depth = 0): { readonly node: Node; readonly depth: number }[] {
  return nodes.flatMap((node) => [{ node, depth }, ...flatten(node.children ?? [], depth + 1)]);
}

export function mount(root: HTMLElement): void {
  let items = INITIAL;
  const tree = document.createElement("div");
  tree.setAttribute("role", "tree");
  tree.setAttribute("aria-label", "Outline");
  tree.dataset.zone = "tree";
  tree.className = "e2e-zone";
  const output = document.createElement("output");
  output.dataset.stateText = "";
  const render = (): void => {
    tree.replaceChildren(
      ...flatten(items).map(({ node, depth }) => {
        const row = document.createElement("div");
        row.setAttribute("role", "treeitem");
        row.setAttribute("aria-level", String(depth + 1));
        if (node.children !== undefined) row.setAttribute("aria-expanded", "true");
        row.tabIndex = 0;
        row.dataset.id = node.id;
        row.dataset.key = node.id;
        row.dataset.depth = String(depth);
        row.className = "e2e-row";
        row.textContent = node.id;
        return row;
      }),
    );
    output.textContent = flatten(items)
      .map(({ node, depth }) => node.id + "@" + String(depth))
      .join(",");
  };
  render();
  root.append(tree, output);
  const binding = bindTreeReorder(tree, {
    items: () => items,
    onMove(request) {
      const focused = request.id;
      items = moveTreeNode(items, request);
      render();
      binding.refresh();
      tree.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus();
    },
  });
}
