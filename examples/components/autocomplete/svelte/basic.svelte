<!--
  The Svelte port of components/autocomplete/react/basic.tsx (autocomplete-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Autocomplete } from "@bevelo/svelte";

  const options = ["Apple", "Apricot", "Banana", "Blueberry", "Cherry", "Date"];
  let log = $state("nothing chosen yet");

  function changed(value: string): void {
    log = value;
  }
</script>

<div class="stack">
  <Autocomplete label="Fruit" {options} onChange={changed} />
  <p data-log>{log}</p>
</div>
