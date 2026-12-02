// The Solid port of components/sortable/react/distance.tsx (sortable-distance): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Sortable } from "@bevelo/solid";
import type { SortableItem } from "@bevelo/core";

const initial: readonly SortableItem[] = [
  { id: "guide", label: "Write the guide" },
  { id: "tokens", label: "Review the tokens" },
  { id: "motion", label: "Tune the motion" },
  { id: "release", label: "Cut the release" },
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

/** A 24px activation distance: a short press never becomes a drag. */
export function Example() {
  const [rows, setRows] = createSignal<readonly SortableItem[]>(initial);
  const [log, setLog] = createSignal("no drag yet");
  return (
    <div class="stack">
      <Sortable
        label="Links"
        items={rows()}
        activationDistance={24}
        onReorder={(ids) => {
          setRows(inOrder(rows(), ids));
          setLog("dragged: " + ids.join(" → "));
        }}
      />
      <p data-log>{log()}</p>
    </div>
  );
}
