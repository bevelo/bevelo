<!--
  The Svelte port of components/pagination/react/truncated.tsx (pagination-truncated): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Pagination } from "@bevelo/svelte";

  let page = $state(12);

  function changed(next: number): void {
    page = next;
  }
</script>

<div class="stack">
  <Pagination {page} pageCount={24} onChange={changed} />
  <p class="muted">
    siblingCount defaults to 1; the range is a pure function of page, pageCount and
    siblingCount.
  </p>
</div>
