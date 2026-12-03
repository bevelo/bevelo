// A sortable list with copy on Alt and an animated drop: the Vue `./dnd` composables plus the
// apply helper and the WAAPI `animateSettle`. Measured as one app entry; peers stay external.

import { defineComponent, h, ref } from "vue";
import type { PropType } from "vue";
import { applyListDrop } from "@bevelo/dnd/apply";
import { animateSettle } from "@bevelo/dnd/animate-settle";
import { operations } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "@bevelo/vue/dnd";
import type { Dnd } from "@bevelo/vue/dnd";

interface Task {
  readonly id: string;
  readonly title: string;
}

const Row = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<"move" | "copy">>, required: true },
    task: { type: Object as PropType<Task>, required: true },
  },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.task.id);
    return () =>
      h("li", { ref: item.ref, "data-dragging": item.dragging.value || undefined }, [
        h("button", { ref: item.handleRef, ...item.attrs.value, "aria-label": "Reorder " + props.task.title }, "::"),
        props.task.title,
      ]);
  },
});

export default defineComponent({
  props: { initial: { type: Array as PropType<Task[]>, required: true } },
  setup(props) {
    const tasks = ref<Task[]>([...props.initial]);
    const dnd = useDnd({
      plugins: [operations(["move", "copy"])],
      policy: ({ modifiers }) => (modifiers.alt ? "copy" : "move"),
      label: (id) => tasks.value.find((task) => task.id === id)?.title ?? id,
      settle: animateSettle({ duration: 180 }),
      onDrop: (result) =>
        (tasks.value = applyListDrop(tasks.value, result, {
          key: (task) => task.id,
          copy: (task) => ({ ...task, id: task.id + "-" + tasks.value.length }),
        })),
    });
    const zone = useDropZone(dnd, () => ({ id: "tasks", items: tasks.value.map((task) => task.id) }));
    return () =>
      h(
        "ul",
        { ref: zone.ref, "data-over": zone.over.value || undefined, "data-op": zone.operation.value ?? undefined },
        tasks.value.map((task) => h(Row, { key: task.id, dnd, task })),
      );
  },
});
