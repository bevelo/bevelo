// The Solid port of components/sortable/react/gap-speed.tsx (sortable-gap-speed): the same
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

/** gapDurationMs sets the slide; animateGaps={false} removes it entirely. */
export function Example() {
  const [rows, setRows] = createSignal<readonly SortableItem[]>(initial);
  const [instant, setInstant] = createSignal(false);
  return (
    <div class="stack">
      <div class="row">
        <button type="button" onClick={() => setInstant((value) => !value)}>
          {instant() ? "Animate the gaps" : "Make the gaps instant"}
        </button>
        <span class="muted">{instant() ? "animateGaps: false" : "gapDurationMs: 400"}</span>
      </div>
      <Sortable
        label="Rows with configurable gaps"
        items={rows()}
        animateGaps={!instant()}
        gapDurationMs={400}
        onReorder={(ids) => setRows(inOrder(rows(), ids))}
      />
    </div>
  );
}
