<!--
  The Svelte port of components/rating/react/max.tsx (rating-max): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Rating } from "@bevelo/svelte";

  let value = $state(7);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Rating {value} max={10} label="Willingness to recommend" onChange={changed} />
  <p data-log>{value + " of 10"}</p>
</div>
