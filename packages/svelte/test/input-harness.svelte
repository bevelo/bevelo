<script lang="ts">
  // A host component that writes a controlled value back into the kit component:
  // the Svelte adapter has to follow the prop, not the DOM.
  import { Input } from "../src/index";

  let value = $state("a");
</script>

<button
  data-host-write
  type="button"
  onclick={() => {
    value = "from the host";
  }}>write</button
>
<Input {value} />
