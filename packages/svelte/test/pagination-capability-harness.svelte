<script lang="ts">
  // A pagination whose page and step content come from snippets.
  import Pagination from "../src/pagination.svelte";
</script>

<Pagination pageCount={3}>
  {#snippet item({ page, current }: { page: number; current: boolean })}<em>p{page}{current ? "*" : ""}</em>{/snippet}
  {#snippet previousLabel()}<span class="prev">‹</span>{/snippet}
  {#snippet nextLabel()}<span class="next">›</span>{/snippet}
</Pagination>
