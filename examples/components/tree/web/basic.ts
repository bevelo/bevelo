import "@bevelo/web/elements/tree";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const tree = document.createElement("bevelo-tree");
  tree.label = "Project files";
  tree.items = [
    { id: "src", label: "src", children: [{ id: "index", label: "index.ts" }, { id: "util", label: "util.ts" }] },
    { id: "readme", label: "README.md" },
  ];
  tree.defaultExpanded = ["src"];
  tree.addEventListener("bevelo-select", (event) => log(root, "opened " + event.detail));
  root.append(tree);
}
