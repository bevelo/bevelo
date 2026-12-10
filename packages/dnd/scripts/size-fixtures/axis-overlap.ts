import { axisOverlap } from "@bevelo/dnd/axis-overlap";
import { applyListDrop } from "@bevelo/dnd/apply";
import { createDnd } from "@bevelo/dnd/dom";

let items = ["a", "b", "c"];
export const dnd = createDnd({
  plugins: [axisOverlap()],
  onDrop(result) {
    items = applyListDrop(items, result, { key: (item) => item });
    zone.update({ id: "list", items });
  },
});
export const zone = dnd.zone({ id: "list", items });
