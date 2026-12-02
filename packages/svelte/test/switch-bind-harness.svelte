<script lang="ts">
  import Switch from "../src/switch.svelte";

  let { refuse = false, onChange }: { refuse?: boolean; onChange?: (checked: boolean) => void } =
    $props();
  let checked = $state(false);
</script>

{#if refuse}
  <Switch bind:checked={() => false, () => {}} {onChange} />
{:else}
  <Switch bind:checked {onChange} />
{/if}
<output>{String(checked)}</output>
