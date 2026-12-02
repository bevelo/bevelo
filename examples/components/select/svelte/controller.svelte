<!--
  The Svelte port of components/select/react/controller.tsx (select-controller): the same
  props and visible behaviour, using @bevelo/svelte. `bind:this` holds the instance and
  `api()` is its controller.
-->
<script lang="ts">
  import { Select } from "@bevelo/svelte";

  const statuses = [
    { value: "backlog", label: "Backlog" },
    { value: "todo", label: "Todo" },
    { value: "in-progress", label: "In Progress" },
    { value: "done", label: "Done" },
  ];

  let status: Select | undefined = $state();
  let log = $state("");
</script>

<div class="stack">
  <div data-slot="controls">
    <button
      type="button"
      onclick={() => {
        status?.api().open();
        log = `Opened, with ${status?.api().getValue() ?? "nothing"}`;
      }}
    >
      Open and Wait
    </button>
    <button type="button" onclick={() => status?.api().setValue("done")}>Mark Done</button>
    <button type="button" onclick={() => status?.api().clear()}>Clear</button>
    <button type="button" onclick={() => status?.api().focus()}>Focus</button>
  </div>
  <Select bind:this={status} label="Status" options={statuses} placeholder="Select a status" />
  <p data-log>{log}</p>
</div>
