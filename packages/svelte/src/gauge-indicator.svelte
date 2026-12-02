<script lang="ts">
  // The bar inside a `Progress` or `Meter` with children, sized from the
  // value's share here because a stylesheet cannot turn `data-percent` into a
  // width. The host's `style` follows the width, so it can override it.
  //
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import { partProps } from "./headless.svelte.js";
  import { getGauge } from "./gauge-context.js";
  import type { GaugePartState } from "./gauge-context.js";

  let {
    children,
    style,
    ...rest
  }: { children?: Snippet<[GaugePartState]>; style?: string; [key: string]: unknown } = $props();
  const scope = getGauge("ProgressIndicator or MeterIndicator");
  const part = $derived(scope.handle.part("bar"));
  const width = $derived(scope.state.percent === undefined ? undefined : `width: ${scope.state.percent}%`);
  const merged = $derived(
    [width, style].filter((entry) => entry !== undefined && entry !== "").join("; ") || undefined,
  );
</script>

{#if part}<svelte:element this={part.tag} {...partProps(part, { ...rest, style: merged })}>{@render children?.(scope.state)}</svelte:element>{/if}
