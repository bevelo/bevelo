<script lang="ts">
  // A carousel whose slides and arrows come from snippets.
  import type { Schedule } from "@bevelo/core";
  import Carousel from "../src/carousel.svelte";

  const idle: Schedule = () => ({ cancel: () => {} });
</script>

<Carousel slideCount={3} reducedMotion={false} autoplayMs={1000} schedule={idle} playLabel="Go" pauseLabel="Stop">
  {#snippet slide(position: number)}<em>Slide {position + 1}</em>{/snippet}
  {#snippet previousIcon()}<span class="prev">‹</span>{/snippet}
  {#snippet nextIcon()}<span class="next">›</span>{/snippet}
</Carousel>
