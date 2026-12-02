<script lang="ts">
  import WaterfallChart, { type WaterfallChartProps } from "../src/waterfall-chart.svelte";

  let props: WaterfallChartProps = $props();
  const none: string[] = [];
</script>

<WaterfallChart {...props} bind:expanded={() => none, () => {}} />
