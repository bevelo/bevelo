import "@bevelo/web/elements/tree";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const tree = document.createElement("bevelo-tree");
  tree.label = "Stack";
  tree.items = [
    {
      id: "frontend",
      label: "Frontend",
      children: [
        { id: "react", label: "React" },
        { id: "vue", label: "Vue" },
        { id: "svelte", label: "Svelte" },
      ],
    },
    {
      id: "backend",
      label: "Backend",
      children: [
        { id: "node", label: "Node" },
        {
          id: "databases",
          label: "Databases",
          children: [
            { id: "postgres", label: "Postgres" },
            { id: "sqlite", label: "SQLite" },
          ],
        },
      ],
    },
  ];
  tree.setAttribute("mode", "none");
  tree.setAttribute("checkboxes", "");
  tree.setAttribute("default-checked", "react,postgres");
  tree.defaultExpanded = ["frontend", "backend", "databases"];
  tree.addEventListener("bevelo-checked-change", (event) =>
    log(root, `Checked ${(event as CustomEvent<string[]>).detail.join(", ") || "nothing"}`),
  );
  root.append(tree);
}
