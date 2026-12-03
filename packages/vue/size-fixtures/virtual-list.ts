// A virtual list of measured rows with a jump-to-end button: the Vue `./virtual`
// composable as an app uses it. Measured as one app entry; peers stay external.

import { defineComponent, h, useTemplateRef } from "vue";
import type { PropType } from "vue";
import { useVirtualizer } from "@bevelo/vue/virtual";

interface Message {
  readonly id: string;
  readonly text: string;
}

export default defineComponent({
  props: { messages: { type: Array as PropType<Message[]>, required: true } },
  setup(props) {
    const scroller = useTemplateRef<HTMLElement>("scroller");
    const { items, total, atEnd, measure, scrollToEnd } = useVirtualizer(() => ({
      scroller: scroller.value,
      count: props.messages.length,
      key: (i) => props.messages[i]!.id,
      estimate: 48,
      anchor: "end",
    }));
    return () =>
      h("div", { class: "chat" }, [
        h("div", { ref: "scroller", style: "overflow: auto; height: 100%" }, [
          h(
            "div",
            { style: { height: `${total.value}px`, position: "relative" } },
            items.value.map((item) =>
              h(
                "article",
                { key: item.key, "data-key": item.key, ref: measure, style: { position: "absolute", top: 0, transform: `translateY(${item.start}px)` } },
                props.messages[item.index]!.text,
              ),
            ),
          ),
        ]),
        atEnd.value ? null : h("button", { onClick: () => scrollToEnd({ behavior: "smooth" }) }, "Jump to latest"),
      ]);
  },
});
