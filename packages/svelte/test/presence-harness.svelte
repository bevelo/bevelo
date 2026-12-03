<script lang="ts">
  import type { PresenceMode, PresenceRunner } from "@bevelo/motion/presence";
  import { usePresence, usePresenceGroup } from "../src/presence.svelte.js";

  let {
    open: initialOpen = false,
    values: initialValues = [],
    mode = "sync",
    runner,
    expose,
  }: {
    open?: boolean;
    values?: readonly string[];
    mode?: PresenceMode;
    runner: PresenceRunner;
    expose: (handle: { setOpen(open: boolean): void; setValues(values: readonly string[]): void }) => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let open = $state(initialOpen);
  // svelte-ignore state_referenced_locally
  let values = $state.raw(initialValues);
  // svelte-ignore state_referenced_locally
  expose({ setOpen: (next) => (open = next), setValues: (next) => (values = next) });

  const sheet = usePresence(() => open, () => ({ runner }));
  const toasts = usePresenceGroup(() => values, (value) => value, () => ({ runner, mode }));
</script>

{#if sheet.mounted}
  <div {@attach sheet.attach} data-sheet data-state={sheet.state}></div>
{/if}
<ul>
  {#each toasts.entries as entry (entry.key)}
    <li {@attach entry.attach} data-toast={entry.key} data-state={entry.state}>{entry.value}</li>
  {/each}
</ul>
