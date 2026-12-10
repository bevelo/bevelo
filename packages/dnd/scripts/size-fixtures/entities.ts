import { entityZones } from "@bevelo/dnd/entities";
import { applyBoardDrop } from "@bevelo/dnd/apply";
import { createDnd } from "@bevelo/dnd/dom";

interface Card {
  readonly id: string;
}

let columns: Record<string, Card[]> = { board: [{ id: "card" }], document: [] };
export const dnd = createDnd({
  plugins: [
    entityZones({
      rank: (source, target) => {
        if (source?.entity?.type === "block" && target?.type === "board") return 0;
        if (source?.entity?.type === "board-card" && target?.type === "board") return 0;
        if (source?.entity?.type === "board-card" && target?.type === "document") return 1;
        return null;
      },
    }),
  ],
  onDrop(result) {
    columns = applyBoardDrop(columns, result, { key: (card) => card.id, copy: (card) => ({ id: card.id + "-copy" }) });
  },
});
export const zones = Object.keys(columns).map((id) =>
  dnd.zone({
    id,
    axis: "y",
    items: columns[id].map((card) => card.id),
    entity: { type: id === "board" ? "board" : "document" },
  }),
);
