import { applyBoardDrop } from "@bevelo/dnd/apply";
import { autoscroll, boardZones, clonePreview, createDnd, operations } from "@bevelo/dnd/dom";
import { animateSettle } from "@bevelo/dnd/animate-settle";

interface Card {
  readonly id: string;
}

let columns: Record<string, Card[]> = { todo: [{ id: "a" }], done: [] };
export const dnd = createDnd({
  plugins: [boardZones(), operations(["move", "copy"]), autoscroll()],
  preview: clonePreview,
  settle: animateSettle(),
  policy: (proposal) => (proposal.modifiers.alt ? "copy" : "move"),
  onDrop(result) {
    columns = applyBoardDrop(columns, result, { key: (card) => card.id, copy: (card) => ({ id: card.id + "-copy" }) });
  },
});
export const zones = Object.keys(columns).map((id) => dnd.zone({ id, axis: "y", items: columns[id].map((card) => card.id) }));
