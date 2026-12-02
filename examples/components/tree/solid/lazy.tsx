// The Solid port of components/tree/react/lazy.tsx (tree-lazy): the same
// props and visible behaviour, using @bevelo/solid.
import { createMemo, createSignal } from "solid-js";
import { Tree } from "@bevelo/solid";
import type { TreeItem } from "@bevelo/core";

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

/** Branches load their children when they open; a failed load can be retried. */
export function Example() {
  const [loaded, setLoaded] = createSignal<Record<string, TreeItem[]>>({});
  const items = createMemo<TreeItem[]>(() =>
    top.map((id) => ({ id, label: id, branch: true, children: loaded()[id] ?? [] })),
  );
  return (
    <Tree
      label="Database"
      items={items()}
      loadChildren={async (id, { signal }) => {
        const children = await fetchChildren(id, signal);
        setLoaded((current) => ({ ...current, [id]: children }));
      }}
      renderIndicator={(state) => (state.loading ? "◌" : state.failed ? "↻" : "▸")}
    />
  );
}
