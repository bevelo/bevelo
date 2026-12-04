import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SortableBoardAnnouncer, SortableBoardContainer, SortableBoardInstructions, SortableBoardItem, SortableBoardRoot } from "@bevelo/react/sortable";
import { BOARD_COMPONENT, type BoardColumns } from "../shared";

function Board() {
  const [columns, setColumns] = useState<BoardColumns>(BOARD_COMPONENT);
  return (
    <SortableBoardRoot containers={columns} label="React board" className="board" settleDurationMs={120} onBoardChange={(next: BoardColumns) => setColumns(next)}>
      {columns.map((column) => (
        <SortableBoardContainer key={column.id} containerId={column.id} className="board-column" aria-label={column.id}>
          {column.items.map((id, index) => (
            <SortableBoardItem key={id} containerId={column.id} index={index} className="board-card">
              {id}
            </SortableBoardItem>
          ))}
        </SortableBoardContainer>
      ))}
      <SortableBoardInstructions />
      <SortableBoardAnnouncer />
    </SortableBoardRoot>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Board />);
}
