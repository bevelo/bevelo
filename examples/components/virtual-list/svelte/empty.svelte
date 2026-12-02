<!--
  The Svelte port of components/virtual-list/react/empty.tsx (virtual-list-empty): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { VirtualList } from "@bevelo/svelte";

  let wrap: HTMLDivElement | undefined;
  let windowText = $state("");

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const fill = (): void => {
      const empty = scroller.querySelector<HTMLElement>("[data-empty]");
      if (empty !== null && empty.textContent !== "No invoices match this filter") {
        empty.textContent = "No invoices match this filter";
      }
      windowText = scroller.getAttribute("data-visible") ?? "";
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    return () => observer.disconnect();
  });
</script>

<div bind:this={wrap} class="stack">
  <VirtualList label="Invoices" count={0} itemSize={28} height={80} />
  <p class="muted" data-log>
    data-visible: {windowText === "" ? "not measured yet" : windowText}
  </p>
</div>
