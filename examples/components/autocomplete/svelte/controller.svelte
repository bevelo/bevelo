<!--
  The Svelte port of components/autocomplete/react/controller.tsx (autocomplete-controller): the
  same props and visible behaviour, using @bevelo/svelte. `bind:this` holds the instance and
  `api()` is its controller.
-->
<script lang="ts">
  import { Autocomplete } from "@bevelo/svelte";

  const fruits = [
    "Apple",
    "Apricot",
    "Avocado",
    "Banana",
    "Blackberry",
    "Blueberry",
    "Cherry",
    "Grape",
    "Lemon",
    "Mango",
    "Orange",
    "Peach",
    "Pear",
    "Pineapple",
    "Strawberry",
  ];

  let fruit: Autocomplete | undefined = $state();
</script>

<div class="stack">
  <div data-slot="controls">
    <button type="button" data-size="sm" onclick={() => fruit?.api().open()}>Open</button>
    <button type="button" data-size="sm" onclick={() => fruit?.api().setValue("Pea")}>Type “Pea”</button>
    <button type="button" data-size="sm" onclick={() => fruit?.api().clear()}>Clear</button>
    <button type="button" data-size="sm" onclick={() => fruit?.api().focus()}>Focus</button>
  </div>
  <Autocomplete bind:this={fruit} label="Fruit" showLabel options={fruits} emptyText="No fruits found." />
</div>
