<script lang="ts">
  // The track inside a `Progress` or `Meter` with children.
  //
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import { partProps } from "./headless.svelte.js";
  import { getGauge } from "./gauge-context.js";

  let { children, ...rest }: { children?: Snippet; [key: string]: unknown } = $props();
  const scope = getGauge("ProgressTrack or MeterTrack");
  const part = $derived(scope.handle.part("track"));
</script>

{#if part}<svelte:element this={part.tag} {...partProps(part, rest)}>{@render children?.()}</svelte:element>{/if}
