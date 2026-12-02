import "@bevelo/web/elements/tree-grid";

const sizes: Record<string, string> = { photos: "4.2 GB", "2025": "1.1 GB", docs: "320 MB" };

export function mount(root: HTMLElement) {
  const grid = document.createElement("bevelo-tree-grid");
  grid.label = "Storage";
  grid.columns = [
    { id: "name", header: "Name" },
    { id: "size", header: "Size", kind: "number", cell: (item) => sizes[item.id] ?? "" },
  ];
  grid.items = [
    { id: "photos", label: "Photos", children: [{ id: "2025", label: "2025" }] },
    { id: "docs", label: "Documents" },
  ];
  grid.defaultExpanded = ["photos"];
  root.append(grid);
}
