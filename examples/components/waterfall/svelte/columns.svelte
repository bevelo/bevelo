<!--
  The Svelte port of components/waterfall/react/columns.tsx (waterfall-columns): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Waterfall } from "@bevelo/svelte";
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
</script>

<div class="stack">
  <p class="muted">columns="{'{0}'}", three items</p>
  <Waterfall label="One column" items={samples} columns={0} gap={8} children={cards} />
  <p class="muted">columns="{'{4}'}", the same three items</p>
  <Waterfall label="Four columns" items={samples} columns={4} gap={8} children={cards} />
</div>
