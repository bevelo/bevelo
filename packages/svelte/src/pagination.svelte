<script lang="ts">
  // The Svelte adapter for `Pagination` on the headless path: the primitive
  // owns the page machine; `paginationRange` computes the folded page list;
  import { paginationPrimitive, paginationRange } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    page = undefined, defaultPage = undefined, pageCount = undefined,
    siblingCount = undefined, disabled = undefined, label = undefined,
    onchange = undefined, onpagechange = undefined,
    onChange = undefined, onPageChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(paginationPrimitive, () => ({
    page, defaultPage, pageCount, siblingCount, disabled, label,
    onChange: onChange ?? onchange,
    onPageChange: onPageChange ?? onpagechange,
  } as never), _uid);

  const state = $derived(handle.state as {
    focusRequest?: number;
    activePage?: number;
    page: number;
    pageCount: number;
    siblingCount: number;
  });


  const root = $derived(handle.part("root"));
  // The folded list reads the root part's state, not the machine's: the part
  // state carries the clamped page plus the resolved pageCount/siblingCount
  // copies, and the machine state has none of them.
  const rootState = $derived(root?.state as {
    page?: number;
    pageCount?: number;
    siblingCount?: number;
  } | undefined);
  const entries = $derived(
    paginationRange(
      rootState?.page ?? 1,
      rootState?.pageCount ?? 1,
      rootState?.siblingCount ?? 1,
    ),
  );
</script>


{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    <ul data-slot="pagination-list">
      {#each ["first", "previous"] as direction}
        {@const part = handle.part(direction)}
        {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}>{direction === "first" ? "First" : "Previous"}</svelte:element></li>{/if}
      {/each}
      {#each entries as entry (entry.type === "page" ? "page:" + entry.page : "ellipsis:" + entry.side)}
        {#if entry.type === "page"}
          {@const part = handle.part("page", { scope: String(entry.page) })}
          {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}>{entry.page}</svelte:element></li>{/if}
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
