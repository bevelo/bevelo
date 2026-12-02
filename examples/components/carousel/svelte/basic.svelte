<!--
  The Svelte port of components/carousel/react/basic.tsx (carousel-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Carousel } from "@bevelo/svelte";
  import type { Child } from "@bevelo/core";

  const slides: Child[] = ["Slide one", "Slide two", "Slide three", "Slide four"];
  let index = $state(0);

  function changed(next: number): void {
    index = next;
  }
</script>

<div class="stack">
  <Carousel label="Example gallery" children={slides} onChange={changed} />
  <p data-log>slide {index + 1} of {slides.length}</p>
</div>
