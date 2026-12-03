// A sheet that springs in and out: the Vue `./presence` composable with `springRunner`
// instead of CSS transitions. Measured as one app entry; peers stay external.

import { defineComponent, h } from "vue";
import { springRunner } from "@bevelo/motion/spring-value";
import { usePresence } from "@bevelo/vue/presence";

const runner = springRunner({
  write: (el, progress) => (el as HTMLElement).style.setProperty("--p", String(progress)),
  spring: { stiffness: 320, damping: 30 },
});

export default defineComponent({
  props: { open: { type: Boolean, required: true } },
  setup(props, { slots }) {
    const { mounted, state, ref } = usePresence(() => props.open, { runner });
    return () => (mounted.value ? h("aside", { ref, class: "sheet", "data-state": state.value }, slots.default?.()) : null);
  },
});
