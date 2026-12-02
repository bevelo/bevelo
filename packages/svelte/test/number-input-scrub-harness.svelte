<script lang="ts">
  import NumberInput from "../src/number-input.svelte";
  import NumberInputScrubArea from "../src/number-input-scrub-area.svelte";

  let { onChange }: { onChange?: (value: number | undefined) => void } = $props();
</script>

<NumberInput defaultValue={10} label="Qty" {onChange}>
  <NumberInputScrubArea pixelsPerStep={8}>
    {#snippet children(state)}<span data-scrubbing-state={String(state.scrubbing)}>Qty</span>{/snippet}
  </NumberInputScrubArea>
</NumberInput>
