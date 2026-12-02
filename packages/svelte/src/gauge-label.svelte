<script lang="ts">
  // The visible name inside a `Progress` or `Meter` with children: the
  // primitive's label part, which it keeps aria-hidden and shows only with
  // `showLabel`, because the name is already on the root.
  //
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import { partProps } from "./headless.svelte.js";
  import { getGauge } from "./gauge-context.js";

  let { children, ...rest }: { children?: Snippet; [key: string]: unknown } = $props();
  const scope = getGauge("ProgressLabel or MeterLabel");
  const part = $derived(scope.handle.part("label"));
</script>

{#if part}<svelte:element this={part.tag} {...partProps(part, rest)}>{@render children?.()}</svelte:element>{/if}
