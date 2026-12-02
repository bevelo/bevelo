<script lang="ts">
  import DatePicker from "../src/date-picker.svelte";

  let { onChange }: { onChange?: (value: unknown, details: unknown) => void } = $props();
</script>

<DatePicker defaultValue="2026-10-16" {onChange}>
  {#snippet hintContent({ example })}Format: {example}{/snippet}
  {#snippet heading({ label })}Shown: {label}{/snippet}
  {#snippet day(state)}{state.selected ? `[${state.label}]` : state.label}{/snippet}
</DatePicker>
