// The Solid port of components/sortable/react/horizontal.tsx (sortable-horizontal): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Sortable } from "@bevelo/solid";
import type { SortableItem } from "@bevelo/core";

const initial: readonly SortableItem[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Review the tokens" },
  { id: "motion", label: "Tune the motion" },
];

function inOrder(items: readonly SortableItem[], ids: string[]): SortableItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const next: SortableItem[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item !== undefined) {
      next.push(item);
    }
  }
  return next;
}

/** The host owns the order: the list reports the ids a drag settled on. */
export function Example() {
  const [rows, setRows] = createSignal<readonly SortableItem[]>(initial);
  const [log, setLog] = createSignal("initial order");
  return (
    <div class="stack">
      <Sortable
        label="Steps"
        orientation="horizontal"
        items={rows()}
        onReorder={(ids) => {
          setRows(inOrder(rows(), ids));
          setLog(ids.join(" → "));
        }}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
