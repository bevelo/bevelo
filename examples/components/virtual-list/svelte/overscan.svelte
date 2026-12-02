<!--
  The Svelte port of components/virtual-list/react/overscan.tsx (virtual-list-overscan): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { VirtualList } from "@bevelo/svelte";

  let wrap: HTMLDivElement | undefined;
  let tightWindow = $state("");
  let looseWindow = $state("");

  onMount(() => {
    if (wrap === undefined) {
      return;
    }
    const scrollers = [...wrap.querySelectorAll<HTMLElement>("[data-visible]")];
    const fill = (): void => {
      for (const row of wrap?.querySelectorAll<HTMLElement>("[data-index]") ?? []) {
        const index = Number(row.dataset.index ?? "");
        if (!Number.isFinite(index)) {
          continue;
        }
        const text = "Invoice " + (index + 1);
        if (row.textContent !== text) {
          row.textContent = text;
        }
      }
      scrollers.forEach((scroller, position) => {
        const text = scroller.getAttribute("data-visible") ?? "";
        if (position === 0) {
          tightWindow = text;
        } else {
          looseWindow = text;
        }
      });
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(wrap, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    return () => observer.disconnect();
  });
</script>

<div bind:this={wrap} class="stack">
  <VirtualList
    label="Invoices, no overscan"
    count={500}
    itemSize={28}
    height={140}
    overscan={0}
  />
  <p class="muted" data-log>
    overscan 0: {tightWindow === "" ? "not measured yet" : tightWindow}
  </p>
  <VirtualList
    label="Invoices, overscan three"
    count={500}
    itemSize={28}
    height={140}
    overscan={3}
  />
  <p class="muted" data-log>
    overscan 3: {looseWindow === "" ? "not measured yet" : looseWindow}
  </p>
</div>
