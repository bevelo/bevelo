<!--
  The Svelte port of components/number-input/react/basic.tsx (number-input-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field, NumberInput } from "@bevelo/svelte";
</script>

<Field label="Quantity">
  <NumberInput defaultValue={1} min={1} />
</Field>
