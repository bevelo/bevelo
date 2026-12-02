// The Solid port of components/waterfall/react/visible.tsx (waterfall-visible): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal } from "solid-js";
import { Waterfall } from "@bevelo/solid";
import type { Child, WaterfallItem } from "@bevelo/core";

const archive: readonly WaterfallItem[] = Array.from({ length: 12 }, (_, index) => ({
  id: "note-" + String(index + 1),
  height: 110,
}));
const cards: Child[] = archive.map((item) => ({
  tag: "div",
  attrs: {
    style:
      "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
  },
  children: [item.id],
}));

/** The host constrains the root's height; the component reports what scrolls into view. */
export function Example() {
  const [visible, setVisible] = createSignal("nothing reported yet");
  return (
    <div class="stack">
      <div style={{ display: "grid", "grid-template-rows": "minmax(0, 1fr)", height: "200px" }}>
        <Waterfall
          label="Archive"
          items={archive}
          columns={2}
          gap={8}
          children={cards}
          onVisibleChange={(ids) =>
            setVisible(ids.length === 0 ? "nothing visible" : ids.join(", "))
          }
        />
      </div>
      <p class="muted" data-log>visible: {visible()}</p>
    </div>
  );
}
