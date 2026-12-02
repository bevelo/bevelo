<!--
  The Svelte port of components/pagination/react/clamped.tsx (pagination-clamped): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Pagination } from "@bevelo/svelte";

  let page = $state(999);

  function changed(next: number): void {
    page = next;
  }
</script>

<div class="stack">
  <Pagination {page} pageCount={5} onChange={changed} />
  <p data-log>page held by the host: {page}</p>
</div>
