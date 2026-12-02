import "./board.css";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  SortableStrictAnnouncer,
  SortableStrictInstructions,
  SortableStrictItem,
  SortableStrictRoot,
} from "@bevelo/react/sortable-strict";

function List() {
  const [items, setItems] = useState(() => Array.from({ length: 8 }, (_, index) => "rl-" + String(index + 1)));
  return (
    <SortableStrictRoot items={items} onSortChange={setItems} label="React list" settleDurationMs={160} autoScroll className="board-column" data-list="react">
      {items.map((id, index) => (
        <SortableStrictItem key={id} index={index} className="board-card">{id}</SortableStrictItem>
      ))}
      <SortableStrictInstructions />
      <SortableStrictAnnouncer data-announcer="react-list" />
    </SortableStrictRoot>
  );
}

export function mountReactList(root: HTMLElement): void {
  createRoot(root).render(<List />);
}
