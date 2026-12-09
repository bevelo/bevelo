import { applyListDrop } from "@bevelo/dnd/apply";
import { createDnd } from "@bevelo/dnd/dom";
import { monitorDrag } from "@bevelo/dnd/monitor";

let items = ["a", "b", "c"];
export const dnd = createDnd({
  onDrop(result) {
    items = applyListDrop(items, result, { key: (item) => item });
    zone.update({ id: "list", items });
  },
});
export const zone = dnd.zone({ id: "list", items });
export const stop = monitorDrag(dnd.state, () => {});
