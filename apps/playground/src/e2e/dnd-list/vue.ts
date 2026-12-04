import { createApp, defineComponent, h, shallowRef } from "vue";
import type { PropType } from "vue";
import { autoscroll } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "@bevelo/vue/dnd";
import type { Dnd } from "@bevelo/vue/dnd";
import { applyList, label, LIST, listText } from "../shared";

const PLUGINS = [autoscroll()] as const;

const Row = defineComponent({
  props: { dnd: { type: Object as PropType<Dnd<"move">>, required: true }, id: { type: String, required: true } },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    return () =>
      h("li", { ref: item.ref, "data-key": props.id, class: "e2e-row" }, [
        h("span", { ref: item.handleRef, ...item.attrs.value, "data-handle": "", class: "e2e-handle", "aria-label": "Move " + props.id }, "⠿"),
        h("span", props.id),
      ]);
  },
});

const List = defineComponent({
  setup() {
    const items = shallowRef<readonly string[]>(LIST);
    const dnd = useDnd({ plugins: PLUGINS, label, onDrop: (result) => (items.value = applyList(items.value, result)) });
    const zone = useDropZone(dnd, () => ({ id: "list", items: items.value }));
    return () => [
      h(
        "ul",
        { ref: zone.ref, "data-zone": "list", class: "e2e-zone e2e-scroll" },
        items.value.map((id) => h(Row, { key: id, dnd, id })),
      ),
      h("output", { "data-state-text": "" }, listText(items.value)),
    ];
  },
});

export function mount(root: HTMLElement): void {
  createApp(List).mount(root);
}
