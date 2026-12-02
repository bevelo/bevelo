import "@bevelo/web/elements/tree";
import type { TreeItem } from "@bevelo/core";
import type { TreeLoadChildren } from "@bevelo/web";

const top = ["users", "orders", "archive"];
let archiveAsked = false;

async function fetchChildren(id: string, signal: AbortSignal): Promise<TreeItem[]> {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, 800);
    signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)));
  });
  if (id === "archive" && !archiveAsked) {
    archiveAsked = true;
    throw new Error("Network error");
  }
  return Array.from({ length: 3 }, (_, index) => ({
    id: `${id}/${index + 1}`,
    label: `${id.slice(0, -1)}_${index + 1}.json`,
  }));
}

// The indicator carries `data-loading` while a branch loads and `data-failed`
// after a rejection, for a stylesheet to draw the spinner and retry glyphs.
export function mount(root: HTMLElement) {
  const tree = document.createElement("bevelo-tree");
  const loaded: Record<string, TreeItem[]> = {};
  const render = (): void => {
    tree.items = top.map((id) => ({ id, label: id, branch: true, children: loaded[id] ?? [] }));
  };
  tree.label = "Database";
  render();
  (tree as unknown as { loadChildren: TreeLoadChildren }).loadChildren = async (id, { signal }) => {
    loaded[id] = await fetchChildren(id, signal);
    render();
  };
  root.append(tree);
}
