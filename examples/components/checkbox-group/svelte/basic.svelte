<!--
  The Svelte port of components/checkbox-group/react/basic.tsx (checkbox-group-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { CheckboxGroup } from "@bevelo/svelte";

  const permissions = [
    { id: "read", label: "Read", description: "See the project and its history" },
    { id: "write", label: "Write", description: "Push commits and open pull requests" },
    { id: "admin", label: "Admin", description: "Manage members, billing and settings" },
  ];

  let value = $state<string[]>(["read"]);

  function changed(next: string[]): void {
    value = next;
  }
</script>

<div class="stack">
  <CheckboxGroup
    label="Permissions"
    items={permissions}
    defaultValue={["read"]}
    onChange={changed}
  />
  <p data-log>value: {value.length === 0 ? "nothing chosen" : value.join(", ")}</p>
</div>
