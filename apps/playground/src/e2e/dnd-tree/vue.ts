import { createApp, defineComponent, h, shallowRef } from "vue";
import type { PropType } from "vue";
import { treeZones } from "@bevelo/dnd/dom";
import { outline } from "@bevelo/dnd/tree";
import { useDnd, useDragItem, useDropZone } from "@bevelo/vue/dnd";
import type { Dnd } from "@bevelo/vue/dnd";
import { applyTree, depthOf, label, TREE, TREE_INDENT, treeText, type TreeNode } from "../shared";

const PLUGINS = [treeZones(outline)] as const;

const Row = defineComponent({
  props: {
    dnd: { type: Object as PropType<Dnd<"move">>, required: true },
    id: { type: String, required: true },
    depth: { type: Number, required: true },
  },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    return () => h("li", { ref: item.ref, ...item.attrs.value, "data-key": props.id, "data-depth": props.depth, class: "e2e-row" }, props.id);
  },
});

const Tree = defineComponent({
  setup() {
    const nodes = shallowRef<readonly TreeNode[]>(TREE);
    const dnd = useDnd({ plugins: PLUGINS, label, onDrop: (result) => (nodes.value = applyTree(nodes.value, result)) });
    const zone = useDropZone(dnd, () => {
      const current = nodes.value;
      return { id: "tree", items: current.map((node) => node.id), tree: { indent: TREE_INDENT, depthOf: (id: string) => depthOf(current, id) } };
    });
    return () => [
      h(
        "ul",
        { ref: zone.ref, "data-zone": "tree", class: "e2e-zone" },
        nodes.value.map((node) => h(Row, { key: node.id, dnd, id: node.id, depth: depthOf(nodes.value, node.id) })),
      ),
      h("output", { "data-state-text": "" }, treeText(nodes.value)),
    ];
  },
});

export function mount(root: HTMLElement): void {
  createApp(Tree).mount(root);
}
