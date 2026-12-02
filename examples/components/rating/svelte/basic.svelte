<!--
  The Svelte port of components/rating/react/basic.tsx (rating-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Rating } from "@bevelo/svelte";

  let value = $state(3);

  function changed(next: number): void {
    value = next;
  }
</script>

<div class="stack">
  <Rating {value} label="How was the delivery?" onChange={changed} />
  <p data-log>{value + " of 5"}</p>
</div>
