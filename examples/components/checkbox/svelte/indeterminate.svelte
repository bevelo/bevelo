<!--
  The Svelte port of components/checkbox/react/indeterminate.tsx (checkbox-indeterminate): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Checkbox } from "@bevelo/svelte";

  const permissions = ["Read", "Write", "Admin"];
  let selected = $state(["Read"]);
  const all = $derived(selected.length === permissions.length);
  const mixed = $derived(selected.length > 0 && !all);

  function parentChanged(checked: boolean): void {
    selected = checked ? [...permissions] : [];
  }

  function childChanged(permission: string, checked: boolean): void {
    selected = checked
      ? [...selected, permission]
      : selected.filter((entry) => entry !== permission);
  }
</script>

<div class="stack">
  <Checkbox
    label="All permissions"
    checked={all}
    indeterminate={mixed}
    onChange={parentChanged}
  />
  <div class="stack">
    {#each permissions as permission (permission)}
      <Checkbox
        label={permission}
        checked={selected.includes(permission)}
        onChange={(next) => childChanged(permission, next)}
      />
    {/each}
  </div>
  <p class="muted" data-log>{selected.length} of {permissions.length} selected</p>
</div>
