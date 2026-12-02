<!--
  The Svelte port of components/checkbox-group/react/controlled.tsx (checkbox-group-controlled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { CheckboxGroup } from "@bevelo/svelte";

  let value = $state<string[]>(["read", "write"]);

  const permissions = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
  ];
</script>

<div class="stack">
  <CheckboxGroup label="Permissions" items={permissions} bind:value />
  <div class="row">
    <button type="button" onclick={() => (value = permissions.map((item) => item.id))}>
      Select all
    </button>
    <button type="button" onclick={() => (value = [])}>Clear</button>
  </div>
  <p data-log>value: {value.length === 0 ? "nothing chosen" : value.join(", ")}</p>
</div>
