import "./board.css";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  SortableAnnouncer,
  SortableInstructions,
  SortableItem,
  SortableRoot,
} from "@bevelo/react/sortable";

function List() {
  const [items, setItems] = useState(() => Array.from({ length: 8 }, (_, index) => "rl-" + String(index + 1)));
  return (
    <SortableRoot items={items} onSortChange={setItems} label="React list" settleDurationMs={160} autoScroll className="board-column" data-list="react">
      {items.map((id, index) => (
        <SortableItem key={id} index={index} className="board-card">{id}</SortableItem>
      ))}
      <SortableInstructions />
      <SortableAnnouncer data-announcer="react-list" />
    </SortableRoot>
  );
}

export function mountReactList(root: HTMLElement): void {
  createRoot(root).render(<List />);
}
