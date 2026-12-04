import { createApp, defineComponent, h, shallowRef } from "vue";
import type { PropType } from "vue";
import { boardZones, clonePreview, operations, selection } from "@bevelo/dnd/dom";
import { useDnd, useDragItem, useDropZone } from "@bevelo/vue/dnd";
import type { Dnd } from "@bevelo/vue/dnd";
import { altCopies, applyBoard, BOARD, boardText, label, type Columns } from "../shared";

type Op = "move" | "copy";

const Card = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<Op>>, required: true },
    id: { type: String, required: true },
    selected: { type: Boolean, required: true },
    toggle: { type: Function as PropType<(id: string) => void>, required: true },
  },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    return () =>
      h(
        "li",
        { ref: item.ref, "data-key": props.id, "data-selected": props.selected ? "" : undefined, class: "e2e-row", onClick: () => props.toggle(props.id) },
        [
          h("span", { ref: item.handleRef, ...item.attrs.value, "data-handle": "", class: "e2e-handle", "aria-label": "Move " + props.id }, "⠿"),
          h("span", props.id),
        ],
      );
  },
});

const Column = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<Op>>, required: true },
    id: { type: String, required: true },
    cards: { type: Array as PropType<readonly string[]>, required: true },
    selected: { type: Object as PropType<ReadonlySet<string>>, required: true },
    toggle: { type: Function as PropType<(id: string) => void>, required: true },
  },
  setup(props) {
    const zone = useDropZone(props.dnd, () => ({ id: props.id, items: props.cards }));
    return () =>
      h(
        "ul",
        { ref: zone.ref, "data-zone": props.id, "data-operation": zone.operation.value ?? undefined, class: "e2e-zone e2e-column", "aria-label": props.id },
        props.cards.map((card) => h(Card, { key: card, dnd: props.dnd, id: card, selected: props.selected.has(card), toggle: props.toggle })),
      );
  },
});

const Board = defineComponent({
  setup() {
    const columns = shallowRef<Columns>(BOARD);
    const selected = shallowRef<ReadonlySet<string>>(new Set());
    const dnd = useDnd({
      plugins: [boardZones(), operations<Op>(["move", "copy"]), selection(() => selected.value)] as const,
      label,
      preview: clonePreview,
      policy: altCopies,
      onDrop: (result) => {
        columns.value = applyBoard(columns.value, result);
        selected.value = new Set();
      },
    });
    const toggle = (id: string): void => {
      const next = new Set(selected.value);
      if (!next.delete(id)) next.add(id);
      selected.value = next;
    };
    return () => [
      ...Object.entries(columns.value).map(([id, cards]) => h(Column, { key: id, dnd, id, cards, selected: selected.value, toggle })),
      h("output", { "data-state-text": "" }, boardText(columns.value)),
    ];
  },
});

export function mount(root: HTMLElement): void {
  createApp(Board).mount(root);
}
