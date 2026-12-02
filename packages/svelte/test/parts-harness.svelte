<script lang="ts">
  import { itemPrimitive } from "@bevelo/core/primitives/item";
  import PartsRoot from "../src/parts-root.svelte";
  import PartsPart from "../src/parts-part.svelte";

  let { description }: { description?: string } = $props();
</script>

<PartsRoot factory={itemPrimitive} {description}>
  <PartsPart factory={itemPrimitive} name="description">hello</PartsPart>
</PartsRoot>
