import { createApp, defineComponent, h, shallowRef } from "vue";
import { useVirtualizer } from "@bevelo/vue/virtual";
import { appended, CHAT_INITIAL, grown, older, type Message } from "../shared";

const Chat = defineComponent({
  setup() {
    const scroller = shallowRef<HTMLElement | null>(null);
    const messages = shallowRef<readonly Message[]>(CHAT_INITIAL);
    const list = useVirtualizer(() => {
      const current = messages.value;
      return {
        scroller: scroller.value,
        count: current.length,
        key: (index: number) => current[index]?.id ?? String(index),
        estimate: 48,
        anchor: "end" as const,
      };
    });
    return () => [
      h("div", [
        h("button", { type: "button", "data-action": "older", onClick: () => (messages.value = older(messages.value)) }, "Load older"),
        h("button", { type: "button", "data-action": "append", onClick: () => (messages.value = appended(messages.value)) }, "Append"),
        h("button", { type: "button", "data-action": "grow", onClick: () => (messages.value = grown(messages.value)) }, "Grow last"),
      ]),
      h("div", { ref: scroller, "data-scroller": "", "data-axis-anchor": "end", class: "e2e-viewport" }, [
        h(
          "div",
          { class: "e2e-spacer", style: { height: list.total.value + "px" } },
          list.items.value.map((row) =>
            h("div", { key: row.key, ref: list.measure, "data-key": row.key, class: "e2e-message", style: { top: row.start + "px" } }, messages.value[row.index]?.text),
          ),
        ),
      ]),
      h("output", { "data-state-text": "" }, String(messages.value.length)),
    ];
  },
});

export function mount(root: HTMLElement): void {
  createApp(Chat).mount(root);
}
