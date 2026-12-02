<!--
  The Svelte port of components/virtual-list/react/scroll-to-index.tsx (virtual-list-scroll-to-index): the same
  props and visible behaviour, using @bevelo/svelte. The component's `api()` stands in for React's controller.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { VirtualList } from "@bevelo/svelte";

  let list: ReturnType<typeof VirtualList> | undefined = $state();
  let wrap: HTMLDivElement | undefined;
  let windowText = $state("");

  function row(index: number): string[] {
    return ["Invoice " + (index + 1)];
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
  <div class="row">
    <button type="button" onclick={() => list?.api().scrollToIndex(0, "start")}>First row</button>
    <button type="button" onclick={() => list?.api().scrollToIndex(500, "center")}>Row 500 in the centre</button>
    <button type="button" onclick={() => list?.api().scrollToIndex(999, "end")}>Last row</button>
  </div>
  <VirtualList
    bind:this={list}
    label="Invoices"
    count={1000}
    itemSize={28}
    height={200}
    renderRow={row}
  />
  <p class="muted" data-log>
    rendered window: {windowText === "" ? "not measured yet" : windowText}
  </p>
</div>
