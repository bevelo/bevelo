<!--
  The Svelte port of components/radio/react/basic.tsx (radio-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Field, Radio } from "@bevelo/svelte";

  const speeds = [
    { value: "standard", label: "Standard" },
    { value: "express", label: "Express" },
    { value: "overnight", label: "Overnight" },
  ];
</script>

<Field label="Shipping speed">
  <Radio defaultValue="standard" items={speeds} />
</Field>
