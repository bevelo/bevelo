<script lang="ts">
  import Autocomplete from "../src/autocomplete.svelte";

  let { options, onOpenChange }: { options: readonly string[]; onOpenChange?: (open: boolean) => void } = $props();
</script>

<Autocomplete bind:open={() => true, () => {}} {options} {onOpenChange} />
