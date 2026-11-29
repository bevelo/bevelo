<script lang="ts">
  // The Svelte adapter for `Pagination` on the headless path: the primitive
  // owns the page machine; `paginationRange` computes the folded page list;
  // the roving registry turns the primitive's tab stop into real focus.
  import { paginationPrimitive, paginationRange } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";
  import { createRoving } from "./roving.svelte";

  let {
    page = undefined, defaultPage = undefined, pageCount = undefined,
    siblingCount = undefined, disabled = undefined, label = undefined,
    onchange = undefined, onpagechange = undefined,
    onChange = undefined, onPageChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(paginationPrimitive, () => ({
    page, defaultPage, pageCount, siblingCount, disabled, label,
    onChange: onChange ?? onchange,
    onPageChange: onPageChange ?? onpagechange,
  } as never));

  const roving = createRoving();
  const state = $derived(handle.state as {
    focusRequest?: number;
    activePage?: number;
    page: number;
    pageCount: number;
    siblingCount: number;
  });

  $effect(() => {
    roving.sync(state.focusRequest ?? 0, String(state.activePage ?? ""));
  });

  const root = $derived(handle.part("root"));
  const entries = $derived(paginationRange(state.page, state.pageCount, state.siblingCount));
</script>


{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    <ul data-slot="pagination-list">
      {#each ["first", "previous"] as direction}
        {@const part = handle.part(direction)}
        {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}>{direction === "first" ? "First" : "Previous"}</svelte:element></li>{/if}
      {/each}
      {#each entries as entry (entry.type === "page" ? "page:" + entry.page : "ellipsis:" + entry.side)}
        {#if entry.type === "page"}
          {@const part = handle.part("page", { scope: String(entry.page) })}
          {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} use:roving.use={String(entry.page)} {...partProps(part)}>{entry.page}</svelte:element></li>{/if}
        {:else}
          {@const part = handle.part("ellipsis", { scope: entry.side })}
          {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}><span aria-hidden="true" data-ellipsis={entry.side}>…</span></svelte:element></li>{/if}
        {/if}
      {/each}
      {#each ["next", "last"] as direction}
        {@const part = handle.part(direction)}
        {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}>{direction === "next" ? "Next" : "Last"}</svelte:element></li>{/if}
      {/each}
    </ul>
  </svelte:element>
{/if}
