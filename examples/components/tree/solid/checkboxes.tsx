// The Solid port of components/tree/react/checkboxes.tsx (tree-checkboxes):
// the same props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Tree } from "@bevelo/solid";
import type { TreeItem } from "@bevelo/core";

const items: readonly TreeItem[] = [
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

/** A checkbox per row; the press itself selects nothing. */
export function Example() {
  const [message, setMessage] = createSignal("");
  return (
    <div class="stack">
      <Tree
        label="Stack"
        items={items}
        mode="none"
        checkboxes
        defaultChecked={["react", "postgres"]}
        defaultExpanded={["frontend", "backend", "databases"]}
        onCheckedChange={(ids) => setMessage(`Checked ${ids.join(", ") || "nothing"}`)}
      />
      <p class="muted" data-log>{message()}</p>
    </div>
  );
}
