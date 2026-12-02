<!--
  The Svelte port of components/resizable/react/basic.tsx (resizable-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Resizable } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const panels = [
    { id: "sidebar", defaultSize: 30, min: 15 },
    { id: "main", defaultSize: 70 },
  ];
  const labels: Child[] = ["Sidebar", "Editor"];
  let log = $state("no gesture yet");

  function changed(sizes: number[]): void {
    log = sizes.map((size) => size + "%").join(" / ");
  }
</script>

<div>
  <Resizable label="Editor layout" {panels} children={labels} onResize={changed} />
  <p data-log>{log}</p>
</div>
