import { springRunner } from "@bevelo/motion/spring-value";
import { Show } from "solid-js";
import type { JSX } from "solid-js";
import { createPresenceSignal } from "../src/presence";

const runner = springRunner({
  write(el, progress) {
    const style = (el as HTMLElement).style;
    style.opacity = String(progress);
    style.transform = `scale(${0.96 + 0.04 * progress})`;
  },
});

export default function Panel(props: { open: boolean; children: JSX.Element }) {
  const presence = createPresenceSignal(() => props.open, () => ({ runner }));
  return (
    <Show when={presence.mounted()}>
      <div ref={presence.ref} role="dialog">
        {props.children}
      </div>
    </Show>
  );
}
