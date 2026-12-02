<!--
  The Svelte port of components/pagination/react/siblings.tsx (pagination-siblings): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Pagination } from "@bevelo/svelte";

  let narrow = $state(15);
  let wide = $state(15);
</script>

<div class="stack">
  <Pagination bind:page={narrow} pageCount={30} siblingCount={0} />
  <Pagination bind:page={wide} pageCount={30} siblingCount={2} />
</div>
