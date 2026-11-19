<script lang="ts">
  import { item } from "@ui-kit/core";
  import PartsRoot from "../src/parts-root.svelte";
  import PartsPart from "../src/parts-part.svelte";

  let { description }: { description?: string } = $props();
</script>

<PartsRoot factory={item} {description}>
  <PartsPart factory={item} name="description">hello</PartsPart>
</PartsRoot>
