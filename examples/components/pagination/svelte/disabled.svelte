<!--
  The Svelte port of components/pagination/react/disabled.tsx (pagination-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Pagination } from "@bevelo/svelte";
</script>

<div class="stack">
  <Pagination page={3} pageCount={10} disabled />
  <p class="muted">The nav carries aria-disabled and data-disabled.</p>
</div>
