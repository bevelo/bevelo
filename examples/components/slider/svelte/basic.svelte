<!--
  The Svelte port of components/slider/react/basic.tsx (slider-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field, Slider } from "@bevelo/svelte";
</script>

<Field label="Volume">
  <Slider defaultValue={75} />
</Field>
