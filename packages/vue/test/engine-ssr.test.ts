// @vitest-environment node
// The engine composables render on a server with no document: the virtual window comes
// from `initialRect`, an open presence renders mounted, and drag items carry their ARIA.

import { describe, expect, it } from "vite-plus/test";
import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { useDnd, useDragItem, useDropZone, usePresence, useVirtualizer } from "../src";
import type { Dnd } from "../src";

const Item = defineComponent({
  props: { dnd: { type: Object as () => Dnd<"move">, required: true }, id: { type: String, required: true } },
  setup(props) {
    const item = useDragItem(props.dnd, () => props.id);
    return () => h("li", { ref: item.ref, ...item.attrs.value }, props.id);
  },
});

describe("engine composables on the server", () => {
  it("renders a virtual window, a draggable row and an open presence without a DOM", async () => {
    const App = defineComponent({
      setup() {
        const keys = Array.from({ length: 100 }, (_, i) => "k" + i);
        const list = useVirtualizer({ scroller: null, count: keys.length, key: (i) => keys[i]!, estimate: 20, overscan: 0, initialRect: { width: 300, height: 60 } });
        const dnd = useDnd({ operations: ["move"], onDrop: () => {} });
        const zone = useDropZone(dnd, { id: "rows", items: keys });
        const presence = usePresence(true);
        return () =>
          h("div", [
            h("ul", { ref: zone.ref }, list.items.value.map((item) => h(Item, { key: item.key, dnd, id: item.key }))),
            presence.mounted.value ? h("p", { ref: presence.ref, "data-state": presence.state.value }, "Hello") : null,
          ]);
      },
    });
    const html = await renderToString(createSSRApp(App));
    expect(html.match(/<li/g)).toHaveLength(3);
    expect(html).toContain('aria-roledescription="draggable"');
    expect(html).toContain('data-state="entering"');
  });
});
