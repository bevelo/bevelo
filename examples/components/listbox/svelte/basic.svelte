<!--
  The Svelte port of components/listbox/react/basic.tsx (listbox-basic): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Listbox } from "@bevelo/svelte";

  const options = [
    { value: "apple", label: "Apple" },
    { value: "pear", label: "Pear" },
    { value: "plum", label: "Plum" },
    { value: "peach", label: "Peach" },
  ];
  let value = $state("nothing selected");

  function changed(next: string | string[] | undefined): void {
    if (next === undefined) {
      value = "nothing selected";
    } else if (Array.isArray(next)) {
      value = next.length === 0 ? "nothing selected" : next.join(", ");
    } else {
      value = next;
    }
  }
</script>

<div class="stack">
  <Listbox label="Fruit" {options} onChange={changed} />
  <p data-log class="muted">{value}</p>
</div>
