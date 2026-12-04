import { createApp, defineComponent, h, shallowRef } from "vue";
import { usePresence, usePresenceGroup } from "@bevelo/vue/presence";
import { GROUP, groupMode, SWAPPED } from "../shared";

const MODE = { mode: groupMode() };
const keyOf = (value: string): string => value;

const Panel = defineComponent({
  setup() {
    const open = shallowRef(false);
    const presence = usePresence(open);
    return () =>
      h("section", [
        h("button", { type: "button", "data-action": "toggle", "aria-expanded": open.value, onClick: () => (open.value = !open.value) }, "Toggle"),
        presence.mounted.value ? h("div", { ref: presence.ref, "data-panel": "", class: "e2e-panel" }, "Panel") : null,
      ]);
  },
});

const Group = defineComponent({
  setup() {
    const values = shallowRef<readonly string[]>(GROUP);
    const entries = usePresenceGroup(values, keyOf, MODE);
    return () =>
      h("section", [
        h("button", { type: "button", "data-action": "swap", onClick: () => (values.value = SWAPPED) }, "Swap b for d"),
        h("button", { type: "button", "data-action": "reset", onClick: () => (values.value = GROUP) }, "Reset"),
        h(
          "ul",
          { "data-group": "", class: "e2e-group" },
          entries.value.map((entry) => h("li", { key: entry.key, ref: entry.ref, "data-key": entry.key, class: "e2e-member" }, entry.value)),
        ),
      ]);
  },
});

export function mount(root: HTMLElement): void {
  createApp({ render: () => [h(Panel), h(Group)] }).mount(root);
}
