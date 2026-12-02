<script lang="ts">
  // The readout inside a `Progress` or `Meter` with children: the value text,
  // or the host's snippet rendering the part state.
  //
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import { getGauge } from "./gauge-context.js";
  import type { GaugePartState } from "./gauge-context.js";

  let { children, ...rest }: { children?: Snippet<[GaugePartState]>; [key: string]: unknown } = $props();
  const scope = getGauge("ProgressValue or MeterValue");
</script>

<span data-part="value" {...rest}>{#if children}{@render children(scope.state)}{:else}{scope.state.text}{/if}</span>
