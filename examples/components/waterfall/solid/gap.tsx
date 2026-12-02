// The Solid port of components/waterfall/react/gap.tsx (waterfall-gap): the same
// props and visible behaviour, using @bevelo/solid.
import { Waterfall } from "@bevelo/solid";
import type { Child, WaterfallItem } from "@bevelo/core";

const samples: readonly WaterfallItem[] = [
  { id: "one", height: 60 },
  { id: "two", height: 78 },
  { id: "three", height: 44 },
];
const cards: Child[] = samples.map((item) => ({
  tag: "div",
  attrs: {
    style:
      "height: 100%; box-sizing: border-box; padding: 10px; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-surface)",
  },
  children: [item.id],
}));

/** gap is the vertical space between stacked items; the gutter is the card's padding. */
export function Example() {
  return (
    <div class="stack">
      <p class="muted">gap={"{0}"}</p>
      <Waterfall label="Tight" items={samples} columns={2} gap={0} children={cards} />
      <p class="muted">gap={"{24}"}</p>
      <Waterfall label="Loose" items={samples} columns={2} gap={24} children={cards} />
    </div>
  );
}
