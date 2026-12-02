<!--
  The Svelte port of components/pagination/react/basic.tsx (pagination-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Pagination } from "@bevelo/svelte";

  let page = $state(3);

  function changed(next: number): void {
    page = next;
  }
</script>

<div class="stack">
  <Pagination {page} pageCount={8} onChange={changed} />
  <p data-log>page: {page}</p>
</div>
