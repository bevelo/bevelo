<!--
  The Svelte port of components/rating/react/disabled.tsx (rating-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Rating } from "@bevelo/svelte";
</script>

<div class="stack">
  <Rating value={2} disabled label="Your last rating" />
  <p class="muted">The root carries aria-disabled and data-disabled.</p>
</div>
