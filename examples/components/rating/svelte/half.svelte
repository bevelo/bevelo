<!--
  The Svelte port of components/rating/react/half.tsx (rating-half): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Rating } from "@bevelo/svelte";

  let value = $state(2.5);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Rating {value} allowHalf label="Quality" onChange={changed} />
  <p data-log>{value + " of 5"}</p>
</div>
