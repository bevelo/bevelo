<script lang="ts">
  import { usePresence, usePresenceGroup } from "../../../../../packages/svelte/src/presence.svelte.ts";
  import { GROUP, groupMode, SWAPPED } from "../shared";

  const options = { mode: groupMode() };
  let open = $state(false);
  const presence = usePresence(() => open);
  let values = $state.raw<readonly string[]>(GROUP);
  const group = usePresenceGroup(
    () => values,
    (value: string) => value,
    () => options,
  );
</script>

<section>
  <button type="button" data-action="toggle" aria-expanded={open} onclick={() => (open = !open)}>Toggle</button>
  {#if presence.mounted}
    <div {@attach presence.attach} data-panel="" class="e2e-panel">Panel</div>
  {/if}
</section>
<section>
  <button type="button" data-action="swap" onclick={() => (values = SWAPPED)}>Swap b for d</button>
  <button type="button" data-action="reset" onclick={() => (values = GROUP)}>Reset</button>
  <ul data-group="" class="e2e-group">
    {#each group.entries as entry (entry.key)}
      <li {@attach entry.attach} data-key={entry.key} class="e2e-member">{entry.value}</li>
    {/each}
  </ul>
</section>
