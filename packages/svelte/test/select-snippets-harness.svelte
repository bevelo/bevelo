<script lang="ts">
  import Select from "../src/select.svelte";
  import type { SelectProps } from "../src/select.svelte";

  let props: SelectProps = $props();
</script>

<Select {...props}>
  {#snippet item(option, state)}<span data-test-row>{option.label}:{state.index}:{state.selected}:{state.active}:{state.disabled}</span>{/snippet}
  {#snippet selection(state)}<span data-test-value>{state.placeholder ? "none" : state.label + "|" + state.labels.join(",") + "|" + state.values.join(",")}</span>{/snippet}
  {#snippet empty(state)}{state.empty}:{state.count}:{state.query}:{state.status}:{state.loading}{/snippet}
</Select>
