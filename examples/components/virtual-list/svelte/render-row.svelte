<!--
  The Svelte port of components/virtual-list/react/render-row.tsx (virtual-list-render-row): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { VirtualList } from "@bevelo/svelte";

  let wrap: HTMLDivElement | undefined;
  let windowText = $state("");

  function row(index: number): string[] {
    const invoice = String(index + 1).padStart(4, "0");
    return ["INV-" + invoice + " · £" + ((index % 9) + 1) * 25 + ".00"];
  }

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const read = (): void => {
      windowText = scroller.getAttribute("data-visible") ?? "";
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(scroller, { attributes: true, attributeFilter: ["data-visible"] });
    return () => observer.disconnect();
  });
</script>

<div bind:this={wrap} class="stack">
  <VirtualList
    label="Invoices, rendered from JSX"
    count={1000}
    itemSize={28}
    height={200}
    renderRow={row}
  />
  <p class="muted" data-log>
    rendered window (end exclusive): {windowText === "" ? "not measured yet" : windowText}
  </p>
</div>
