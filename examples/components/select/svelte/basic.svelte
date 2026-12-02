<!--
  The Svelte port of components/select/react/basic.tsx (select-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Select } from "@bevelo/svelte";

  const sizes = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];

  let log = $state("medium selected");

  function changed(value: string | string[] | null | undefined): void {
    log = "value: " + (value === null || value === undefined ? "cleared" : value);
  }

  function opened(open: boolean): void {
    log = open ? "panel opened" : "panel closed";
  }

  function cleared(): void {
    log = "cleared through the clear button";
  }
</script>

<div class="stack">
  <Select
    label="Size"
    options={sizes}
    defaultValue="medium"
    clearable
    onChange={changed}
    onOpenChange={opened}
    onClear={cleared}
  />
  <p data-log>{log}</p>
</div>
