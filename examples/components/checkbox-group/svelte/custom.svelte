<!--
  The Svelte port of components/checkbox-group/react/custom.tsx (checkbox-group-custom): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { icon } from "@bevelo/icons";
  import { CheckboxGroup } from "@bevelo/svelte";

  let value = $state<string[]>(["write"]);

  const items = [
    { id: "read", label: "Read", icon: [icon("eye")] },
    { id: "write", label: "Write", icon: [icon("edit")] },
  ];

  function changed(next: string[]): void {
    value = next;
  }
</script>

<div class="stack">
  <CheckboxGroup label="Abilities" {items} {value} onChange={changed} />
  <p data-log>value: {value.join(", ") || "nothing chosen"}</p>
</div>
