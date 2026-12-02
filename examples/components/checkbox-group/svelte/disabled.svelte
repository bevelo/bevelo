<!--
  The Svelte port of components/checkbox-group/react/disabled.tsx (checkbox-group-disabled): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { CheckboxGroup } from "@bevelo/svelte";

  let groupDisabled = $state(false);

  const items = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings", disabled: true },
  ];
</script>

<div class="stack">
  <CheckboxGroup
    label="Permissions"
    {items}
    defaultValue={["read"]}
    disabled={groupDisabled}
  />
  <div class="row">
    <button type="button" onclick={() => (groupDisabled = !groupDisabled)}>
      {groupDisabled ? "Enable the group" : "Disable the group"}
    </button>
    <span class="muted">Admin is always disabled</span>
  </div>
</div>
