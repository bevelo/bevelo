<script lang="ts">
  // The composition case a Svelte host writes: a kit component inside a kit
  // component, where the child is a real component (its own state and updates)
  // rather than a description tree.
  import { Button, Icon } from "../src/index";

  let { label = "Download" } = $props();
</script>

<Button {label}><Icon name="check" label="check" /></Button>
