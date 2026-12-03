// A sortable list on the Vue dnd composables: what an app ships for pointer and keyboard
// reorder. The same scope as the React list and the dnd-kit list it is compared with.

import { defineComponent, h, ref } from "vue";
import type { PropType } from "vue";
import { applyListDrop } from "@bevelo/dnd/apply";
import { useDnd, useDragItem, useDropZone } from "@bevelo/vue/dnd";
import type { Dnd } from "@bevelo/vue/dnd";

const Row = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<"move">>, required: true },
    id: { type: String, required: true },
  },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    return () => h("li", { ref: item.ref, ...item.attrs.value, "data-dragging": item.dragging.value || undefined }, props.id);
  },
});

export default defineComponent({
  props: { initial: { type: Array as PropType<string[]>, required: true } },
  setup(props) {
    const items = ref<string[]>([...props.initial]);
    const dnd = useDnd({
      operations: ["move"],
      onDrop: (result) => (items.value = applyListDrop(items.value, result, { key: (id) => id })),
    });
    const zone = useDropZone(dnd, () => ({ id: "list", items: items.value }));
    return () => h("ul", { ref: zone.ref }, items.value.map((id) => h(Row, { key: id, dnd, id })));
  },
});
