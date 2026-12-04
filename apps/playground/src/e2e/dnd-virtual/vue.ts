import { createApp, defineComponent, h, shallowRef } from "vue";
import type { PropType } from "vue";
import { autoscroll, virtualZones } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "@bevelo/vue/dnd";
import type { Dnd, ElementRef } from "@bevelo/vue/dnd";
import { useVirtualizer } from "@bevelo/vue/virtual";
import { applyList, label, listText, VIRTUAL_KEYS, VIRTUAL_ROW } from "../shared";

const PLUGINS = [virtualZones(), autoscroll()] as const;

const Row = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<"move">>, required: true },
    id: { type: String, required: true },
    top: { type: Number, required: true },
    measure: { type: Function as PropType<ElementRef>, required: true },
  },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    const ref: ElementRef = (el) => {
      props.measure(el);
      item.ref(el);
    };
    return () => h("div", { ref, ...item.attrs.value, "data-key": props.id, class: "e2e-drag-row", style: { top: props.top + "px" } }, props.id);
  },
});

const Column = defineComponent({
  setup() {
    const items = shallowRef<readonly string[]>(VIRTUAL_KEYS);
    const scroller = shallowRef<HTMLElement | null>(null);
    const list = useVirtualizer(() => {
      const current = items.value;
      return { scroller: scroller.value, count: current.length, key: (index: number) => current[index] ?? String(index), estimate: VIRTUAL_ROW, overscan: 4 };
    });
    const dnd = useDnd({ plugins: PLUGINS, label, onDrop: (result) => (items.value = applyList(items.value, result)) });
    const zone = useDropZone(dnd, { id: "column", source: list.source });
    const ref: ElementRef = (el) => {
      scroller.value = el instanceof HTMLElement ? el : null;
      zone.ref(el);
    };
    return () => [
      h("div", { ref, "data-zone": "column", class: "e2e-viewport" }, [
        h(
          "div",
          { class: "e2e-spacer", style: { height: list.total.value + "px" } },
          list.items.value.flatMap((row) => {
            const id = items.value[row.index];
            return id === undefined ? [] : [h(Row, { key: id, dnd, id, top: row.start, measure: list.measure })];
          }),
        ),
      ]),
      h("output", { "data-state-text": "" }, listText(items.value.slice(0, 20))),
    ];
  },
});

export function mount(root: HTMLElement): void {
  createApp(Column).mount(root);
}
