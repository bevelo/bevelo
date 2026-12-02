<script lang="ts">
  // Host-placed compositions over the generic parts surface, one per component
  // the capability suite drives.
  import { collapsiblePrimitive } from "@bevelo/core";
  import PartsRoot from "../src/parts-root.svelte";
  import PartsPart from "../src/parts-part.svelte";

  let { kind, options = {} }: { kind: string; options?: Record<string, unknown> } = $props();
</script>

{#if kind === "collapsible"}
  <PartsRoot factory={collapsiblePrimitive} {...options}>
    <PartsPart factory={collapsiblePrimitive} name="trigger" class="mine">Toggle</PartsPart>
    <PartsPart factory={collapsiblePrimitive} name="panel">Content</PartsPart>
  </PartsRoot>
{/if}
