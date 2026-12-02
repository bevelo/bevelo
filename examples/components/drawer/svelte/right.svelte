<!--
  The Svelte port of components/drawer/react/right.tsx (drawer-right): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Drawer } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  let open = $state(false);
  let log = $state("nothing has happened yet");

  const body: Child[] = [
    {
      tag: "p",
      children: ["The width comes from size, so this panel is 320px wide on any screen."],
    },
    {
      tag: "button",
      attrs: { type: "button" },
      on: { click: () => (open = false) },
      children: ["Close drawer"],
    },
  ];

  function changed(next: boolean, reason: string): void {
    open = next;
    log = "onOpenChange(" + next + ", " + reason + ")";
  }
</script>

<div class="stack">
  <div class="row">
    <button type="button" onclick={() => (open = true)}>Open right drawer</button>
  </div>
  <Drawer
    {open}
    side="right"
    size={320}
    label="Filters"
    description="Narrow the list without leaving it."
    children={body}
    onOpenChange={changed}
  />
  <p class="muted" data-log>{log}</p>
</div>
